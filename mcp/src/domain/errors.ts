import type { BlastReason } from './api-types.js';
import { MAX_ERROR_CHARS } from './constants.js';

/**
 * A failure the model can act on. The message is the exact text returned to it
 * as an `isError` tool result (English: fewer tokens than other languages).
 */
export class ToolError extends Error {
  constructor(text: string) {
    super(text);
    this.name = 'ToolError';
  }
}

/** Cut to `max` chars, ending with "…" when something was dropped. */
export function clip(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}

/** `OPENROUTER_API_KEY` out of "OPENROUTER_API_KEY is not configured", else null. */
export function missingConfigKey(message: string): string | null {
  return /\b([A-Z][A-Z0-9_]{2,}) is not configured/.exec(message)?.[1] ?? null;
}

export const unreachableText = (url: string): string =>
  `DevDigest API is not reachable at ${url}. Start it with ./scripts/dev.sh (or set DEVDIGEST_API_URL), then retry.`;

export const forbiddenHostText = (host: string): string =>
  `DevDigest API rejected host ${host}. Use http://localhost:3001 in DEVDIGEST_API_URL.`;

export const repoFormatText = (input: string): string => `repo must be "owner/name", got "${input}".`;

export const repoNotFoundText = (input: string, known: readonly string[], max: number): string => {
  if (known.length === 0) return 'No repos in DevDigest yet — add one in the UI.';
  const shown = known.slice(0, max).join(', ');
  const more = known.length > max ? `, +${known.length - max} more` : '';
  return `Repo "${input}" is not in DevDigest. Known: ${shown}${more}. Add it in the DevDigest UI.`;
};

export const pullNotFoundText = (pr: number, repo: string, latest: readonly number[]): string =>
  `PR ${pr} is not imported for ${repo}. Latest imported: ${latest.map((n) => `#${n}`).join(', ') || 'none'}. Import or refresh it in the DevDigest UI.`;

export const agentNotFoundText = (input: string): string =>
  `Agent "${input}" not found. Call list_agents for valid ids.`;

export const agentAmbiguousText = (input: string, matches: readonly string[]): string =>
  `Agent name "${input}" matches several agents: ${matches.join(', ')}. Pass the id.`;

export const agentDisabledText = (name: string): string =>
  `Agent "${name}" is disabled. Enable it in DevDigest or pick an enabled agent from list_agents.`;

export const alreadyRunningText = (pr: number): string =>
  `A review by this agent is already running on PR ${pr}. Call get_findings(repo, pr) in ~30 s.`;

export const rateLimitText = (apiMessage: string): string =>
  `DevDigest rate limit (${clip(apiMessage, MAX_ERROR_CHARS)}). Reviews: 10/min. Retry in ~60 s.`;

export const notConfiguredText = (key: string): string =>
  `DevDigest has no ${key} configured. Add it in DevDigest Settings, then retry.`;

export const runFailedText = (runId: string, error: string | null): string =>
  `Run ${runId} failed: ${clip(error ?? 'no error message', MAX_ERROR_CHARS)}. Retry run_agent_on_pr if transient, or check the run in DevDigest.`;

export const runCancelledText = (runId: string): string =>
  `Run ${runId} was cancelled in DevDigest. Call run_agent_on_pr to start a new one.`;

export const reviewNotStoredText = (runId: string): string =>
  `Run ${runId} finished but its review is not stored yet. Call get_findings with run_id in ~10 s.`;

export const runNotFoundText = (runId: string, pr: number, repo: string): string =>
  `Run ${runId} not found on PR ${pr} of ${repo}. Call get_findings without run_id.`;

export const noScanText = (repo: string): string =>
  `No convention scan for ${repo} yet. Scan it in DevDigest (repo → Conventions), accept rules, retry.`;

export const scanRunningText = (repo: string): string =>
  `A convention scan for ${repo} is running. Retry in 1–2 min.`;

export const scanFailedText = (repo: string, error: string | null | undefined): string =>
  `The last convention scan for ${repo} failed: ${clip(error ?? 'no error message', MAX_ERROR_CHARS)}. Re-run it in DevDigest.`;

export const noneAcceptedText = (repo: string, candidates: number): string =>
  `${repo} has ${candidates} convention candidates, none accepted. Accept them in DevDigest (Conventions), then retry.`;

export const contractText = (route: string, firstIssuePath: string): string =>
  `DevDigest API returned an unexpected ${route} response (mcp/ and API out of sync): ${firstIssuePath}.`;

export const httpErrorText = (status: number, code: string, message: string): string =>
  `DevDigest API error ${status} ${code}: ${clip(message, MAX_ERROR_CHARS)}.`;

/** The next step for a degraded blast radius; `repo` is "owner/name", `repoId` the API's repo id. */
export const blastNoteText = (reason: BlastReason, repo: string, pr: number, repoId: string): string => {
  switch (reason) {
    case 'index_partial':
      return `Index of ${repo} is partial; some callers may be missing. Resync it (POST /repos/${repoId}/resync on the DevDigest API), wait ~1 min, retry.`;
    case 'index_failed':
      return `Indexing ${repo} failed; callers come from a text search. Resync it (POST /repos/${repoId}/resync on the DevDigest API), wait ~1 min, retry.`;
    case 'no_data':
      return `${repo} has no repo index (no local clone or never indexed); callers are missing. Re-add the repo in DevDigest to clone and index it.`;
    case 'repo_too_large':
      return `${repo} is too large to index fully; the map is partial. Use get_findings for this PR.`;
    case 'flag_off':
      return 'Repo intelligence is off on the DevDigest API (REPO_INTEL_ENABLED=false). Turn it on, restart the API, retry.';
    case 'no_pr_files':
      return `No changed files stored for PR ${pr} of ${repo}. Open the PR in DevDigest once to sync its files, then retry.`;
  }
};

export const stillRunningNext = (runId: string): string =>
  `Still running. Call get_findings with repo, pr and run_id "${runId}" in ~30 s.`;

export const cancelledBeforeStartText = (): string =>
  'The call was cancelled before the review started; no run was created.';

export const noReviewsNext= (): string => 'No reviews yet — call run_agent_on_pr';

export const reviewRunningNext = (): string =>
  'A run is in progress. Call get_findings again in ~30 s.';

export const conventionsScanRunningNote = (): string =>
  'A newer scan is running; the list may change.';

export const conventionsScanFailedNote = (): string =>
  'The latest scan failed; the list is from an earlier scan.';
