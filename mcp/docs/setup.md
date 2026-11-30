# Run the devdigest MCP server from scratch

How to bring up the local MCP server `devdigest` on a clean machine and use it from
Claude Code.
- **Declared in the repo.** The root `.mcp.json` declares the server.
- **Approved per developer.** The first `claude` session in this repo asks you to approve it,
  and Claude Code remembers your answer for this project. No settings file approves it for
  you (`.claude/settings.json` holds only tool permissions).
- **Not part of the app scripts.** `./scripts/dev.sh` (Postgres + API + web) never starts the
  server and doesn't touch `mcp/`.

The server is a thin client of the DevDigest API. It has no database of its own, so
the API must be running for the tools to return data (see [`../README.md`](../README.md)).

## 0. Prerequisites

| Tool | Version | Why |
|---|---|---|
| Node | ≥ 22 | runs the API and the server |
| npm | ships with Node | `mcp/` is an npm package |
| pnpm | ≥ 10 | `server/` and `client/` |
| Docker | running | Postgres for the API |
| Claude Code CLI | `claude` on `PATH` | the MCP client |
| `OPENROUTER_API_KEY` | only for `run_agent_on_pr` | the seeded agents review on OpenRouter; every other tool is free |

## 1. Get the code and the server's dependencies

```sh
git clone https://github.com/vvovnenko/dev-digest.git
cd dev-digest
git checkout module/L04   # or the branch that has mcp/
cd mcp && npm ci && cd ..
```

`npm ci` is needed once per clone, and again after `mcp/package-lock.json` changes.
`.mcp.json` runs `mcp/node_modules/.bin/tsx`: without it the server shows as failed in `/mcp`.

## 2. Start the DevDigest API

```sh
./scripts/dev.sh              # Postgres + API :3001 + web :3000 (Ctrl-C stops API and web)
./scripts/dev.sh --no-client  # Postgres + API only
```

On the first run `dev.sh` does the following (`scripts/dev.sh:2-12`):
- starts Postgres in Docker;
- installs `server/`, `client/` and `reviewer-core/` dependencies;
- applies migrations;
- seeds demo data: repo `acme/payments-api` with PRs #482–#484 and the built-in reviewer agents.

Check that the API is up:

```sh
curl http://localhost:3001/health
# {"status":"ok"}
```

Leave this terminal running. The web UI is needed to add repos, import PRs and accept conventions.

## 3. Optional: an OpenRouter key for paid reviews

`run_agent_on_pr` starts a real review, and the seeded agents call OpenRouter. Pick one way:
- **Settings page** in the web UI. The key is saved to `~/.devdigest/secrets.json` after its
  connection test passes.
- **`OPENROUTER_API_KEY`** in `server/.env` or in the API's environment.

Without a key, `run_agent_on_pr` answers `DevDigest has no OPENROUTER_API_KEY configured. Add
it in DevDigest Settings, then retry.` The read-only tools keep working.

## 4. Start Claude Code and approve the server

In a second terminal, from the repo root:

```sh
claude
```

The first session in this repo shows a dialog for the project's MCP server `devdigest`
(from `.mcp.json`). Approve it. Claude Code stores the choice for this project, so later
sessions connect without asking. Until you approve it, `claude mcp list` shows
`devdigest: ⏸ Pending approval` and the server isn't started.

- **Changed your mind?** `claude mcp reset-project-choices` forgets the answer, and the next
  `claude` asks again. To switch the server off for this project, use `/mcp`.
- **Another API URL:** start Claude Code with `DEVDIGEST_API_URL=http://localhost:4001 claude`.
  `.mcp.json` passes your shell's value, or `http://localhost:3001`. Keep `localhost`: the API
  answers 403 `forbidden_host` to any other host name.

## 5. Check it inside Claude Code

1. `/mcp` — `devdigest` shows as **connected**.
2. `/context` — the five `devdigest` tools are listed as deferred (loaded on demand). At
   session start only their names and the server's instructions (366 characters) take context.
3. Ask: *"Which DevDigest reviewer agents are configured?"* Claude finds and calls
   `list_agents`. The four read-only tools are allowed without a prompt by `.claude/settings.json`.

From a shell: `claude mcp get devdigest` shows the server's status.

## 6. Use it

| Ask Claude | Tool | Cost |
|---|---|---|
| "Which reviewer agents are configured?" | `list_agents` | free |
| "Show the findings for PR 484 in acme/payments-api" | `get_findings` | free |
| "… only critical ones, with details" | `get_findings` (`min_severity`, `detail`) | free |
| "What are the coding conventions of acme/payments-api?" | `get_conventions` | free; needs an accepted conventions scan in the UI |
| "Run the General Reviewer on PR 484 in acme/payments-api" | `run_agent_on_pr` | **paid** LLM call; Claude Code asks you to approve it every time |
| "What is the blast radius of PR 484?" | `get_blast_radius` | free; reads the repo index, so the repo must be cloned and indexed (else `degraded` with a `note`) |

`run_agent_on_pr` waits up to ~100 s. Longer reviews come back as `status: "running"`
with a `run_id`; then ask for `get_findings` with that `run_id`. Every run also shows
up in the web UI on the PR's page. Details: [`../README.md`](../README.md).

## 7. Stop it

Exit Claude Code (`/exit` or Ctrl-D): the server process ends with the session. The API
keeps running until you stop `./scripts/dev.sh` (Ctrl-C). Postgres stays up; stop it with
`docker compose down` (never `down -v`, which deletes all data).

## Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| No approval dialog, `devdigest` missing in `/mcp` | you rejected it earlier | `claude mcp reset-project-choices`, then start `claude` again |
| `/mcp` shows `devdigest` as failed | `mcp/` deps missing or broken | `cd mcp && npm ci`, then `/mcp` → Reconnect |
| Tools answer `DevDigest API is not reachable at …` | API not running | `./scripts/dev.sh` (or `--no-client`); no Claude restart needed |
| `DevDigest API rejected host …` | `DEVDIGEST_API_URL` uses a non-loopback host | use `http://localhost:3001` |
| `Repo "…" is not in DevDigest. Known: …` | repo not added | add it in the web UI, or use one from the list |
| `PR <n> is not imported for …` | PR not imported | import or refresh PRs in the web UI |
| `No convention scan for … yet` / `none accepted` | conventions not extracted | repo → Conventions in the UI: scan, accept rules |
| `DevDigest has no OPENROUTER_API_KEY configured` | no key | step 3 |

## Manual test in the Inspector UI (no Claude Code)

MCP Inspector is the official MCP client for debugging. It starts our stdio server
itself and gives every tool a form and a view of the raw answer.

```sh
cd mcp
npm run inspect        # = npx @modelcontextprotocol/inspector@2.16.0 tsx src/main.ts
```

The browser opens; if it doesn't, open the URL the command prints, including its token.
Then: **Connect** → **Tools** → **List Tools**. You should see five tools: `list_agents`,
`run_agent_on_pr`, `get_findings`, `get_conventions` and `get_blast_radius`. In Claude Code
the same tools are called `mcp__devdigest__<name>`. Pick a tool, fill in its arguments and press
**Run Tool**.

The API must be up (step 2). The expected answers below are for the seeded data plus the repos
already in this DevDigest. Use your own repos and PRs where they differ.

| Tool and arguments | Expected | Checks |
|---|---|---|
| `list_agents` (none) | `{"agents":[{id, name, description, model, enabled, skill_count}, …]}` | agents listed, no `system_prompt` |
| `get_findings` `repo=acme/payments-api`, `pr=484` | `{"pr":484,"reviews":[{run_id, agent, verdict, score, findings:[{id, severity, category, file, line, title}]}],"running":[]}` | concise verdict, no rationale |
| … + `min_severity=CRITICAL`, `detail=true` | only CRITICAL findings, each with `rationale` (≤ 600 chars) | filter + opt-in detail |
| `get_findings` `pr=999` | **isError**: `PR 999 is not imported for acme/payments-api. Latest imported: #484, #483, #482. …` | the error leads on |
| `get_conventions` `repo=burnjohn/quick-blog` | `{"repo":…,"skill":"quick-blog-conventions","conventions":[{category, rule, file, line}, …]}` | accepted rules only, no snippets |
| `get_conventions` `repo=nope/x` | **isError**: `Repo "nope/x" is not in DevDigest. Known: … Add it in the DevDigest UI.` | unknown repo |
| `get_conventions` `repo=acme/payments-api` | **isError**: `No convention scan for acme/payments-api yet. Scan it in DevDigest (repo → Conventions), accept rules, retry.` | no scan yet |
| `run_agent_on_pr` `repo=acme/payments-api`, `pr=484`, `agent=NoSuchAgent` | **isError**: `Agent "NoSuchAgent" not found. Call list_agents for valid ids.` | free: nothing is started |
| `run_agent_on_pr` … `agent=General Reviewer` | **paid.** The call blocks for up to ~100 s while progress notifications tick, then returns `{"status":"done",run_id,agent,verdict,score,findings}`. A slower review returns `{"status":"running",run_id,next}`: then call `get_findings` with that `run_id`. | result, not operation; the run also shows on the PR page in the web UI |
| `get_blast_radius` `repo=acme/payments-api`, `pr=484` | `{"changed_symbols":[{name, file, kind}, …],"downstream":[{symbol, callers:[{name, file, line}], endpoints_affected, crons_affected}, …],"summary":…,"repo":…,"ref":…,"degraded":false,"reason":null,"totals":{symbols, callers, endpoints, crons},"callers_capped":…,"endpoints_unattributed":[…]}`. A repo whose index is missing or partial answers `"degraded":true`, a `reason` and a `note` with the next step | the JSON of `GET /pulls/:id/blast`; `note` only when degraded; no LLM call |
| `get_blast_radius` `repo=acme/payments-api`, `pr=999` | **isError**: `PR 999 is not imported for acme/payments-api. Latest imported: …` | same error as `get_findings` |

For the same calls from the terminal, use `npm run inspect:cli -- …`: one call per command, and
JSON on stdout. Exit code 0 means success; 5 means the tool answered `isError: true`.

```sh
npm run inspect:cli -- --method tools/list
npm run inspect:cli -- --method tools/call --tool-name get_findings --tool-arg repo=acme/payments-api pr=484
```

Notes:
- Inspector 2.16 asks for Node ≥ 22.23.4. On older 22.x it prints an `EBADENGINE` warning but works.
- Its `--config .mcp.json` can't expand Claude Code's `${CLAUDE_PROJECT_DIR:-.}`, so the scripts
  pass the command directly.
- The web UI runs a local proxy that can start processes. Keep it on `localhost` and keep its
  auth token.

Automated checks, which need no API: `npm test && npm run typecheck && npm run lint`
(80 hermetic tests: a fake API and an in-memory MCP client).
