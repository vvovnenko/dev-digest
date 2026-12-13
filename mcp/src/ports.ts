import type {
  Agent,
  ApiReview,
  BlastRadius,
  ConventionsState,
  Pull,
  Repo,
  Run,
  StartedRuns,
} from './domain/api-types.js';

/**
 * How a call to the DevDigest API failed.
 * - unreachable: the request never got an answer (refused, DNS, timeout)
 * - http: a non-2xx answer; `status` and `code` come from the error envelope
 * - contract: a 2xx answer whose body does not match the schema in domain/api-types
 */
export type ApiErrorKind = 'unreachable' | 'http' | 'contract';

export class DevDigestApiError extends Error {
  readonly kind: ApiErrorKind;
  readonly route: string;
  readonly status: number | undefined;
  readonly code: string | undefined;

  constructor(init: { kind: ApiErrorKind; route: string; message: string; status?: number; code?: string }) {
    super(init.message);
    this.name = 'DevDigestApiError';
    this.kind = init.kind;
    this.route = init.route;
    this.status = init.status;
    this.code = init.code;
  }
}

/**
 * What the scenarios need from DevDigest. Deliberately has no cancel: an MCP
 * call that gives up waiting leaves the run going (D4).
 */
export interface DevDigestApi {
  listRepos(): Promise<Repo[]>;
  listPulls(repoId: string): Promise<Pull[]>;
  listAgents(): Promise<Agent[]>;
  startReview(prId: string, agentId: string): Promise<StartedRuns['runs']>;
  listRuns(prId: string): Promise<Run[]>;
  listReviews(prId: string): Promise<ApiReview[]>;
  getConventions(repoId: string): Promise<ConventionsState>;
  getBlastRadius(prId: string): Promise<BlastRadius>;
}
