import type { CallToolResult } from '@modelcontextprotocol/server';
import {
  ToolError,
  contractText,
  forbiddenHostText,
  httpErrorText,
  missingConfigKey,
  notConfiguredText,
  rateLimitText,
  unreachableText,
} from '../domain/errors.js';
import { DevDigestApiError } from '../ports.js';

const text = (value: string, isError: boolean): CallToolResult => ({
  content: [{ type: 'text', text: value }],
  ...(isError ? { isError: true } : {}),
});

/** One compact JSON text block. */
export function ok(value: unknown): CallToolResult {
  return text(JSON.stringify(value), false);
}

/** DevDigestApiError → the text the model sees (the domain does not know ports). */
export function apiErrorText(err: DevDigestApiError, apiUrl: string): string {
  if (err.kind === 'unreachable') return unreachableText(apiUrl);
  if (err.kind === 'contract') return contractText(err.route, err.message);
  const status = err.status ?? 0;
  const code = err.code ?? 'unknown';
  if (status === 403 && code === 'forbidden_host') return forbiddenHostText(safeHost(apiUrl));
  if (status === 429) return rateLimitText(err.message);
  if (status === 500 && code === 'config_error') {
    return notConfiguredText(missingConfigKey(err.message) ?? 'API key');
  }
  return httpErrorText(status, code, err.message);
}

function safeHost(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

/** Any thrown value → an `isError` result. No stack traces. */
export function fail(err: unknown, apiUrl: string): CallToolResult {
  if (err instanceof ToolError) return text(err.message, true);
  if (err instanceof DevDigestApiError) return text(apiErrorText(err, apiUrl), true);
  return text(`Unexpected error: ${err instanceof Error ? err.message : String(err)}`, true);
}
