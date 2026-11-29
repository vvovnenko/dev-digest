import type { DevDigestApi } from '../ports.js';

/** Waits `ms`; resolves early (without throwing) when `signal` aborts. */
export type Sleep = (ms: number, signal?: AbortSignal) => Promise<void>;

/** What every scenario needs: the API port and a clock. */
export interface ServiceDeps {
  api: DevDigestApi;
  sleep: Sleep;
  /** Milliseconds, monotonic enough for elapsed-time maths. */
  now: () => number;
  /** How long a run is awaited before answering "running". */
  waitMs: number;
  /** Poll interval while waiting. */
  pollMs: number;
}

/** Per-call options a transport can supply. */
export interface CallOptions {
  signal?: AbortSignal | undefined;
  /** Called after every poll with (elapsedMs, totalMs). */
  onProgress?: ((elapsedMs: number, totalMs: number) => void) | undefined;
}
