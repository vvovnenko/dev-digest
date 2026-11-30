import type { BlastRadius } from './api-types.js';

/** Result shapes of the scenarios — what the tools serialise for the model. */

/** The route's JSON, plus the next step when the index is incomplete. */
export type BlastRadiusResult = BlastRadius & { note?: string };

export interface FindingView {
  id: string;
  severity: string;
  category: string;
  file: string;
  line: number;
  title: string;
  rationale?: string;
  suggestion?: string;
}

export interface ReviewView {
  run_id: string | null;
  agent: string;
  verdict: string | null;
  score: number | null;
  created_at: string;
  findings: FindingView[];
  more?: string;
}

export interface AgentView {
  id: string;
  name: string;
  description: string;
  model: string;
  enabled: boolean;
  skill_count: number;
}

export interface ListAgentsResult {
  agents: AgentView[];
}

export interface RunningView {
  run_id: string;
  agent: string;
}

export type RunAgentResult =
  | {
      status: 'done';
      run_id: string;
      agent: string;
      verdict: string | null;
      score: number | null;
      findings: FindingView[];
      more?: string;
      reused?: boolean;
    }
  | { status: 'running'; run_id: string; agent: string; next: string; reused?: boolean };

export type FindingsResult =
  | { pr: number; reviews: ReviewView[]; running: RunningView[]; next?: string }
  | {
      status: 'done';
      run_id: string;
      agent: string;
      verdict: string | null;
      score: number | null;
      findings: FindingView[];
      more?: string;
    }
  | { status: 'running'; run_id: string; agent: string; next: string };

export interface ConventionView {
  category: string;
  rule: string;
  file: string;
  line: number;
}

export interface ConventionsResult {
  repo: string;
  skill: string;
  conventions: ConventionView[];
  note?: string;
}
