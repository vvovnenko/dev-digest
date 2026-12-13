/** Texts the model reads (server instructions, tool and argument descriptions). Token budget: test/budget.test.ts. */

export const INSTRUCTIONS =
  'DevDigest: local AI pull-request review — reviewer agents, review findings and verdicts, repo coding conventions. Use these tools to review a PR, read the findings of a past review run, or check a repo\'s conventions. Address a PR as repo "owner/name" + pr number. Start with list_agents for agent ids; run_agent_on_pr starts a paid review and waits for its findings.';

export const TOOL_DESCRIPTIONS = {
  list_agents:
    'List the AI reviewer agents configured in DevDigest: id, name, one-line focus, model, enabled. Call this first to get a valid agent id or name for run_agent_on_pr.',
  run_agent_on_pr:
    'Review a pull request with one DevDigest agent and return the result: verdict, score and findings (severity, file:line, title). Paid LLM call; each call starts a new run. Waits up to ~100 s; if still running, returns status "running" + run_id, then call get_findings with that run_id.',
  get_findings:
    'Get the verdict and findings of DevDigest review runs on a pull request. Without run_id: the latest review of each agent; with run_id: that run. Findings are short (severity, file:line, title); detail=true adds rationale and suggestion.',
  get_conventions:
    'Get a repo\'s accepted coding conventions (the <repo>-conventions skill from DevDigest\'s conventions scan): category, rule and evidence file:line. Use before writing or reviewing code in that repo.',
  get_blast_radius:
    "Map what a pull request can break, read from DevDigest's repo index (no LLM): changed symbols, their direct callers as file:line, and the HTTP endpoints and crons that depend on them. Same data as the PR's Overview tab. If degraded is true the index is partial; follow note.",
} as const;

export const ARG_DESCRIPTIONS = {
  repo: 'GitHub repo as "owner/name", e.g. "acme/shop-api"',
  pr: 'Pull request number on GitHub, e.g. 485',
  agent: 'Agent id or exact name from list_agents',
  run_id: 'Run id from run_agent_on_pr; omit for the latest review per agent',
  min_severity: 'Lowest severity to include; default SUGGESTION (all)',
  detail: 'true adds rationale and suggestion to each finding (longer output)',
} as const;
