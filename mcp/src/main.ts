import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { HttpDevDigestApi } from './adapters/http-api.js';
import { DEFAULT_API_URL, POLL_INTERVAL_MS, RUN_WAIT_MS } from './domain/constants.js';
import { createServer } from './server.js';
import type { Sleep } from './services/deps.js';

// Composition root. stdout is the JSON-RPC wire: log with console.error only.

const apiUrl = process.env.DEVDIGEST_API_URL?.trim() || DEFAULT_API_URL;
if (!/^https?:\/\//.test(apiUrl) || !URL.canParse(apiUrl)) {
  console.error(`devdigest-mcp: DEVDIGEST_API_URL must be an http(s) URL, got "${apiUrl}"`);
  process.exit(1);
}

/** Resolves after `ms`, or early (without throwing) when `signal` aborts. */
const sleep: Sleep = (ms, signal) =>
  new Promise<void>((resolve) => {
    if (signal?.aborted) return resolve();
    const done = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal?.addEventListener('abort', done, { once: true });
  });

const services = {
  api: new HttpDevDigestApi({ baseUrl: apiUrl }),
  sleep,
  now: () => Date.now(),
  waitMs: RUN_WAIT_MS,
  pollMs: POLL_INTERVAL_MS,
};

serveStdio(() => createServer({ services, apiUrl }), {
  onerror: (err) => console.error('devdigest-mcp:', err.message),
});
