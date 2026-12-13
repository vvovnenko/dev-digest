import { z } from 'zod';

/**
 * Narrow views of the DevDigest API responses. mcp/ keeps its own Zod 4 schemas
 * and never imports `@devdigest/shared`: unknown fields are stripped (so e.g.
 * an agent's `system_prompt` never reaches the model) and a drifted field type
 * surfaces as a `contract` error.
 */

export const RepoSchema = z.object({
  id: z.string(),
  name: z.string(),
  full_name: z.string(),
});
export type Repo = z.infer<typeof RepoSchema>;

/** `id` is missing for PRs that are listed but not imported yet. */
export const PullSchema = z.object({
  id: z.string().nullish(),
  number: z.number().int(),
  title: z.string(),
});
export type Pull = z.infer<typeof PullSchema>;

/** A PR that is imported (has an id). */
export interface ImportedPull {
  id: string;
  number: number;
  title: string;
}

export const AgentSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  model: z.string(),
  enabled: z.boolean(),
  skill_count: z.number().int().nullish(),
});
export type Agent = z.infer<typeof AgentSchema>;

export const StartedRunsSchema = z.object({
  runs: z.array(
    z.object({
      run_id: z.string(),
      agent_id: z.string(),
      agent_name: z.string(),
    }),
  ),
});
export type StartedRuns = z.infer<typeof StartedRunsSchema>;

export const RunSchema = z.object({
  run_id: z.string(),
  agent_id: z.string().nullable(),
  agent_name: z.string().nullable(),
  /** done | failed | cancelled are terminal; anything else counts as running. */
  status: z.string().nullable(),
  error: z.string().nullable(),
});
export type Run = z.infer<typeof RunSchema>;

export const FindingSchema = z.object({
  id: z.string(),
  severity: z.string(),
  category: z.string(),
  title: z.string(),
  file: z.string(),
  start_line: z.number().int(),
  rationale: z.string(),
  suggestion: z.string().nullish(),
});
export type ApiFinding = z.infer<typeof FindingSchema>;

export const ReviewSchema = z.object({
  run_id: z.string().nullable(),
  agent_id: z.string().nullable(),
  agent_name: z.string().nullish(),
  verdict: z.string().nullable(),
  score: z.number().nullable(),
  created_at: z.string(),
  findings: z.array(FindingSchema),
});
export type ApiReview = z.infer<typeof ReviewSchema>;

export const ConventionsStateSchema = z.object({
  scan: z.object({ id: z.string() }).nullable(),
  latest_scan: z
    .object({
      status: z.string(),
      error: z.string().nullish(),
    })
    .nullable(),
  candidates: z.array(
    z.object({
      category: z.string(),
      rule: z.string(),
      evidence_path: z.string(),
      evidence_start_line: z.number().int(),
      status: z.string(),
    }),
  ),
});
export type ConventionsState = z.infer<typeof ConventionsStateSchema>;

export const BLAST_REASONS = [
  'flag_off',
  'index_failed',
  'index_partial',
  'repo_too_large',
  'no_data',
  'no_pr_files',
] as const;
export type BlastReason = (typeof BLAST_REASONS)[number];

/** `GET /pulls/:id/blast` — every field of the API's `PrBlastRadius`. */
export const BlastRadiusSchema = z.object({
  changed_symbols: z.array(z.object({ name: z.string(), file: z.string(), kind: z.string() })),
  downstream: z.array(
    z.object({
      symbol: z.string(),
      callers: z.array(z.object({ name: z.string(), file: z.string(), line: z.number().int() })),
      endpoints_affected: z.array(z.string()),
      crons_affected: z.array(z.string()),
    }),
  ),
  summary: z.string(),
  repo: z.string(),
  ref: z.string(),
  degraded: z.boolean(),
  reason: z.enum(BLAST_REASONS).nullable(),
  totals: z.object({
    symbols: z.number().int(),
    callers: z.number().int(),
    endpoints: z.number().int(),
    crons: z.number().int(),
  }),
  callers_capped: z.boolean(),
  endpoints_unattributed: z.array(z.string()),
});
export type BlastRadius = z.infer<typeof BlastRadiusSchema>;

/** `{ error: { code, message, details } }` — the API's error envelope. */
export const ErrorEnvelopeSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
  }),
});

export const SEVERITIES = ['CRITICAL', 'WARNING', 'SUGGESTION'] as const;
export type Severity = (typeof SEVERITIES)[number];
