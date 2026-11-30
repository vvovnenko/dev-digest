import { describe, expect, it } from 'vitest';
import { ToolError } from '../src/domain/errors.js';
import { DevDigestApiError } from '../src/ports.js';
import { getBlastRadius } from '../src/services/get-blast-radius.js';
import { getConventions } from '../src/services/get-conventions.js';
import { getFindings } from '../src/services/get-findings.js';
import { listAgents } from '../src/services/list-agents.js';
import { runAgentOnPr } from '../src/services/run-agent-on-pr.js';
import { FakeApi, makeDeps } from './helpers/fake-api.js';
import { agent, blast, conventions, finding, repo, review, run } from './helpers/fixtures.js';

const args = { repo: 'acme/shop-api', pr: 485, agent: 'General' };

const reject = async (p: Promise<unknown>): Promise<string> => {
  try {
    await p;
  } catch (e) {
    expect(e).toBeInstanceOf(ToolError);
    return (e as Error).message;
  }
  throw new Error('did not throw');
};

/** The run finishes on the 2nd poll and its review is stored. */
function finishingApi(): FakeApi {
  const api = new FakeApi();
  api.onListRuns = (n, a) => {
    if (n !== 2) return;
    const r = a.runs[0];
    if (!r) return;
    a.runs[0] = { ...r, status: 'done' };
    a.reviews = [
      review({
        run_id: r.run_id,
        findings: [finding({ id: 'w', severity: 'WARNING' }), finding({ id: 'c', severity: 'CRITICAL' })],
      }),
    ];
  };
  return api;
}

describe('listAgents', () => {
  it('returns the compact agent list', async () => {
    const api = new FakeApi();
    api.agents = [agent(), agent({ id: 'a2', name: 'Security', enabled: false })];
    const res = await listAgents(makeDeps(api));
    expect(res.agents.map((a) => [a.id, a.enabled])).toEqual([
      ['agent-general', true],
      ['a2', false],
    ]);
  });
});

describe('runAgentOnPr', () => {
  it('starts the agent, waits and returns the findings (worst first)', async () => {
    const api = finishingApi();
    const res = await runAgentOnPr(makeDeps(api), args);
    expect(res).toMatchObject({ status: 'done', agent: 'General', verdict: 'request_changes', score: 61 });
    if (res.status !== 'done') throw new Error('unreachable');
    expect(res.findings.map((f) => f.id)).toEqual(['c', 'w']);
    expect(res).not.toHaveProperty('reused');
    expect(api.count('startReview')).toBe(1);
  });

  it('resolves the agent by id as well as by name', async () => {
    const res = await runAgentOnPr(makeDeps(finishingApi()), { ...args, agent: 'agent-general' });
    expect(res.status).toBe('done');
  });

  it('rejects a disabled agent and an unknown one without starting a run', async () => {
    const api = new FakeApi();
    api.agents = [agent({ enabled: false })];
    expect(await reject(runAgentOnPr(makeDeps(api), args))).toContain('is disabled');
    expect(await reject(runAgentOnPr(makeDeps(api), { ...args, agent: 'nope' }))).toContain('Call list_agents');
    expect(api.count('startReview')).toBe(0);
  });

  it('on 409 waits for the running run of the same agent (reused) and starts no second one', async () => {
    const api = finishingApi();
    api.runs = [run({ run_id: 'busy', status: 'running' })];
    api.errors.startReview = new DevDigestApiError({ kind: 'http', route: 'POST /pulls/:id/review', status: 409, code: 'run_in_progress', message: 'x' });
    api.onListRuns = (n, a) => {
      if (n !== 2) return;
      a.runs = [run({ run_id: 'busy', status: 'done' })];
      a.reviews = [review({ run_id: 'busy' })];
    };
    const res = await runAgentOnPr(makeDeps(api), args);
    expect(res).toMatchObject({ status: 'done', run_id: 'busy', reused: true });
    expect(api.count('startReview')).toBe(1);
  });

  it('on 409 without a running run of that agent explains and stops', async () => {
    const api = new FakeApi();
    api.errors.startReview = new DevDigestApiError({ kind: 'http', route: 'r', status: 409, code: 'run_in_progress', message: 'x' });
    expect(await reject(runAgentOnPr(makeDeps(api), args))).toBe(
      'A review by this agent is already running on PR 485. Call get_findings(repo, pr) in ~30 s.',
    );
  });

  it('lets other API errors through', async () => {
    const api = new FakeApi();
    api.errors.startReview = new DevDigestApiError({ kind: 'http', route: 'r', status: 429, code: 'rate_limited', message: 'slow down' });
    await expect(runAgentOnPr(makeDeps(api), args)).rejects.toMatchObject({ status: 429 });
  });

  it('turns a missing OPENROUTER_API_KEY into a Settings hint; other failures into the run error', async () => {
    const api = new FakeApi();
    api.onListRuns = (_n, a) => {
      a.runs = [{ ...(a.runs[0] as ReturnType<typeof run>), status: 'failed', error: 'OPENROUTER_API_KEY is not configured' }];
    };
    expect(await reject(runAgentOnPr(makeDeps(api), args))).toBe(
      'DevDigest has no OPENROUTER_API_KEY configured. Add it in DevDigest Settings, then retry.',
    );
    api.onListRuns = (_n, a) => {
      a.runs = [{ ...(a.runs[0] as ReturnType<typeof run>), status: 'failed', error: 'model timeout' }];
    };
    expect(await reject(runAgentOnPr(makeDeps(api), args))).toContain('failed: model timeout');
    api.onListRuns = (_n, a) => {
      a.runs = [{ ...(a.runs[0] as ReturnType<typeof run>), status: 'cancelled' }];
    };
    expect(await reject(runAgentOnPr(makeDeps(api), args))).toContain('was cancelled');
  });

  it('answers status "running" at the wait limit and leaves the run alone', async () => {
    const api = new FakeApi();
    const res = await runAgentOnPr(makeDeps(api), args);
    expect(res).toMatchObject({ status: 'running', run_id: 'run-new-1', agent: 'General' });
    expect(res).toHaveProperty('next');
    expect(api.runs[0]?.status).toBe('running');
    expect(api.calls).not.toContain('listReviews');
  });

  it('on abort stops polling, calls nothing else, and answers "running"', async () => {
    const api = new FakeApi();
    const ctrl = new AbortController();
    api.onListRuns = () => ctrl.abort();
    const deps = makeDeps(api);
    const res = await runAgentOnPr(deps, args, { signal: ctrl.signal });
    expect(res.status).toBe('running');
    expect(api.count('listRuns')).toBe(1);
    expect(api.calls.filter((c) => c === 'startReview')).toHaveLength(1);
  });

  it('does not start a paid run when the call is already aborted', async () => {
    const api = new FakeApi();
    const ctrl = new AbortController();
    ctrl.abort();
    expect(await reject(runAgentOnPr(makeDeps(api), args, { signal: ctrl.signal }))).toContain('cancelled before the review started');
    expect(api.count('startReview')).toBe(0);
  });

  it('says so when a done run has no stored review', async () => {
    const api = new FakeApi();
    api.onListRuns = (_n, a) => {
      a.runs = [{ ...(a.runs[0] as ReturnType<typeof run>), status: 'done' }];
    };
    expect(await reject(runAgentOnPr(makeDeps(api), args))).toContain('its review is not stored yet');
  });

  it('caps the findings and reports the rest', async () => {
    const api = new FakeApi();
    api.onListRuns = (_n, a) => {
      const r = a.runs[0] as ReturnType<typeof run>;
      a.runs = [{ ...r, status: 'done' }];
      a.reviews = [review({ run_id: r.run_id, findings: Array.from({ length: 22 }, (_, i) => finding({ id: `f${i}`, start_line: i })) })];
    };
    const res = await runAgentOnPr(makeDeps(api), args);
    if (res.status !== 'done') throw new Error('unreachable');
    expect(res.findings).toHaveLength(20);
    expect(res.more).toBe('+2 more — narrow with min_severity');
  });

  it('reports resolve errors (unknown repo, PR not imported)', async () => {
    const api = new FakeApi();
    expect(await reject(runAgentOnPr(makeDeps(api), { ...args, repo: 'x/y' }))).toContain('is not in DevDigest');
    expect(await reject(runAgentOnPr(makeDeps(api), { ...args, pr: 1 }))).toContain('is not imported');
  });
});

describe('getFindings', () => {
  const base = { repo: 'acme/shop-api', pr: 485, min_severity: 'SUGGESTION' as const, detail: false };

  it('without run_id: the latest review per agent plus running runs', async () => {
    const api = new FakeApi();
    api.reviews = [
      review({ run_id: 'old', created_at: '2026-11-24T00:00:00Z' }),
      review({ run_id: 'new', created_at: '2026-11-25T00:00:00Z' }),
      review({ run_id: 'sec', agent_id: 'a2', agent_name: 'Security', created_at: '2026-11-23T00:00:00Z' }),
    ];
    api.runs = [run({ run_id: 'live', agent_name: 'Perf', agent_id: 'a3', status: 'running' })];
    const res = await getFindings(makeDeps(api), base);
    if (!('reviews' in res)) throw new Error('unreachable');
    expect(res.reviews.map((r) => r.run_id)).toEqual(['new', 'sec']);
    expect(res.running).toEqual([{ run_id: 'live', agent: 'Perf' }]);
    expect(res.next).toBeUndefined();
  });

  it('without any review is not an error', async () => {
    const res = await getFindings(makeDeps(new FakeApi()), base);
    expect(res).toEqual({ pr: 485, reviews: [], running: [], next: 'No reviews yet — call run_agent_on_pr' });
  });

  it('with run_id: running, done, foreign', async () => {
    const api = new FakeApi();
    api.runs = [run({ run_id: 'r-run' }), run({ run_id: 'r-done', status: 'done' })];
    api.reviews = [review({ run_id: 'r-done', findings: [finding({ severity: 'SUGGESTION', id: 's' }), finding({ severity: 'CRITICAL', id: 'c' })] })];
    const deps = makeDeps(api);
    expect(await getFindings(deps, { ...base, run_id: 'r-run' })).toMatchObject({ status: 'running', run_id: 'r-run' });
    const done = await getFindings(deps, { ...base, run_id: 'r-done', min_severity: 'WARNING' });
    if (!('status' in done) || done.status !== 'done') throw new Error('unreachable');
    expect(done.findings.map((f) => f.id)).toEqual(['c']);
    expect(await reject(getFindings(deps, { ...base, run_id: 'other' }))).toBe(
      'Run other not found on PR 485 of acme/shop-api. Call get_findings without run_id.',
    );
  });

  it('detail adds rationale and suggestion', async () => {
    const api = new FakeApi();
    api.reviews = [review()];
    const res = await getFindings(makeDeps(api), { ...base, detail: true });
    if (!('reviews' in res)) throw new Error('unreachable');
    expect(res.reviews[0]?.findings[0]).toMatchObject({ rationale: 'because', suggestion: 'fix it' });
  });
});

describe('getBlastRadius', () => {
  const blastArgs = { repo: 'acme/shop-api', pr: 485 };

  it('asks the API once for the imported PR and leaves a healthy map without a note', async () => {
    const api = new FakeApi();
    const res = await getBlastRadius(makeDeps(api), blastArgs);
    expect(api.blastPrIds).toEqual(['pr-485']);
    expect(res).toEqual(blast());
    expect(res).not.toHaveProperty('note');
  });

  it('adds a note only when the map is degraded', async () => {
    const api = new FakeApi();
    api.blast = blast({ degraded: true, reason: 'index_partial' });
    const res = await getBlastRadius(makeDeps(api), blastArgs);
    expect(res.note).toContain('Index of acme/shop-api is partial');
    expect(res.note).toContain('/repos/repo-1/resync');
    expect(res.totals).toEqual(blast().totals);
  });

  it('explains an unknown repo or a PR that is not imported, without asking for the map', async () => {
    const api = new FakeApi();
    expect(await reject(getBlastRadius(makeDeps(api), { repo: 'a/b', pr: 1 }))).toContain('is not in DevDigest');
    expect(await reject(getBlastRadius(makeDeps(api), { repo: 'acme/shop-api', pr: 1 }))).toContain('PR 1 is not imported');
    expect(api.count('getBlastRadius')).toBe(0);
  });
});

describe('getConventions', () => {
  it('returns the skill name and accepted rules only', async () => {
    const api = new FakeApi();
    api.repos = [repo({ name: 'Shop.API', full_name: 'acme/Shop.API' })];
    api.conventions = conventions();
    const res = await getConventions(makeDeps(api), { repo: 'acme/shop.api' });
    expect(res.skill).toBe('shop-api-conventions');
    expect(res.conventions).toHaveLength(1);
  });

  it('explains the missing-scan state and unknown repos', async () => {
    const api = new FakeApi();
    expect(await reject(getConventions(makeDeps(api), { repo: 'acme/shop-api' }))).toContain('No convention scan');
    expect(await reject(getConventions(makeDeps(api), { repo: 'a/b' }))).toContain('is not in DevDigest');
  });
});
