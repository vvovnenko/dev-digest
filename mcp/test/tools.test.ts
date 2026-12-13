import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import type { CallToolResult } from '@modelcontextprotocol/client';
import { afterEach, describe, expect, it } from 'vitest';
import { blastNoteText, pullNotFoundText } from '../src/domain/errors.js';
import { DevDigestApiError } from '../src/ports.js';
import { createServer } from '../src/server.js';
import { FakeApi, makeDeps } from './helpers/fake-api.js';
import { blast, conventions, finding, review, run } from './helpers/fixtures.js';

const API_URL = 'http://localhost:3001';
const closers: Array<() => Promise<void>> = [];
afterEach(async () => {
  await Promise.all(closers.splice(0).map((close) => close()));
});

async function connect(api: FakeApi, over: Parameters<typeof makeDeps>[1] = {}) {
  const services = makeDeps(api, over);
  const server = createServer({ services, apiUrl: API_URL });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  // Record what the server writes to the wire.
  const sent: Array<{ method?: string }> = [];
  const send = serverSide.send.bind(serverSide);
  serverSide.send = async (message, options) => {
    sent.push(message as { method?: string });
    return send(message, options);
  };
  const client = new Client({ name: 'test', version: '0' });
  await server.connect(serverSide);
  await client.connect(clientSide);
  closers.push(async () => {
    await client.close();
    await server.close();
  });
  return { client, sent };
}

const textOf = (res: CallToolResult): string => {
  expect(res.content).toHaveLength(1);
  const block = res.content[0];
  if (block?.type !== 'text') throw new Error('not a text block');
  return block.text;
};

const apiError = (init: ConstructorParameters<typeof DevDigestApiError>[0]) => new DevDigestApiError(init);

describe('tools/list', () => {
  it('lists the five tools in order with the right annotations', async () => {
    const { client } = await connect(new FakeApi());
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name)).toEqual([
      'list_agents',
      'run_agent_on_pr',
      'get_findings',
      'get_conventions',
      'get_blast_radius',
    ]);
    const ann = Object.fromEntries(tools.map((t) => [t.name, t.annotations]));
    expect(ann.run_agent_on_pr).toEqual({
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: true,
    });
    for (const name of ['list_agents', 'get_findings', 'get_conventions', 'get_blast_radius']) {
      expect(ann[name]).toEqual({ readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false });
    }
  });
});

describe('tool results', () => {
  it('are exactly one compact text block (no newline)', async () => {
    const api = new FakeApi();
    api.reviews = [review({ findings: [finding({ rationale: 'line1\nline2' })] })];
    const { client } = await connect(api);
    for (const call of [
      { name: 'list_agents', arguments: {} },
      { name: 'get_findings', arguments: { repo: 'acme/shop-api', pr: 485, detail: true } },
    ]) {
      const res = (await client.callTool(call)) as CallToolResult;
      expect(res.isError).toBeFalsy();
      const text = textOf(res);
      expect(text).not.toContain('\n');
      expect(() => JSON.parse(text)).not.toThrow();
    }
  });

  it('pass arguments to the services (defaults: all severities, no detail)', async () => {
    const api = new FakeApi();
    api.reviews = [review({ findings: [finding({ severity: 'SUGGESTION' })] })];
    const { client } = await connect(api);
    const res = (await client.callTool({ name: 'get_findings', arguments: { repo: 'acme/shop-api', pr: 485 } })) as CallToolResult;
    const body = JSON.parse(textOf(res));
    expect(body.reviews[0].findings).toHaveLength(1);
    expect(body.reviews[0].findings[0]).not.toHaveProperty('rationale');
  });

  it('get_conventions returns the skill name', async () => {
    const api = new FakeApi();
    api.conventions = conventions();
    const { client } = await connect(api);
    const conv = (await client.callTool({ name: 'get_conventions', arguments: { repo: 'acme/shop-api' } })) as CallToolResult;
    expect(JSON.parse(textOf(conv)).skill).toBe('shop-api-conventions');
  });

  it('get_blast_radius returns the route JSON as is for a healthy index', async () => {
    const api = new FakeApi();
    const { client } = await connect(api);
    const res = (await client.callTool({ name: 'get_blast_radius', arguments: { repo: 'acme/shop-api', pr: 485 } })) as CallToolResult;
    expect(res.isError).toBeUndefined();
    expect(JSON.parse(textOf(res))).toEqual(blast());
  });

  it('get_blast_radius adds a note, not an error, for a degraded index', async () => {
    const api = new FakeApi();
    api.blast = blast({ degraded: true, reason: 'no_data' });
    const { client } = await connect(api);
    const res = (await client.callTool({ name: 'get_blast_radius', arguments: { repo: 'acme/shop-api', pr: 485 } })) as CallToolResult;
    expect(res.isError).toBeUndefined();
    expect(JSON.parse(textOf(res))).toEqual({
      ...blast({ degraded: true, reason: 'no_data' }),
      note: blastNoteText('no_data', 'acme/shop-api', 485, 'repo-1'),
    });
  });

  it('get_blast_radius on a PR that is not imported is an error with the next step', async () => {
    const api = new FakeApi();
    const { client } = await connect(api);
    const res = (await client.callTool({ name: 'get_blast_radius', arguments: { repo: 'acme/shop-api', pr: 999 } })) as CallToolResult;
    expect(res.isError).toBe(true);
    expect(textOf(res)).toBe(pullNotFoundText(999, 'acme/shop-api', [485]));
    expect(api.count('getBlastRadius')).toBe(0);
  });
});

describe('errors become isError results', () => {
  const cases: Array<[string, Error, string]> = [
    ['unknown error (no stack trace)', new Error('x'), 'Unexpected error: x'],
    [
      'unreachable',
      apiError({ kind: 'unreachable', route: 'GET /agents', message: 'ECONNREFUSED' }),
      `DevDigest API is not reachable at ${API_URL}. Start it with ./scripts/dev.sh (or set DEVDIGEST_API_URL), then retry.`,
    ],
    [
      'forbidden host',
      apiError({ kind: 'http', route: 'GET /agents', status: 403, code: 'forbidden_host', message: 'x' }),
      'DevDigest API rejected host localhost:3001. Use http://localhost:3001 in DEVDIGEST_API_URL.',
    ],
    [
      'rate limit',
      apiError({ kind: 'http', route: 'GET /agents', status: 429, code: 'rate_limited', message: '10/min' }),
      'DevDigest rate limit (10/min). Reviews: 10/min. Retry in ~60 s.',
    ],
    [
      'config error',
      apiError({ kind: 'http', route: 'GET /agents', status: 500, code: 'config_error', message: 'OPENROUTER_API_KEY is not configured' }),
      'DevDigest has no OPENROUTER_API_KEY configured. Add it in DevDigest Settings, then retry.',
    ],
    [
      'other http',
      apiError({ kind: 'http', route: 'GET /agents', status: 502, code: 'unknown', message: 'bad gateway' }),
      'DevDigest API error 502 unknown: bad gateway.',
    ],
    [
      'contract',
      apiError({ kind: 'contract', route: 'GET /agents', message: '0.model' }),
      'DevDigest API returned an unexpected GET /agents response (mcp/ and API out of sync): 0.model.',
    ],
  ];

  it.each(cases)('%s', async (_name, error, expected) => {
    const api = new FakeApi();
    api.errors.listAgents = error;
    const { client } = await connect(api);
    const res = (await client.callTool({ name: 'list_agents', arguments: {} })) as CallToolResult;
    expect(res.isError).toBe(true);
    expect(textOf(res)).toBe(expected);
  });

  it('a ToolError from a service is returned as its own text', async () => {
    const { client } = await connect(new FakeApi());
    const res = (await client.callTool({ name: 'get_findings', arguments: { repo: 'nope', pr: 1 } })) as CallToolResult;
    expect(res.isError).toBe(true);
    expect(textOf(res)).toBe('repo must be "owner/name", got "nope".');
  });
});

describe('run_agent_on_pr at the edge', () => {
  const call = { name: 'run_agent_on_pr', arguments: { repo: 'acme/shop-api', pr: 485, agent: 'General' } };

  function finishing(api: FakeApi): void {
    api.onListRuns = (n, a) => {
      if (n !== 3) return;
      const r = a.runs[0] ?? run();
      a.runs = [{ ...r, status: 'done' }];
      a.reviews = [review({ run_id: r.run_id })];
    };
  }

  it('sends progress only when the client asked for it (progressToken)', async () => {
    const api = new FakeApi();
    finishing(api);
    const { client, sent } = await connect(api);
    const seen: number[] = [];
    const res = (await client.callTool(call, { onprogress: (p) => seen.push(p.progress) })) as CallToolResult;
    expect(JSON.parse(textOf(res)).status).toBe('done');
    expect(seen).toEqual([0, 3_000]);
    expect(sent.filter((m) => m.method === 'notifications/progress')).toHaveLength(2);

    const api2 = new FakeApi();
    finishing(api2);
    const second = await connect(api2);
    await second.client.callTool(call);
    expect(second.sent.filter((m) => m.method === 'notifications/progress')).toHaveLength(0);
  });

  it('a client abort reaches the service: no more polls, nothing cancelled', async () => {
    const api = new FakeApi();
    const ctrl = new AbortController();
    api.onListRuns = () => ctrl.abort();
    // A real (short) sleep that ends early on abort, so cancellation has time to travel.
    const sleep = (ms: number, signal?: AbortSignal) =>
      new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, ms);
        signal?.addEventListener('abort', () => {
          clearTimeout(timer);
          resolve();
        });
      });
    const { client } = await connect(api, { sleep, pollMs: 50, waitMs: 5_000 });
    await expect(client.callTool(call, { signal: ctrl.signal })).rejects.toBeDefined();
    await new Promise((r) => setTimeout(r, 150));
    expect(api.count('listRuns')).toBe(1);
    expect(api.count('startReview')).toBe(1);
    expect(api.runs[0]?.status).toBe('running');
  });
});
