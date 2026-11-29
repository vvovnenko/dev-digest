import { describe, expect, it } from 'vitest';
import { waitForRun } from '../src/services/wait-for-run.js';
import { FakeApi, makeDeps } from './helpers/fake-api.js';
import { run } from './helpers/fixtures.js';

const opts = { timeoutMs: 100_000, intervalMs: 3_000 };

function setup(onPoll?: (n: number, api: FakeApi) => void) {
  const api = new FakeApi();
  api.runs = [run({ run_id: 'r1' })];
  api.onListRuns = onPoll;
  return { api, deps: makeDeps(api) };
}

describe('waitForRun', () => {
  it('returns done on the 3rd poll', async () => {
    const { api, deps } = setup((n, a) => {
      if (n === 3) a.runs = [run({ run_id: 'r1', status: 'done' })];
    });
    const res = await waitForRun(deps, 'p1', 'r1', opts);
    expect(res.kind).toBe('done');
    expect(api.count('listRuns')).toBe(3);
    expect(deps.clock.time()).toBe(6_000);
  });

  it.each(['failed', 'cancelled'] as const)('returns %s with the run', async (status) => {
    const { deps } = setup((_n, a) => {
      a.runs = [run({ run_id: 'r1', status, error: 'boom' })];
    });
    const res = await waitForRun(deps, 'p1', 'r1', opts);
    expect(res).toMatchObject({ kind: status, run: { error: 'boom' } });
  });

  it('times out after ceil(100/3) polls and reports progress after each', async () => {
    const { api, deps } = setup();
    const progress: Array<[number, number]> = [];
    const res = await waitForRun(deps, 'p1', 'r1', { ...opts, onProgress: (e, t) => progress.push([e, t]) });
    expect(res.kind).toBe('timeout');
    expect(api.count('listRuns')).toBe(Math.ceil(100 / 3));
    expect(progress).toHaveLength(34);
    expect(progress[0]).toEqual([0, 100_000]);
    expect(progress.at(-1)).toEqual([99_000, 100_000]);
  });

  it('stops on abort during sleep and polls no more', async () => {
    const ctrl = new AbortController();
    const { api, deps } = setup();
    const inner = deps.sleep;
    deps.sleep = async (ms, signal) => {
      await inner(ms, signal);
      ctrl.abort();
    };
    const res = await waitForRun(deps, 'p1', 'r1', { ...opts, signal: ctrl.signal });
    expect(res.kind).toBe('aborted');
    expect(api.count('listRuns')).toBe(1);
  });

  it('does not poll at all when already aborted', async () => {
    const ctrl = new AbortController();
    ctrl.abort();
    const { api, deps } = setup();
    expect((await waitForRun(deps, 'p1', 'r1', { ...opts, signal: ctrl.signal })).kind).toBe('aborted');
    expect(api.count('listRuns')).toBe(0);
  });

  it('keeps waiting when the run vanished from the list, until the limit', async () => {
    const { api, deps } = setup();
    api.runs = [];
    expect((await waitForRun(deps, 'p1', 'r1', opts)).kind).toBe('timeout');
  });
});
