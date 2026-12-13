import { z } from 'zod';
import {
  AgentSchema,
  BlastRadiusSchema,
  ConventionsStateSchema,
  ErrorEnvelopeSchema,
  PullSchema,
  RepoSchema,
  ReviewSchema,
  RunSchema,
  StartedRunsSchema,
  type Agent,
  type ApiReview,
  type BlastRadius,
  type ConventionsState,
  type Pull,
  type Repo,
  type Run,
  type StartedRuns,
} from '../domain/api-types.js';
import { REQUEST_TIMEOUT_MS } from '../domain/constants.js';
import { DevDigestApiError, type DevDigestApi } from '../ports.js';

export interface HttpDevDigestApiOptions {
  baseUrl: string;
  fetch?: typeof fetch | undefined;
  timeoutMs?: number | undefined;
}

interface Endpoint {
  method: 'GET' | 'POST';
  /** Route template with an optional `:id`, e.g. `/pulls/:id/runs`; also the label in errors. */
  template: string;
  id?: string;
}

/** fetch-based DevDigest API client. Writes nothing to stdout (it is the MCP wire). */
export class HttpDevDigestApi implements DevDigestApi {
  private readonly baseUrl: string;
  private readonly fetchFn: typeof fetch;
  private readonly timeoutMs: number;

  constructor(opts: HttpDevDigestApiOptions) {
    this.baseUrl = opts.baseUrl.replace(/\/+$/, '');
    this.fetchFn = opts.fetch ?? fetch;
    this.timeoutMs = opts.timeoutMs ?? REQUEST_TIMEOUT_MS;
  }

  listRepos(): Promise<Repo[]> {
    return this.call({ method: 'GET', template: '/repos' }, z.array(RepoSchema));
  }

  listPulls(repoId: string): Promise<Pull[]> {
    return this.call({ method: 'GET', template: '/repos/:id/pulls', id: repoId }, z.array(PullSchema));
  }

  listAgents(): Promise<Agent[]> {
    return this.call({ method: 'GET', template: '/agents' }, z.array(AgentSchema));
  }

  async startReview(prId: string, agentId: string): Promise<StartedRuns['runs']> {
    const started = await this.call(
      { method: 'POST', template: '/pulls/:id/review', id: prId },
      StartedRunsSchema,
      { agentId },
    );
    return started.runs;
  }

  listRuns(prId: string): Promise<Run[]> {
    return this.call({ method: 'GET', template: '/pulls/:id/runs', id: prId }, z.array(RunSchema));
  }

  listReviews(prId: string): Promise<ApiReview[]> {
    return this.call({ method: 'GET', template: '/pulls/:id/reviews', id: prId }, z.array(ReviewSchema));
  }

  getConventions(repoId: string): Promise<ConventionsState> {
    return this.call({ method: 'GET', template: '/repos/:id/conventions', id: repoId }, ConventionsStateSchema);
  }

  getBlastRadius(prId: string): Promise<BlastRadius> {
    return this.call({ method: 'GET', template: '/pulls/:id/blast', id: prId }, BlastRadiusSchema);
  }

  private async call<T>(endpoint: Endpoint, schema: z.ZodType<T>, body?: unknown): Promise<T> {
    const route = `${endpoint.method} ${endpoint.template}`;
    // Ids come from earlier API responses; encode them anyway.
    const path =
      endpoint.id === undefined ? endpoint.template : endpoint.template.replace(':id', encodeURIComponent(endpoint.id));

    let res: Response;
    try {
      res = await this.fetchFn(`${this.baseUrl}${path}`, {
        method: endpoint.method,
        headers:
          body === undefined
            ? { accept: 'application/json' }
            : { accept: 'application/json', 'content-type': 'application/json' },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (err) {
      throw new DevDigestApiError({
        kind: 'unreachable',
        route,
        message: err instanceof Error ? err.message : String(err),
      });
    }

    const json: unknown = await res.json().catch(() => undefined);

    if (!res.ok) {
      const envelope = ErrorEnvelopeSchema.safeParse(json);
      throw new DevDigestApiError({
        kind: 'http',
        route,
        status: res.status,
        code: envelope.success ? envelope.data.error.code : 'unknown',
        message: envelope.success ? envelope.data.error.message : res.statusText || `HTTP ${res.status}`,
      });
    }

    const parsed = schema.safeParse(json);
    if (!parsed.success) {
      throw new DevDigestApiError({
        kind: 'contract',
        route,
        message: parsed.error.issues[0]?.path.join('.') || '(root)',
      });
    }
    return parsed.data;
  }
}
