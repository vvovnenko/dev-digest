import type {
  Agent,
  ApiFinding,
  ApiReview,
  BlastRadius,
  ConventionsState,
  Pull,
  Repo,
  Run,
} from '../../src/domain/api-types.js';

/** A healthy (not degraded) blast radius of acme/shop-api. */
export const blast = (over: Partial<BlastRadius> = {}): BlastRadius => ({
  changed_symbols: [{ name: 'loadConfig', file: 'src/config.ts', kind: 'function' }],
  downstream: [
    {
      symbol: 'loadConfig',
      callers: [{ name: 'main', file: 'src/server.ts', line: 7 }],
      endpoints_affected: ['GET /health'],
      crons_affected: [],
    },
  ],
  summary: '1 changed symbol · 1 caller · 1 endpoint · 0 crons',
  repo: 'acme/shop-api',
  ref: 'abc123',
  degraded: false,
  reason: null,
  totals: { symbols: 1, callers: 1, endpoints: 1, crons: 0 },
  callers_capped: false,
  endpoints_unattributed: [],
  ...over,
});

export const repo = (over: Partial<Repo> = {}): Repo => ({
  id: 'repo-1',
  name: 'shop-api',
  full_name: 'acme/shop-api',
  ...over,
});

export const pull = (number: number, over: Partial<Pull> = {}): Pull => ({
  id: `pr-${number}`,
  number,
  title: `PR ${number}`,
  ...over,
});

export const agent = (over: Partial<Agent> = {}): Agent => ({
  id: 'agent-general',
  name: 'General',
  description: 'Reviews everything',
  model: 'deepseek/deepseek-v4-flash',
  enabled: true,
  skill_count: 2,
  ...over,
});

export const run = (over: Partial<Run> = {}): Run => ({
  run_id: 'run-1',
  agent_id: 'agent-general',
  agent_name: 'General',
  status: 'running',
  error: null,
  ...over,
});

export const finding = (over: Partial<ApiFinding> = {}): ApiFinding => ({
  id: 'f-1',
  severity: 'WARNING',
  category: 'bug',
  title: 'Null deref',
  file: 'src/a.ts',
  start_line: 10,
  rationale: 'because',
  suggestion: 'fix it',
  ...over,
});

export const review = (over: Partial<ApiReview> = {}): ApiReview => ({
  run_id: 'run-1',
  agent_id: 'agent-general',
  agent_name: 'General',
  verdict: 'request_changes',
  score: 61,
  created_at: '2026-11-25T10:00:00Z',
  findings: [finding()],
  ...over,
});

export const conventions = (over: Partial<ConventionsState> = {}): ConventionsState => ({
  scan: { id: 'scan-1' },
  latest_scan: { status: 'done' },
  candidates: [
    {
      category: 'naming',
      rule: 'Use kebab-case file names',
      evidence_path: 'src/foo-bar.ts',
      evidence_start_line: 1,
      status: 'accepted',
    },
    {
      category: 'testing',
      rule: 'Test at the seams',
      evidence_path: 'test/a.test.ts',
      evidence_start_line: 3,
      status: 'pending',
    },
  ],
  ...over,
});
