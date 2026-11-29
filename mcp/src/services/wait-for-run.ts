import type { Run } from '../domain/api-types.js';
import { runOutcome } from '../domain/format.js';
import type { DevDigestApi } from '../ports.js';
import type { CallOptions, Sleep } from './deps.js';

export type WaitResult =
  | { kind: 'done' | 'failed' | 'cancelled'; run: Run }
  | { kind: 'timeout' | 'aborted' };

export interface WaitDeps {
  api: DevDigestApi;
  sleep: Sleep;
  now: () => number;
}

/**
 * Polls GET /pulls/:id/runs until the run is terminal, `timeoutMs` would be
 * exceeded by the next poll, or `signal` aborts. A run missing from the list
 * counts as still running. Never cancels anything.
 */
export async function waitForRun(
  deps: WaitDeps,
  prId: string,
  runId: string,
  opts: CallOptions & { timeoutMs: number; intervalMs: number },
): Promise<WaitResult> {
  const startedAt = deps.now();
  for (;;) {
    if (opts.signal?.aborted) return { kind: 'aborted' };

    const runs = await deps.api.listRuns(prId);
    const run = runs.find((r) => r.run_id === runId);
    if (run) {
      const outcome = runOutcome(run);
      if (outcome !== 'running') return { kind: outcome, run };
    }

    const elapsed = deps.now() - startedAt;
    opts.onProgress?.(elapsed, opts.timeoutMs);
    if (elapsed + opts.intervalMs > opts.timeoutMs) return { kind: 'timeout' };

    await deps.sleep(opts.intervalMs, opts.signal);
    if (opts.signal?.aborted) return { kind: 'aborted' };
  }
}
