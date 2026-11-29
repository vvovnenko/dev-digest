# mcp — insights

Things that are true about `mcp/` (the local `devdigest` MCP server) but not
visible in the code. Append-only: when an entry goes stale, add a dated note
under it instead of deleting it. Cross-package findings go in the
[root file](../INSIGHTS.md). Agents write here only through the
`engineering-insights` skill, whose script inserts lines and never changes
existing ones.

Entry format: `- **YYYY-MM-DD** — claim. Evidence: \`path:line\``

## What works

- **2026-11-25** — Measured over stdio against the seeded API: `instructions` 366 chars; all 5 tool definitions (name + description + inputSchema) ≈ 3,100 chars ≈ 0.9K tokens, loaded only on demand; `list_agents` answers in ~1.2K chars and `get_findings` for a reviewed PR in ~1.7K (2.3K with `detail:true`), far under Claude Code's 25K-token cap. Evidence: `mcp/src/descriptions.ts:3`

## What doesn't work

## Codebase patterns

## Tool & library notes

- **2026-11-25** — MCP SDK 2.4.0: a tool handler finds the client's progress token at `ctx.mcpReq._meta?.progressToken` and reports with `ctx.mcpReq.notify({ method: 'notifications/progress', params: { progressToken, progress, total } })`; on the client side `client.callTool(params, { onprogress })` sets the token itself, so a test without `onprogress` sees no progress. Evidence: `mcp/src/tools/run-agent-on-pr.ts:20`
- **2026-11-25** — `serveStdio` in SDK 2.4.0 declares `capabilities.tools.listChanged: true` and puts `"$schema": "https://json-schema.org/draft/2020-12/schema"` into every `inputSchema` (~55 chars per tool); `z.number().int()` also emits `"maximum": 9007199254740991`. Seen in a raw `tools/list` over stdio; it costs tokens only when a tool is loaded, not at session start → trim only if `/context` shows it matters. Evidence: `mcp/src/tools/define.ts:37`
- **2026-11-29** — MCP Inspector 2.16 CLI: `--config .mcp.json --server devdigest` fails with `spawn ${CLAUDE_PROJECT_DIR:-.}/mcp/node_modules/.bin/tsx ENOENT`, because Inspector doesn't expand Claude Code's `${VAR:-default}` syntax. Pass the command directly instead (`--cli mcp/node_modules/.bin/tsx mcp/src/main.ts …`). A tool result with `isError: true` makes the CLI print a second `tool_is_error` line and exit 5, while success exits 0, so it works as a scripted smoke check. Evidence: `.mcp.json:5`

## Recurring errors & fixes

- **2026-11-25** — An abort test through `InMemoryTransport` passes vacuously with an instant fake `sleep`: the poll loop finishes before the client's cancel reaches the server → use a real short `sleep` that resolves early on the signal. Evidence: `mcp/test/tools.test.ts:194`
- **2026-11-29** — An expired OpenRouter key does not produce the `no OPENROUTER_API_KEY configured` answer. `run_agent_on_pr` instead returns `Run <id> failed: all files: OpenRouter call failed for Review: 401 API key expired.` with the generic "Retry run_agent_on_pr if transient" hint. A retry won't help: it only starts another failed run → save a new key in the web UI's Settings (it goes to `~/.devdigest/secrets.json`, overrides `server/.env` and updates the cache, so no API restart), then run again. Evidence: `mcp/src/domain/errors.ts:61`, `server/src/adapters/secrets/local.ts:56`

## Doc drift

## Session notes

- **2026-11-25** — devdigest-mcp implementation (S1–S8, C1, review fixes R-A1/R-A2): +4 (Tool & library notes ×2, Recurring errors & fixes, What works)
- **2026-11-29** — Inspector-based verification of the server (CLI runs against the live API): +1 (Tool & library notes)
- **2026-11-29** — Security Reviewer run on burnjohn/quick-blog#12 via MCP (failed on an expired OpenRouter key): +1 (Recurring errors & fixes)

## Open questions
