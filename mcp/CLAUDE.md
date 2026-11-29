# mcp (`devdigest-mcp`) — agent notes

Local stdio MCP server `devdigest`: five tools for Claude Code over the DevDigest HTTP API
(`list_agents`, `run_agent_on_pr`, `get_findings`, `get_conventions`, `get_blast_radius` stub).
**npm, not pnpm** — own `package-lock.json`. Plan and decisions: `docs/plans/2026-11-25-devdigest-mcp.md`.

Stack: TypeScript (ESM, no build step, run by `tsx`) · `@modelcontextprotocol/server` 2 (protocol
2026-07-28, also serves 2025-era clients) · **Zod 4** · Vitest 2 · ESLint 9 + typescript-eslint.

## Commands

```sh
npm test           # vitest, hermetic — fake DevDigestApi port + InMemoryTransport, no API, no LLM
npm run typecheck  # tsc, no emit
npm run lint       # eslint + type-aware typescript-eslint (warn-only)
npm start          # the stdio server itself; Claude Code starts it from ../.mcp.json
npm run inspect    # MCP Inspector web UI on this server (API up); inspect:cli -- --method … for one call
```

## Conventions

- A thin HTTP client of the API on `DEVDIGEST_API_URL` (default `http://localhost:3001`). No DB, no
  `server/` Container: the API's boot reaper and in-memory RunBus assume one process (`server/src/app.ts:106-121`).
- Layers (onion by analogy; `pnpm arch` does not see this package, `test/architecture.test.ts` does):
  `src/domain/` (pure, imports only `zod`) ← `src/ports.ts` (`DevDigestApi`, `DevDigestApiError`) ←
  `src/services/` (use cases; no MCP SDK, no `node:*`, no adapters) ← `src/tools/`, `src/server.ts`
  (MCP edge: input schema → one service call → `ok`/`fail`) and `src/adapters/http-api.ts` (fetch).
  Only `src/main.ts` builds the adapter.
- Only `src/tools/run-agent-on-pr.ts` touches the MCP `ctx` (abort signal, progress token).
- API responses are parsed with narrow Zod 4 schemas in `src/domain/api-types.ts`. Never import
  `@devdigest/shared` (Zod 3), not even `import type`.
- `run_agent_on_pr` is the only tool that writes, and it costs an LLM call. Abort or the wait cap
  (`RUN_WAIT_MS`) stops waiting but never cancels the run — the port has no cancel method on purpose.
  A call aborted before `startReview` sends no POST at all (`src/services/run-agent-on-pr.ts:33`).
- Every failure the model can act on is a tool result with `isError: true` and a next step
  ("call list_agents", "start ./scripts/dev.sh"), never a JSON-RPC error. Texts live in `src/domain/errors.ts`.
- Results are one text block of compact JSON (no indentation, no `outputSchema`).

## Token budget

- At session start Claude Code loads only tool names and `INSTRUCTIONS` (tool search defers the rest).
- `src/descriptions.ts` holds the texts the model reads, verbatim from the plan's amendment A5.
  Change one only through a new plan amendment.
- `test/budget.test.ts` fails when instructions pass 400 chars, a tool description 300, an argument
  description 80, or a schema gets a root combinator or a non-primitive property.
- Don't add `alwaysLoad`, resources, prompts or `outputSchema` without measuring `/context` first.

## Naming

- Files kebab-case: `src/services/run-agent-on-pr.ts`, `src/tools/get-findings.ts`;
  tests `test/<kebab>.test.ts`, shared fakes in `test/helpers/`.
- Tool names snake_case and fixed by the course slides; tool arguments are flat primitives
  (`repo` "owner/name", `pr`, `agent`, `run_id`, `min_severity`, `detail`).

## Gotchas

- stdout is the JSON-RPC wire: one `console.log` corrupts it. Log with `console.error`.
- `skillNameFor` in `src/domain/format.ts` copies `server/src/modules/conventions/domain.ts:441-452`;
  change both together (the domain test pins the same names).
- `../.mcp.json` declares the server; each developer approves it once on the first `claude` run (no
  auto-approval in `.claude/settings.json` on purpose). `scripts/dev.sh` doesn't touch `mcp/`: on a fresh
  clone run `cd mcp && npm ci`, or `/mcp` shows `devdigest` as failed. Setup: `docs/setup.md`.
- SDK 2 needs Zod ≥ 4.2; Zod 3 schemas don't type-check as `inputSchema`.
- `registerTool` doesn't infer args through a generic `S extends z.ZodObject`; `src/tools/define.ts`
  registers with `StandardSchemaWithJSON` and re-parses the args instead of casting.

## Read when

- Read [`INSIGHTS.md`](INSIGHTS.md) before starting; append what you learned at the end, only
  through the `engineering-insights` skill.
- Read [`README.md`](README.md) for the tools, the wait/abort behaviour and manual checks.
- Read [`../server/README.md`](../server/README.md) before relying on another API route; the API is
  the contract, and `src/domain/api-types.ts` must follow it.
- Read [`../docs/plans/2026-11-25-devdigest-mcp.md`](../docs/plans/2026-11-25-devdigest-mcp.md)
  before changing a tool's behaviour or text.
