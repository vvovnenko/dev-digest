import { describe, it, expect } from 'vitest';
import { PrBlastRadius } from '@devdigest/shared';
import { BlastService } from '../src/modules/blast/service.js';
import type { BlastIndexResult, BlastIndexState, BlastPull } from '../src/modules/blast/domain.js';
import type { BlastIndex, BlastPullSource } from '../src/modules/blast/ports.js';
import { NotFoundError } from '../src/platform/errors.js';

/**
 * BlastService (plan docs/plans/2026-11-29-blast-radius.md S3, D2, D6; spec 07 "Flow", AC8, AC10)
 * on in-memory fakes of its two ports. The call counters are the requirement itself:
 * "exactly one getBlastRadius" and "facade not called" are stated as counts.
 */

const WS = 'ws-1';
const PR = 'pr-1';

/** Pulls by id, scoped by workspace as the real source is. */
class FakePulls implements BlastPullSource {
  rows = new Map<string, { workspaceId: string; pull: BlastPull }>();
  add(workspaceId: string, prId: string, pull: BlastPull) {
    this.rows.set(prId, { workspaceId, pull });
  }
  async changedFiles(workspaceId: string, prId: string): Promise<BlastPull | undefined> {
    const row = this.rows.get(prId);
    return row && row.workspaceId === workspaceId ? row.pull : undefined;
  }
}

class FakeIndex implements BlastIndex {
  stateCalls: string[] = [];
  radiusCalls: { repoId: string; files: string[] }[] = [];
  constructor(
    public state: BlastIndexState,
    public result: BlastIndexResult,
  ) {}
  async getIndexState(repoId: string): Promise<BlastIndexState> {
    this.stateCalls.push(repoId);
    return this.state;
  }
  async getBlastRadius(repoId: string, files: string[]): Promise<BlastIndexResult> {
    this.radiusCalls.push({ repoId, files: [...files] });
    return this.result;
  }
}

const pull = (files: string[]): BlastPull => ({ repoId: 'repo-1', repo: 'acme/payments-api', base: 'main', files });

const RESULT: BlastIndexResult = {
  changedSymbols: [{ file: 'src/a.ts', name: 'alpha', kind: 'function' }],
  callers: [{ file: 'src/h.ts', symbol: 'handler', viaSymbol: 'alpha', line: 12, rank: 1 }],
  impactedEndpoints: ['GET /h'],
  factsByFile: { 'src/h.ts': { endpoints: ['GET /h'], crons: [] } },
};

function setup(over: { files?: string[]; state?: BlastIndexState; result?: BlastIndexResult } = {}) {
  const pulls = new FakePulls();
  pulls.add(WS, PR, pull(over.files ?? ['src/a.ts', 'src/b.ts']));
  const index = new FakeIndex(over.state ?? { status: 'full', lastIndexedSha: 'abc123' }, over.result ?? RESULT);
  return { pulls, index, service: new BlastService({ pulls, index }) };
}

describe('BlastService.forPull', () => {
  it('an unknown PR, or another workspace\'s, is a NotFoundError and the facade is not called (plan S3 a)', async () => {
    const { index, service } = setup();
    await expect(service.forPull(WS, 'missing')).rejects.toBeInstanceOf(NotFoundError);
    await expect(service.forPull('other-ws', PR)).rejects.toBeInstanceOf(NotFoundError);
    expect(index.stateCalls).toEqual([]);
    expect(index.radiusCalls).toEqual([]);
  });

  it('a PR without stored files is degraded no_pr_files and the facade is not called (plan S3 b)', async () => {
    const { index, service } = setup({ files: [] });
    const out = await service.forPull(WS, PR);
    expect(out).toMatchObject({ degraded: true, reason: 'no_pr_files', downstream: [], repo: 'acme/payments-api' });
    expect(index.radiusCalls).toEqual([]);
    expect(index.stateCalls).toEqual([]);
  });

  it('asks the facade once, with the PR\'s files, and reads the state of the same repo (plan S3 c)', async () => {
    const { index, service } = setup({ files: ['src/a.ts', 'src/b.ts'] });
    await service.forPull(WS, PR);
    expect(index.radiusCalls).toEqual([{ repoId: 'repo-1', files: ['src/a.ts', 'src/b.ts'] }]);
    expect(index.stateCalls).toEqual(['repo-1']);
  });

  it('turns a full-index result into a PrBlastRadius (plan S3 d)', async () => {
    const { service } = setup();
    const out = await service.forPull(WS, PR);
    expect(PrBlastRadius.parse(out)).toEqual(out);
    expect(out).toMatchObject({
      repo: 'acme/payments-api',
      ref: 'abc123',
      degraded: false,
      reason: null,
      totals: { symbols: 1, callers: 1, endpoints: 1, crons: 0 },
      downstream: [
        {
          symbol: 'alpha',
          callers: [{ name: 'handler', file: 'src/h.ts', line: 12 }],
          endpoints_affected: ['GET /h'],
        },
      ],
    });
  });

  it('a partial index with a healthy result is degraded index_partial, and the partial data stays (plan S3 e)', async () => {
    const { service } = setup({ state: { status: 'partial', lastIndexedSha: 'abc123' } });
    const out = await service.forPull(WS, PR);
    expect(out).toMatchObject({ degraded: true, reason: 'index_partial', totals: { callers: 1 } });
  });

  it('a degraded facade result takes its reason from the index state (plan D3)', async () => {
    const { service } = setup({
      state: { status: 'degraded', lastIndexedSha: '', degradedReason: 'repo_too_large' },
      result: { changedSymbols: [], callers: [], impactedEndpoints: [], degraded: true, reason: 'no_data' },
    });
    const out = await service.forPull(WS, PR);
    expect(out).toMatchObject({ degraded: true, reason: 'repo_too_large', ref: 'main' });
  });
});
