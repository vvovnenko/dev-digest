/** Default DevDigest API base URL (override with DEVDIGEST_API_URL). */
export const DEFAULT_API_URL = 'http://localhost:3001';

/** How long run_agent_on_pr waits for a run before answering status "running" (D3). */
export const RUN_WAIT_MS = 100_000;
/** Poll interval for GET /pulls/:id/runs (rate-limit exempt). */
export const POLL_INTERVAL_MS = 3_000;
/** Per-request fetch timeout. */
export const REQUEST_TIMEOUT_MS = 10_000;

/** Max findings returned per review; the rest is summarised in `more` (D9). */
export const MAX_FINDINGS = 20;
/** Max chars of rationale/suggestion when detail=true. */
export const MAX_TEXT_CHARS = 600;
/** Max chars of an API/run error message echoed to the model. */
export const MAX_ERROR_CHARS = 300;
/** Max chars of an agent description in list_agents. */
export const MAX_DESCRIPTION_CHARS = 120;

/** Max repos / PR numbers listed in "not found" hints. */
export const MAX_KNOWN_REPOS = 10;
export const MAX_KNOWN_PRS = 5;

/** Suffix of the generated conventions skill name; max total length 64. */
export const CONVENTIONS_SUFFIX = '-conventions';
export const SKILL_NAME_MAX = 64;
export const SKILL_NAME_FALLBACK = 'repo';
