# `devdigest-mcp` — the DevDigest MCP server

A local **stdio MCP server** named `devdigest` (`mcp/src/server.ts:17`). It lets
Claude Code review a pull request, read the findings of past review runs and read
a repo's accepted coding conventions, without leaving the session.

It is a **thin HTTP client** of the DevDigest API on `:3001`: no database access,
no import from `server/`, `client/` or `reviewer-core/`. The Zod 4 schemas it
needs are its own and keep only the fields it uses (`mcp/src/domain/api-types.ts`;
an agent's `system_prompt` is never parsed, see the comment at line 6). The
server's job is to keep the startup cost in tokens small and every answer short.

Paths below are relative to `mcp/` unless they start with a repo-root name
(`.mcp.json`, `scripts/`, `.claude/`, `.github/`).

## Tools

`createServer` registers five tools in this order (`src/server.ts:19-25`).
Descriptions are the exact strings in `src/descriptions.ts`. Every argument is a
primitive. Every result is one compact JSON text block (`src/tools/result.ts:20-22`);
a failure is the same shape with `isError: true` and a plain-English text
(`src/tools/result.ts:47-51`).

### `list_agents`

> List the AI reviewer agents configured in DevDigest: id, name, one-line focus, model, enabled. Call this first to get a valid agent id or name for run_agent_on_pr.

- Arguments: none (`src/tools/list-agents.ts:11`).
- Returns `{agents:[{id, name, description, model, enabled, skill_count}]}`.
  `description` is the first line, cut to 120 characters
  (`src/domain/format.ts:33-45`, `src/domain/constants.ts:18`).

### `run_agent_on_pr`

> Review a pull request with one DevDigest agent and return the result: verdict, score and findings (severity, file:line, title). Paid LLM call; each call starts a new run. Waits up to ~100 s; if still running, returns status "running" + run_id, then call get_findings with that run_id.

| Argument | Type | Meaning |
|---|---|---|
| `repo` | string | `owner/name`, matched to the repo's `full_name` ignoring case (`src/domain/resolve.ts:16-19`) |
| `pr` | integer > 0 | PR number; the PR must already be imported in DevDigest (`src/domain/resolve.ts:33-45`) |
| `agent` | string | agent id (exact), else name (ignoring case and edge spaces); several name matches is an error that lists `id (name)` (`src/domain/resolve.ts:48-58`) |

(`src/tools/run-agent-on-pr.ts:11-15`.) A disabled agent is an error
(`src/domain/resolve.ts:60-62`). Returns one of
(`src/domain/results.ts:42-53`):

- `{status:"done", run_id, agent, verdict, score, findings[], more?, reused?}`
- `{status:"running", run_id, agent, next, reused?}`

A finding is `{id, severity, category, file, line, title}`
(`src/domain/format.ts:48-56`). Findings are sorted by severity (`CRITICAL`,
`WARNING`, `SUGGESTION`), then file, then line; the first 20 are returned and
`more` says how many were dropped (`src/domain/format.ts:70-83`,
`src/domain/constants.ts:12`). This tool is not read-only
(`readOnlyHint: false`, `openWorldHint: true`; `src/tools/run-agent-on-pr.ts:16`).

### `get_findings`

> Get the verdict and findings of DevDigest review runs on a pull request. Without run_id: the latest review of each agent; with run_id: that run. Findings are short (severity, file:line, title); detail=true adds rationale and suggestion.

| Argument | Type | Meaning |
|---|---|---|
| `repo` | string | as above |
| `pr` | integer > 0 | as above |
| `run_id` | string, optional | one run; omit for the latest review per agent |
| `min_severity` | `CRITICAL` \| `WARNING` \| `SUGGESTION`, optional | default `SUGGESTION` (all) (`src/tools/get-findings.ts:16,27`) |
| `detail` | boolean, optional | default `false`; `true` adds `rationale` and `suggestion`, each cut to 600 characters (`src/domain/format.ts:57-60`, `src/domain/constants.ts:14`) |

(`src/tools/get-findings.ts:12-18`.) Returns (`src/domain/results.ts:55-66`,
`src/services/get-findings.ts:28-71`):

- Without `run_id`: `{pr, reviews:[{run_id, agent, verdict, score, created_at, findings[], more?}], running:[{run_id, agent}], next?}`.
  `reviews` holds the newest review of each agent (`src/domain/format.ts:88-99`).
  `next` appears only when there is no review yet. A PR with no review is not an error.
- With `run_id` and the run is `done`: `{status:"done", run_id, agent, verdict, score, findings[], more?}`.
- With `run_id` and the run is still going: `{status:"running", run_id, agent, next}`.
- A `failed`, `cancelled` or unknown run is an error (`src/services/get-findings.ts:36-46`).

### `get_conventions`

> Get a repo's accepted coding conventions (the <repo>-conventions skill from DevDigest's conventions scan): category, rule and evidence file:line. Use before writing or reviewing code in that repo.

- Argument: `repo` (`src/tools/get-conventions.ts:11`).
- Returns `{repo, skill, conventions:[{category, rule, file, line}], note?}`
  (`src/domain/results.ts:68-80`). Only candidates with status `accepted` are
  returned (`src/domain/format.ts:120`). `skill` is the name of the generated
  skill, `<slug>-conventions`, computed locally by `skillNameFor`
  (`src/domain/format.ts:101-113`). That function is a copy of the one in
  `server/src/modules/conventions/domain.ts`: change both together.
- `note` says a newer scan is running, or the latest scan failed and the list
  comes from an earlier one (`src/domain/format.ts:142-143`).
- With no accepted rule the result is an error that names the state: no scan
  yet, scan running, scan failed, or candidates exist but none is accepted
  (`src/domain/format.ts:125-130`).

### `get_blast_radius` (stub)

> STUB, not implemented yet: will map a PR's impact (changed symbols, callers, endpoints). Always returns an error for now; use get_findings or get_conventions instead.

- Arguments: `repo`, `pr` (`src/tools/get-blast-radius.ts:12-15`).
- Always returns `isError` with `get_blast_radius is not implemented yet (L04 homework). Use get_findings or get_conventions instead.`
  (`src/tools/get-blast-radius.ts:17`, `src/domain/errors.ts:90-91`). It has no
  service: the comment at `src/tools/get-blast-radius.ts:7` names the API call to
  put there once the server exposes it.

## How `run_agent_on_pr` waits

```mermaid
sequenceDiagram
    participant CC as Claude Code
    participant Tool as tools/run-agent-on-pr.ts
    participant Svc as services/run-agent-on-pr.ts
    participant Wait as services/wait-for-run.ts
    participant Http as HttpDevDigestApi
    participant API as DevDigest API :3001
    CC->>Tool: tools/call run_agent_on_pr(repo, pr, agent)
    Tool->>Svc: runAgentOnPr(args, signal, onProgress)
    Svc->>Http: listRepos, listPulls, listAgents
    Http->>API: GET /repos, GET /repos/:id/pulls, GET /agents
    API-->>Http: repos, pulls, agents
    Note over Svc: resolveRepo, resolvePull, resolveAgent, assertEnabled (domain)
    Svc->>Http: startReview(prId, agentId)
    Http->>API: POST /pulls/:id/review
    alt 409 run_in_progress
        API-->>Http: 409
        Svc->>Http: listRuns(prId), find a running run of this agent
        Note over Svc: reused = true, no second run
    else 200
        API-->>Http: runs
    end
    Svc->>Wait: waitForRun(prId, runId, signal, onProgress)
    loop every 3 s until the run ends, 100 s pass or abort
        Wait->>Http: listRuns(prId)
        Http->>API: GET /pulls/:id/runs
        API-->>Http: runs
        Wait-->>CC: notifications/progress (only with a progressToken)
    end
    alt done
        Svc->>Http: listReviews(prId)
        Http->>API: GET /pulls/:id/reviews
        API-->>Http: reviews
        Tool-->>CC: status done, verdict, score, findings
    else failed or cancelled
        Tool-->>CC: isError, the run error and what to do
    else 100 s pass or abort
        Tool-->>CC: status running, run_id, next
    end
```

Names come from `src/tools/run-agent-on-pr.ts:7-37`,
`src/services/run-agent-on-pr.ts:22-88`, `src/services/wait-for-run.ts:21-45` and
`src/adapters/http-api.ts:36-78`.

- **Limits.** `RUN_WAIT_MS = 100_000` and `POLL_INTERVAL_MS = 3_000`
  (`src/domain/constants.ts:5,7`; `src/main.ts:32-33`). The wait stops with
  `timeout` when the next poll would pass the limit
  (`src/services/wait-for-run.ts:38-40`). Each fetch also times out after 10 s
  (`src/domain/constants.ts:9`, `src/adapters/http-api.ts:95`).
- **Polling.** The wait reads `GET /pulls/:id/runs` (`src/adapters/http-api.ts:68-70`).
  A run is finished when its status is `done`, `failed` or `cancelled`; any other
  status, `null`, or a run missing from the list counts as `running`
  (`src/domain/format.ts:24-28`, `src/services/wait-for-run.ts:33-36`).
- **Still running.** At the limit the tool answers `status:"running"` with the
  `run_id` and a `next` text that tells the model to call `get_findings` with that
  `run_id` in about 30 s (`src/services/run-agent-on-pr.ts:84-86`,
  `src/domain/errors.ts:93-94`).
- **409 `run_in_progress`.** The same agent is already running on that PR. The
  service starts nothing: it finds that agent's running run in `listRuns`, waits
  on it and sets `reused: true` (`src/services/run-agent-on-pr.ts:42-51`). If it
  finds none, the result is an error (`src/domain/errors.ts:51-52`).
- **Abort does not cancel the run.** When the client aborts the call,
  `ctx.mcpReq.signal` stops the sleep and the loop and the tool answers
  `status:"running"` (`src/tools/run-agent-on-pr.ts:33`,
  `src/services/wait-for-run.ts:29,43`, `src/main.ts:15-26`). The run goes on in
  DevDigest: the `DevDigestApi` port has no cancel method
  (`src/ports.ts:35-47`).
- **Abort before the start sends nothing.** A call cancelled before `startReview`
  ends with `The call was cancelled before the review started; no run was created.`
  and no run is created (`src/services/run-agent-on-pr.ts:32-33`, `src/domain/errors.ts:96-97`).
- **Progress.** The tool sends `notifications/progress` only when the request
  carries a `progressToken` (`src/tools/run-agent-on-pr.ts:20-31`).

## Errors that lead on

Every error text tells the model what to do next. The builders are in
`src/domain/errors.ts`; `fail` turns any thrown value into an `isError` result
without a stack trace (`src/tools/result.ts:47-51`).

| Situation | What the model reads (shortened) | Source |
|---|---|---|
| API not running | `DevDigest API is not reachable at <url>. Start it with ./scripts/dev.sh (or set DEVDIGEST_API_URL), then retry.` | `src/domain/errors.ts:24-25`, `src/tools/result.ts:26` |
| Host not loopback (403 `forbidden_host`) | `… rejected host <host>. Use http://localhost:3001 in DEVDIGEST_API_URL.` | `src/domain/errors.ts:27-28`, `src/tools/result.ts:30` |
| `repo` not `owner/name` | `repo must be "owner/name", got "<x>".` | `src/domain/errors.ts:30` |
| Repo not added | lists up to 10 known repos | `src/domain/errors.ts:32-37` |
| PR not imported | lists the 5 latest imported PR numbers | `src/domain/errors.ts:39-40` |
| Agent unknown, ambiguous or disabled | points to `list_agents` or to the id | `src/domain/errors.ts:42-49` |
| 429 | `Reviews: 10/min. Retry in ~60 s.` | `src/domain/errors.ts:54-55`, `src/tools/result.ts:31` |
| API key missing (`<KEY> is not configured`) | `DevDigest has no <KEY> configured. Add it in DevDigest Settings, then retry.` | `src/domain/errors.ts:19-22,57-58`, `src/services/run-agent-on-pr.ts:77-81` |
| Run `failed` or `cancelled` | the run error (max 300 characters) and a retry hint | `src/domain/errors.ts:60-64` |
| Run `done`, review not stored yet | `Call get_findings with run_id in ~10 s.` | `src/domain/errors.ts:66-67` |
| `run_id` not on this PR | `Call get_findings without run_id.` | `src/domain/errors.ts:69-70` |
| Conventions: no scan, scan running, scan failed, none accepted | what to do in the DevDigest UI | `src/domain/errors.ts:72-82` |
| API answer does not match the schema | `… (mcp/ and API out of sync): <first issue path>.` | `src/domain/errors.ts:84-85`, `src/adapters/http-api.ts:118-125` |
| Any other API error | `DevDigest API error <status> <code>: <message>.` | `src/domain/errors.ts:87-88` |

## Connect to Claude Code

The root `.mcp.json` declares the server, and each developer approves it once. The first
`claude` session in the repo asks, and Claude Code remembers the answer for this project.
No settings file approves it automatically. `./scripts/dev.sh` doesn't start the server or
touch `mcp/`. Step-by-step setup from a clean machine, with checks and troubleshooting:
[`docs/setup.md`](docs/setup.md).

1. **Install the server's dependencies once:** `cd mcp && npm ci`. Without them the
   server shows as failed in `/mcp`.
2. **`.mcp.json`** declares a `stdio` server that runs
   `mcp/node_modules/.bin/tsx mcp/src/main.ts` and passes `DEVDIGEST_API_URL`
   (`.mcp.json:3-10`). It sets no `alwaysLoad`.
3. **Start the API** (`./scripts/dev.sh`, or `--no-client`) and, for a real review,
   set `OPENROUTER_API_KEY`: the seeded agents run on OpenRouter.
4. **Run `claude` and approve `devdigest`.** `claude mcp reset-project-choices` asks again.
5. **Permissions.** `.claude/settings.json` allows `list_agents`, `get_findings`,
   `get_conventions` and `get_blast_radius` without a prompt (`.claude/settings.json:2-9`).
   `run_agent_on_pr` is not in the list because it is a paid LLM call: Claude Code
   asks every time.

### Environment

| Variable | Default | Effect |
|---|---|---|
| `DEVDIGEST_API_URL` | `http://localhost:3001` | Base URL of the DevDigest API. It must be an `http(s)` URL, otherwise the process logs the reason to stderr and exits with 1 (`src/main.ts:9-13`, `src/domain/constants.ts:2`). `.mcp.json` forwards your shell's value, or the default (`.mcp.json:8`). |

Use `localhost` in the URL: the API answers 403 `forbidden_host` to other hosts
(see the error table).

## Token budget

At session start Claude Code loads the server's `instructions` and only the names of
the five tools. With tool search (the default) it loads a tool's `tools/list` entry
(description, flat input schema) only when the model looks the tool up. The texts live in
one file (`src/descriptions.ts:1-26`); `instructions` is passed to the server at
`src/server.ts:17`. `.mcp.json` sets no `alwaysLoad`, so nothing else is pushed
into the context. Answers are compact JSON with no indentation, findings are
capped (see above), and `detail` is opt-in.

`test/budget.test.ts` keeps this in bounds by listing the tools through an
in-memory MCP client:

- `instructions` are at most 400 characters (`test/budget.test.ts:21-25`);
- every tool description is at most 300 characters (`test/budget.test.ts:27-33`);
- the stub's description starts with `STUB, not implemented` (`test/budget.test.ts:35-38`);
- every input schema is an object with no `anyOf`/`oneOf`/`allOf`, property names
  match `^[A-Za-z0-9_.-]{1,64}$`, property types are `string`, `integer` or
  `boolean`, and each `description` is 1 to 80 characters
  (`test/budget.test.ts:40-59`).

Change a text in `src/descriptions.ts` and this test shows whether it still fits.

## Layers

```
domain  ←  ports  ←  services  ←  tools / server  ←  adapters, main
```

| Layer | Path | Holds | May import |
|---|---|---|---|
| domain | `src/domain/` | API schemas, resolve, format, result types, `ToolError`, error texts, constants | `zod`, domain |
| ports | `src/ports.ts` | `DevDigestApi` (7 read/start methods, no cancel) and `DevDigestApiError` | domain |
| services | `src/services/` | one scenario each: load, decide, return a result; `waitForRun`; the clock and `sleep` come in as deps (`src/services/deps.ts:7-16`) | domain, ports, services (no packages) |
| edge | `src/tools/`, `src/server.ts` | MCP: Zod input, one service call, `ok` or `fail`; only `tools/run-agent-on-pr.ts` touches the request context | everything but `adapters/` and `main.ts` |
| adapters | `src/adapters/http-api.ts` | `fetch` client of the API | domain, ports, `zod`, `node:*` |
| wiring | `src/main.ts` | reads env, builds `HttpDevDigestApi`, starts `serveStdio` | anything |

Rules and where they are enforced: `test/architecture.test.ts:49-59` (the table
above), `:106` (only `main.ts` imports `adapters/`), `:121` (a synthetic-violation
case, so the check can fail). A path under `src/` in no known layer fails the
test (`test/architecture.test.ts:18-27`). `pnpm arch` does not see this package, which is why
the test exists. `src/main.ts` is the only composition root
(`src/main.ts:28-38`). stdout is the JSON-RPC wire: the adapter and `main.ts`
log with `console.error` only (`src/main.ts:7`, `src/adapters/http-api.ts:35`).

## Commands

Run in `mcp/`. The package uses `npm` (`package-lock.json`).

| Command | What it does | Source |
|---|---|---|
| `npm test` | vitest, hermetic: the API is faked in memory, no network and no LLM | `package.json:12`, `test/helpers/fake-api.ts` |
| `npm run typecheck` | `tsc -p tsconfig.json` over `src` and `test` | `package.json:13` |
| `npm run lint` | type-aware ESLint, warn-only | `package.json:14`, `eslint.config.mjs:19-23` |
| `npm start` | `tsx src/main.ts`: waits for an MCP client on stdin | `package.json:11` |

What the tests cover: `domain.test.ts` (resolve, format, `skillNameFor`),
`http-api.test.ts` (routes, error mapping, schema drift), `wait-for-run.test.ts`,
`services.test.ts` (every business branch, no MCP client), `tools.test.ts` (the
edge through an in-memory client), `budget.test.ts`, `architecture.test.ts`. CI
runs install, typecheck, lint, test on changes under `mcp/**`
(`.github/workflows/mcp.yml:9-15,41-48`); see [`../TESTING.md`](../TESTING.md).

## Check it by hand

1. **MCP Inspector** — see the raw `tools/list` and call a tool: `npm run inspect`
   (web UI) or `npm run inspect:cli -- --method tools/list` (API up). Step-by-step
   checklist with expected answers: [`docs/setup.md`](docs/setup.md#manual-test-in-the-inspector-ui-no-claude-code). Call `list_agents` (an answer) and
   `get_blast_radius` (an `isError` answer).
2. **`/mcp` in Claude Code** (after approving `devdigest`) — it should be `connected`.
   `failed` usually means `mcp/` deps are missing: `cd mcp && npm ci`.
3. **`/context`** — the five tools and the server `instructions` should be listed.
   This is where you measure the real token cost.
4. **A live review** — `run_agent_on_pr("<owner/name>", <pr>, "<agent>")` calls
   OpenRouter and costs money; run it on a demo PR with the API and a key up. The
   run then shows on the PR page in the studio, and `get_findings` with its
   `run_id` returns the same result.
