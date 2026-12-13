/**
 * GET /pulls/:id/blast (plan docs/plans/2026-11-29-blast-radius.md S4, D2, D6;
 * server/specs/07-blast-radius.md AC8). The real container wiring (`blastPulls` over the test
 * database) runs behind a repo-intel fake that counts its calls: the requirement is "exactly one
 * getBlastRadius per request with stored files, none otherwise".
 */
import { randomUUID } from 'node:crypto';
import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { and, eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { PrBlastRadius } from '@devdigest/shared';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import { MockGitHubClient, MockSecretsProvider } from '../src/adapters/mocks.js';
import type { BlastResult, IndexState, RepoIntel } from '../src/modules/repo-intel/types.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

const SEEDED_FILES = [
  'src/api/public/webhooks.ts',
  'src/api/users.ts',
  'src/config.ts',
  'src/middleware/ratelimit.ts',
];

const FAKE_STATE: IndexState = {
  repoId: 'fake',
  status: 'full',
  filesIndexed: 10,
  filesSkipped: 0,
  durationMs: 1,
  lastIndexedSha: 'deadbeef',
  indexerVersion: 1,
  updatedAt: new Date(0),
};

const FAKE_RESULT: BlastResult = {
  changedSymbols: [{ file: 'src/config.ts', name: 'loadConfig', kind: 'function' }],
  callers: [{ file: 'src/server.ts', symbol: 'main', viaSymbol: 'loadConfig', line: 7, rank: 1 }],
  impactedEndpoints: ['GET /health'],
  factsByFile: { 'src/server.ts': { endpoints: ['GET /health'], crons: [] } },
};

/** A RepoIntel that answers the two blast reads and counts them; the rest is never used here. */
class CountingRepoIntel implements RepoIntel {
  stateCalls = 0;
  radiusCalls: { repoId: string; files: string[] }[] = [];
  reset() {
    this.stateCalls = 0;
    this.radiusCalls = [];
  }
  async getIndexState(): Promise<IndexState> {
    this.stateCalls++;
    return FAKE_STATE;
  }
  async getBlastRadius(repoId: string, changedFiles: string[]): Promise<BlastResult> {
    this.radiusCalls.push({ repoId, files: [...changedFiles] });
    return FAKE_RESULT;
  }
  indexRepo = unused;
  refreshIndex = unused;
  getRepoMap = unused;
  getFileRank = unused;
  getSymbolsInFiles = unused;
  getCallerSignatures = unused;
  getUnresolvedReferences = unused;
  getConventionSamples = unused;
  getTopFilesByRank = unused;
  getCriticalPaths = unused;
}
async function unused(): Promise<never> {
  throw new Error('not used by the blast route');
}

d('GET /pulls/:id/blast (Testcontainers pg)', () => {
  let pg: PgFixture;
  let app: FastifyInstance;
  const intel = new CountingRepoIntel();
  let seededPrId: string;
  let emptyPrId: string;
  let foreignPrId: string;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const { db } = pg.handle;

    const [seeded] = await db.select().from(t.pullRequests).where(eq(t.pullRequests.number, 482));
    seededPrId = seeded!.id;

    // A PR of the same repo with no stored files.
    const [empty] = await db
      .insert(t.pullRequests)
      .values({
        workspaceId: seeded!.workspaceId,
        repoId: seeded!.repoId,
        number: 9001,
        title: 'no files stored',
        author: 'a',
        branch: 'b',
        base: 'main',
        headSha: 'h',
        status: 'open',
      })
      .returning();
    emptyPrId = empty!.id;

    // Another workspace's PR, with a stored file, so only the workspace tells it apart.
    const [ws] = await db.insert(t.workspaces).values({ name: 'someone-else' }).returning();
    const [repo] = await db
      .insert(t.repos)
      .values({ workspaceId: ws!.id, owner: 'other', name: 'app', fullName: 'other/app' })
      .returning();
    const [pr] = await db
      .insert(t.pullRequests)
      .values({
        workspaceId: ws!.id,
        repoId: repo!.id,
        number: 1,
        title: 't',
        author: 'a',
        branch: 'b',
        base: 'main',
        headSha: 'h',
        status: 'open',
      })
      .returning();
    await db.insert(t.prFiles).values({ prId: pr!.id, path: 'secret.ts', additions: 1, deletions: 0 });
    foreignPrId = pr!.id;

    app = await buildApp({
      config: loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv),
      db,
      overrides: { github: new MockGitHubClient(), secrets: new MockSecretsProvider(), repoIntel: intel },
    });
  });
  beforeEach(() => intel.reset());
  afterAll(async () => {
    await app?.close();
    await pg?.stop();
  });

  it('PR #482: 200, parses as PrBlastRadius, one getBlastRadius with the 4 stored paths (plan S4 a)', async () => {
    const res = await app.inject({ method: 'GET', url: `/pulls/${seededPrId}/blast` });
    expect(res.statusCode).toBe(200);
    const body = PrBlastRadius.parse(res.json());
    expect(body).toMatchObject({
      repo: 'acme/payments-api',
      ref: 'deadbeef',
      degraded: false,
      reason: null,
      downstream: [{ symbol: 'loadConfig', callers: [{ name: 'main', file: 'src/server.ts', line: 7 }] }],
      totals: { symbols: 1, callers: 1, endpoints: 1, crons: 0 },
    });
    expect(intel.radiusCalls).toHaveLength(1);
    expect(intel.radiusCalls[0]!.files.slice().sort()).toEqual(SEEDED_FILES);
    expect(intel.radiusCalls[0]!.repoId).toBe(
      (await pg.handle.db.select().from(t.pullRequests).where(eq(t.pullRequests.id, seededPrId)))[0]!.repoId,
    );
  });

  it('a PR without pr_files: 200 degraded no_pr_files and the facade is not called (plan S4 b)', async () => {
    const res = await app.inject({ method: 'GET', url: `/pulls/${emptyPrId}/blast` });
    expect(res.statusCode).toBe(200);
    expect(PrBlastRadius.parse(res.json())).toMatchObject({
      degraded: true,
      reason: 'no_pr_files',
      downstream: [],
      totals: { symbols: 0, callers: 0, endpoints: 0, crons: 0 },
    });
    expect(intel.radiusCalls).toEqual([]);
  });

  it('an unknown uuid: 404 not_found (plan S4 c)', async () => {
    const res = await app.inject({ method: 'GET', url: `/pulls/${randomUUID()}/blast` });
    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe('not_found');
    expect(intel.radiusCalls).toEqual([]);
  });

  it("another workspace's PR: 404 not_found, and its files never reach the facade (plan S4 d)", async () => {
    const res = await app.inject({ method: 'GET', url: `/pulls/${foreignPrId}/blast` });
    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe('not_found');
    expect(intel.radiusCalls).toEqual([]);
    // the row exists, so the 404 is the workspace scope and not a missing PR
    const rows = await pg.handle.db
      .select()
      .from(t.pullRequests)
      .where(and(eq(t.pullRequests.id, foreignPrId)));
    expect(rows).toHaveLength(1);
  });

  it('an id that is not a uuid: 422 (plan S4 e)', async () => {
    const res = await app.inject({ method: 'GET', url: '/pulls/not-a-uuid/blast' });
    expect(res.statusCode).toBe(422);
    expect(intel.radiusCalls).toEqual([]);
  });
});
