import { describe, expect, it } from 'vitest';
import { HttpDevDigestApi } from '../src/adapters/http-api.js';
import { DevDigestApiError } from '../src/ports.js';
import { blast } from './helpers/fixtures.js';

interface Call {
  url: string;
  method: string | undefined;
  body: string | undefined;
}

function stub(respond: (call: Call) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const fetchStub = (async (input: string | URL | Request, init?: RequestInit) => {
    const call: Call = {
      url: String(input),
      method: init?.method,
      body: typeof init?.body === 'string' ? init.body : undefined,
    };
    calls.push(call);
    return respond(call);
  }) as typeof fetch;
  return { calls, api: new HttpDevDigestApi({ baseUrl: 'http://api.test/', fetch: fetchStub }) };
}

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const failure = async (p: Promise<unknown>): Promise<DevDigestApiError> => {
  try {
    await p;
  } catch (e) {
    expect(e).toBeInstanceOf(DevDigestApiError);
    return e as DevDigestApiError;
  }
  throw new Error('did not throw');
};

describe('HttpDevDigestApi', () => {
  it('calls the right routes, encodes ids and posts {agentId}', async () => {
    const { api, calls } = stub((c) => {
      if (c.method === 'POST') return json({ pr_id: 'p', runs: [{ run_id: 'r1', agent_id: 'a1', agent_name: 'General' }], reviews: [] });
      return json([]);
    });
    await api.listRepos();
    await api.listAgents();
    await api.listPulls('r/1');
    await api.listRuns('p 1');
    await api.listReviews('p1');
    await api.getConventions('r1').catch(() => undefined);
    const runs = await api.startReview('p1', 'a1');

    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual([
      'GET http://api.test/repos',
      'GET http://api.test/agents',
      'GET http://api.test/repos/r%2F1/pulls',
      'GET http://api.test/pulls/p%201/runs',
      'GET http://api.test/pulls/p1/reviews',
      'GET http://api.test/repos/r1/conventions',
      'POST http://api.test/pulls/p1/review',
    ]);
    expect(JSON.parse(calls[6]?.body ?? '{}')).toEqual({ agentId: 'a1' });
    expect(runs).toEqual([{ run_id: 'r1', agent_id: 'a1', agent_name: 'General' }]);
  });

  it('reads the blast radius from GET /pulls/:id/blast, encoding the id', async () => {
    const { api, calls } = stub(() => json(blast()));
    expect(await api.getBlastRadius('p 1')).toEqual(blast());
    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual(['GET http://api.test/pulls/p%201/blast']);
  });

  it('reports a blast body that does not match the schema as a contract error', async () => {
    const { api } = stub(() => json({ ...blast(), reason: 'because' }));
    expect(await failure(api.getBlastRadius('p1'))).toMatchObject({
      kind: 'contract',
      route: 'GET /pulls/:id/blast',
      message: 'reason',
    });
    const missing: Record<string, unknown> = { ...blast() };
    delete missing.totals;
    const { api: api2 } = stub(() => json(missing));
    expect(await failure(api2.getBlastRadius('p1'))).toMatchObject({ kind: 'contract', message: 'totals' });
  });

  it.each([
    [404, 'not_found'],
    [409, 'run_in_progress'],
    [429, 'rate_limited'],
    [403, 'forbidden_host'],
    [500, 'config_error'],
  ])('maps %i to an http error with the envelope code', async (status, code) => {
    const { api } = stub(() => json({ error: { code, message: 'nope', details: null } }, status));
    const err = await failure(api.listAgents());
    expect(err).toMatchObject({ kind: 'http', status, code, message: 'nope', route: 'GET /agents' });
  });

  it('falls back to code "unknown" when the envelope does not parse', async () => {
    const { api } = stub(() => new Response('<html>bad gateway</html>', { status: 502, statusText: 'Bad Gateway' }));
    expect(await failure(api.listRepos())).toMatchObject({ kind: 'http', status: 502, code: 'unknown' });
  });

  it('reports a refused connection as unreachable', async () => {
    const api = new HttpDevDigestApi({
      baseUrl: 'http://api.test',
      fetch: (() => Promise.reject(new TypeError('fetch failed: ECONNREFUSED'))) as typeof fetch,
    });
    expect(await failure(api.listRepos())).toMatchObject({ kind: 'unreachable', route: 'GET /repos' });
  });

  it('strips unknown fields: system_prompt never reaches the result', async () => {
    const { api } = stub(() =>
      json([
        { id: 'a1', name: 'General', description: 'd', model: 'm', enabled: true, skill_count: 1, system_prompt: 'SECRET', version: 3 },
      ]),
    );
    const [agent] = await api.listAgents();
    expect(agent).toEqual({ id: 'a1', name: 'General', description: 'd', model: 'm', enabled: true, skill_count: 1 });
    expect(JSON.stringify(agent)).not.toContain('SECRET');
  });

  it('reports a field of the wrong type as a contract error naming the path', async () => {
    const { api } = stub(() => json([{ id: 'r1', name: 'x', full_name: 42 }]));
    expect(await failure(api.listRepos())).toMatchObject({ kind: 'contract', route: 'GET /repos', message: '0.full_name' });
  });
});
