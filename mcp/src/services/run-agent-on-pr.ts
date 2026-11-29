import type { Run } from '../domain/api-types.js';
import {
  ToolError,
  alreadyRunningText,
  cancelledBeforeStartText,
  missingConfigKey,
  notConfiguredText,
  reviewNotStoredText,
  runCancelledText,
  runFailedText,
  stillRunningNext,
} from '../domain/errors.js';
import { formatReview, runOutcome } from '../domain/format.js';
import { assertEnabled, resolveAgent } from '../domain/resolve.js';
import type { RunAgentResult } from '../domain/results.js';
import { DevDigestApiError } from '../ports.js';
import type { CallOptions, ServiceDeps } from './deps.js';
import { resolvePr } from './resolve-pr.js';
import { waitForRun } from './wait-for-run.js';

/** Starts one agent on a PR and waits for the result (D3–D5). */
export async function runAgentOnPr(
  deps: ServiceDeps,
  args: { repo: string; pr: number; agent: string },
  opts: CallOptions = {},
): Promise<RunAgentResult> {
  const { api } = deps;
  const { pull } = await resolvePr(api, args.repo, args.pr);
  const agent = resolveAgent(await api.listAgents(), args.agent);
  assertEnabled(agent);

  // A cancelled call must not start a paid run.
  if (opts.signal?.aborted) throw new ToolError(cancelledBeforeStartText());

  let runId: string;
  let reused = false;
  try {
    const started = await api.startReview(pull.id, agent.id);
    const mine = started.find((r) => r.agent_id === agent.id) ?? started[0];
    if (!mine) throw new ToolError('DevDigest started no run. Retry run_agent_on_pr.');
    runId = mine.run_id;
  } catch (err) {
    if (!(err instanceof DevDigestApiError && err.status === 409 && err.code === 'run_in_progress')) throw err;
    // The same agent already runs on this PR: wait for that run instead of paying for a second one.
    const running = (await api.listRuns(pull.id)).find(
      (r: Run) => r.agent_id === agent.id && runOutcome(r) === 'running',
    );
    if (!running) throw new ToolError(alreadyRunningText(pull.number));
    runId = running.run_id;
    reused = true;
  }

  const waited = await waitForRun(deps, pull.id, runId, {
    timeoutMs: deps.waitMs,
    intervalMs: deps.pollMs,
    signal: opts.signal,
    onProgress: opts.onProgress,
  });

  const reusedFlag = reused ? { reused: true } : {};
  switch (waited.kind) {
    case 'done': {
      const review = (await api.listReviews(pull.id)).find((r) => r.run_id === runId);
      if (!review) throw new ToolError(reviewNotStoredText(runId));
      const view = formatReview(review, { minSeverity: 'SUGGESTION', detail: false });
      return {
        status: 'done',
        run_id: runId,
        agent: agent.name,
        verdict: view.verdict,
        score: view.score,
        findings: view.findings,
        ...(view.more ? { more: view.more } : {}),
        ...reusedFlag,
      };
    }
    case 'failed': {
      const error = waited.run.error;
      const key = error ? missingConfigKey(error) : null;
      throw new ToolError(key ? notConfiguredText(key) : runFailedText(runId, error));
    }
    case 'cancelled':
      throw new ToolError(runCancelledText(runId));
    case 'timeout':
    case 'aborted':
      return { status: 'running', run_id: runId, agent: agent.name, next: stillRunningNext(runId), ...reusedFlag };
  }
}
