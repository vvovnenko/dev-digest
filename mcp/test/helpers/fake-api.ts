import type {
  Agent,
  ApiReview,
  BlastRadius,
  ConventionsState,
  Pull,
  Repo,
  Run,
  StartedRuns,
} from '../../src/domain/api-types.js';
import type { DevDigestApi } from '../../src/ports.js';
import type { ServiceDeps } from '../../src/services/deps.js';
import { agent, blast, repo } from './fixtures.js';

type Method = keyof DevDigestApi;

/** In-memory DevDigestApi: plain state, call log, scripted errors, a hook per listRuns poll. */
export class FakeApi implements DevDigestApi {
  repos: Repo[] = [repo()];
  pulls: Record<string, Pull[]> = { 'repo-1': [{ id: 'pr-485', number: 485, title: 'Add cache' }] };
  agents: Agent[] = [agent()];
  runs: Run[] = [];
  reviews: ApiReview[] = [];
  conventions: ConventionsState = { scan: null, latest_scan: null, candidates: [] };

  blast: BlastRadius = blast();
  /** PR ids `getBlastRadius` was called with. */
  blastPrIds: string[] = [];

  /** Every call as "method" — compare against it to prove nothing else was called. */
  calls: Method[] = [];
  /** Throw this from the given method. */
  errors: Partial<Record<Method, Error>> = {};
  /** Runs after each listRuns() call is recorded; `n` is the 1-based poll count. Mutate state here. */
  onListRuns: ((n: number, api: FakeApi) => void) | undefined;
  private polls = 0;
  private started = 0;

  count(method: Method): number {
    return this.calls.filter((c) => c === method).length;
  }

  private enter(method: Method): void {
    this.calls.push(method);
    const err = this.errors[method];
    if (err) throw err;
  }

  async listRepos(): Promise<Repo[]> {
    this.enter('listRepos');
    return this.repos;
  }

  async listPulls(repoId: string): Promise<Pull[]> {
    this.enter('listPulls');
    return this.pulls[repoId] ?? [];
  }

  async listAgents(): Promise<Agent[]> {
    this.enter('listAgents');
    return this.agents;
  }

  async startReview(_prId: string, agentId: string): Promise<StartedRuns['runs']> {
    this.enter('startReview');
    const a = this.agents.find((x) => x.id === agentId);
    const run: Run = {
      run_id: `run-new-${++this.started}`,
      agent_id: agentId,
      agent_name: a?.name ?? null,
      status: 'running',
      error: null,
    };
    this.runs.unshift(run);
    return [{ run_id: run.run_id, agent_id: agentId, agent_name: a?.name ?? '' }];
  }

  async listRuns(_prId: string): Promise<Run[]> {
    this.enter('listRuns');
    this.polls += 1;
    this.onListRuns?.(this.polls, this);
    return this.runs;
  }

  async listReviews(_prId: string): Promise<ApiReview[]> {
    this.enter('listReviews');
    return this.reviews;
  }

  async getConventions(_repoId: string): Promise<ConventionsState> {
    this.enter('getConventions');
    return this.conventions;
  }

  async getBlastRadius(prId: string): Promise<BlastRadius> {
    this.enter('getBlastRadius');
    this.blastPrIds.push(prId);
    return this.blast;
  }
}

/** A fake clock: `sleep` advances `now` by the requested time, and returns early on abort. */
export function fakeClock(): Pick<ServiceDeps, 'sleep' | 'now'> & { time: () => number; sleeps: number[] } {
  let t = 0;
  const sleeps: number[] = [];
  return {
    sleeps,
    time: () => t,
    now: () => t,
    sleep: async (ms, signal) => {
      if (signal?.aborted) return;
      sleeps.push(ms);
      t += ms;
    },
  };
}

export function makeDeps(api: FakeApi, over: Partial<ServiceDeps> = {}): ServiceDeps & { clock: ReturnType<typeof fakeClock> } {
  const clock = fakeClock();
  return { api, sleep: clock.sleep, now: clock.now, waitMs: 100_000, pollMs: 3_000, clock, ...over };
}
