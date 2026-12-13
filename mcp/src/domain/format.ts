import type { Agent, ApiFinding, ApiReview, BlastRadius, ConventionsState, Run, Severity } from './api-types.js';
import {
  CONVENTIONS_SUFFIX,
  MAX_DESCRIPTION_CHARS,
  MAX_FINDINGS,
  MAX_TEXT_CHARS,
  SKILL_NAME_FALLBACK,
  SKILL_NAME_MAX,
} from './constants.js';
import {
  ToolError,
  blastNoteText,
  clip,
  conventionsScanFailedNote,
  conventionsScanRunningNote,
  noScanText,
  noneAcceptedText,
  scanFailedText,
  scanRunningText,
} from './errors.js';
import type {
  AgentView,
  BlastRadiusResult,
  ConventionsResult,
  FindingView,
  ListAgentsResult,
  ReviewView,
} from './results.js';

export type RunOutcome = 'done' | 'failed' | 'cancelled' | 'running';

/** done | failed | cancelled are terminal; any other status (or null) is still running. */
export function runOutcome(run: Pick<Run, 'status'>): RunOutcome {
  const s = run.status;
  return s === 'done' || s === 'failed' || s === 'cancelled' ? s : 'running';
}

const SEVERITY_RANK: Record<string, number> = { CRITICAL: 0, WARNING: 1, SUGGESTION: 2 };
const rank = (severity: string): number => SEVERITY_RANK[severity] ?? 3;

export function formatAgents(agents: readonly Agent[]): ListAgentsResult {
  return {
    agents: agents.map(
      (a): AgentView => ({
        id: a.id,
        name: a.name,
        description: clip((a.description.split('\n')[0] ?? '').trim(), MAX_DESCRIPTION_CHARS),
        model: a.model,
        enabled: a.enabled,
        skill_count: a.skill_count ?? 0,
      }),
    ),
  };
}

function formatFinding(f: ApiFinding, detail: boolean): FindingView {
  const view: FindingView = {
    id: f.id,
    severity: f.severity,
    category: f.category,
    file: f.file,
    line: f.start_line,
    title: f.title,
  };
  if (detail) {
    view.rationale = clip(f.rationale, MAX_TEXT_CHARS);
    if (f.suggestion) view.suggestion = clip(f.suggestion, MAX_TEXT_CHARS);
  }
  return view;
}

/** Findings at or above `minSeverity`, worst first, capped at MAX_FINDINGS. */
export function formatReview(
  review: ApiReview,
  opts: { minSeverity: Severity; detail: boolean },
): ReviewView {
  const limit = rank(opts.minSeverity);
  const kept = review.findings
    .filter((f) => rank(f.severity) <= limit)
    .sort((a, b) => rank(a.severity) - rank(b.severity) || a.file.localeCompare(b.file) || a.start_line - b.start_line);
  const view: ReviewView = {
    run_id: review.run_id,
    agent: review.agent_name ?? review.agent_id ?? 'unknown',
    verdict: review.verdict,
    score: review.score,
    created_at: review.created_at,
    findings: kept.slice(0, MAX_FINDINGS).map((f) => formatFinding(f, opts.detail)),
  };
  if (kept.length > MAX_FINDINGS) {
    view.more = `+${kept.length - MAX_FINDINGS} more — narrow with min_severity`;
  }
  return view;
}

/** The newest review of every agent (by `created_at`). */
export function latestPerAgent(reviews: readonly ApiReview[]): ApiReview[] {
  const newestFirst = [...reviews].sort((a, b) => b.created_at.localeCompare(a.created_at));
  const seen = new Set<string>();
  const out: ApiReview[] = [];
  for (const r of newestFirst) {
    const key = r.agent_id ?? r.agent_name ?? r.run_id ?? r.created_at;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(r);
  }
  return out;
}

/** "Next.js_App" → "next-js-app-conventions". Copy of server/src/modules/conventions/domain.ts — change both. */
export function skillNameFor(repoName: string): string {
  const slug =
    repoName
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, SKILL_NAME_MAX - CONVENTIONS_SUFFIX.length)
      .replace(/-+$/g, '') || SKILL_NAME_FALLBACK;
  return `${slug}${CONVENTIONS_SUFFIX}`;
}

/** The route's JSON as is; a degraded map also gets a `note` with the next step. */
export function withBlastNote(blast: BlastRadius, pr: number, repoId: string): BlastRadiusResult {
  if (!blast.degraded || blast.reason === null) return blast;
  return { ...blast, note: blastNoteText(blast.reason, blast.repo, pr, repoId) };
}

/** Accepted conventions only; throws a ToolError when there is nothing to give yet. */
export function formatConventions(
  state: ConventionsState,
  repo: { name: string; full_name: string },
): ConventionsResult {
  const accepted = state.candidates.filter((c) => c.status === 'accepted');
  const latest = state.latest_scan;
  const inFlight = latest?.status === 'queued' || latest?.status === 'running';
  const failed = latest?.status === 'failed';

  if (!state.scan && !latest) throw new ToolError(noScanText(repo.full_name));
  if (accepted.length === 0) {
    if (inFlight) throw new ToolError(scanRunningText(repo.full_name));
    if (failed) throw new ToolError(scanFailedText(repo.full_name, latest?.error));
    throw new ToolError(noneAcceptedText(repo.full_name, state.candidates.length));
  }

  const result: ConventionsResult = {
    repo: repo.full_name,
    skill: skillNameFor(repo.name),
    conventions: accepted.map((c) => ({
      category: c.category,
      rule: c.rule,
      file: c.evidence_path,
      line: c.evidence_start_line,
    })),
  };
  if (inFlight) result.note = conventionsScanRunningNote();
  else if (failed) result.note = conventionsScanFailedNote();
  return result;
}
