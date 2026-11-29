import type { Severity } from '../domain/api-types.js';
import {
  ToolError,
  missingConfigKey,
  noReviewsNext,
  notConfiguredText,
  reviewNotStoredText,
  reviewRunningNext,
  runCancelledText,
  runFailedText,
  runNotFoundText,
  stillRunningNext,
} from '../domain/errors.js';
import { formatReview, latestPerAgent, runOutcome } from '../domain/format.js';
import type { FindingsResult, RunningView } from '../domain/results.js';
import type { ServiceDeps } from './deps.js';
import { resolvePr } from './resolve-pr.js';

export interface GetFindingsArgs {
  repo: string;
  pr: number;
  run_id?: string | undefined;
  min_severity: Severity;
  detail: boolean;
}

/** Without run_id: the latest review of each agent + running runs. With run_id: that run. */
export async function getFindings(deps: ServiceDeps, args: GetFindingsArgs): Promise<FindingsResult> {
  const { api } = deps;
  const { repo, pull } = await resolvePr(api, args.repo, args.pr);
  const view = { minSeverity: args.min_severity, detail: args.detail };
  const runs = await api.listRuns(pull.id);

  if (args.run_id !== undefined) {
    const run = runs.find((r) => r.run_id === args.run_id);
    if (!run) throw new ToolError(runNotFoundText(args.run_id, pull.number, repo.full_name));
    const agentName = run.agent_name ?? run.agent_id ?? 'unknown';
    switch (runOutcome(run)) {
      case 'running':
        return { status: 'running', run_id: run.run_id, agent: agentName, next: stillRunningNext(run.run_id) };
      case 'failed': {
        const key = run.error ? missingConfigKey(run.error) : null;
        throw new ToolError(key ? notConfiguredText(key) : runFailedText(run.run_id, run.error));
      }
      case 'cancelled':
        throw new ToolError(runCancelledText(run.run_id));
      case 'done': {
        const review = (await api.listReviews(pull.id)).find((r) => r.run_id === run.run_id);
        if (!review) throw new ToolError(reviewNotStoredText(run.run_id));
        const v = formatReview(review, view);
        return {
          status: 'done',
          run_id: run.run_id,
          agent: v.agent,
          verdict: v.verdict,
          score: v.score,
          findings: v.findings,
          ...(v.more ? { more: v.more } : {}),
        };
      }
    }
  }

  const reviews = latestPerAgent(await api.listReviews(pull.id)).map((r) => formatReview(r, view));
  const running: RunningView[] = runs
    .filter((r) => runOutcome(r) === 'running')
    .map((r) => ({ run_id: r.run_id, agent: r.agent_name ?? r.agent_id ?? 'unknown' }));
  const next =
    reviews.length === 0 ? (running.length > 0 ? reviewRunningNext() : noReviewsNext()) : undefined;
  return { pr: pull.number, reviews, running, ...(next ? { next } : {}) };
}
