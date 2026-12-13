# Blast Radius

**Status:** agreed

Plan: [`docs/plans/2026-11-29-blast-radius.md`](../../docs/plans/2026-11-29-blast-radius.md) (decisions U1–U4,
D1–D10). The UI half is [`client/specs/07-blast-radius.md`](../../client/specs/07-blast-radius.md). Acceptance
criteria share one numbering across the plan and both specs (AC1–AC14).

## Problem

A reviewer sees the diff but not what else in the repository the change can break. repo-intel already computed that
map when it indexed the repo, through `repoIntel.getBlastRadius(repoId, changedFiles)`
(`src/modules/repo-intel/service.ts:220`). Nothing exposes it yet: there is no route, no `blast` module, and the MCP
tool `get_blast_radius` is a stub.

Goal (lesson L04, homework): one read-only route turns the facade's flat result into the `BlastRadius` contract,
grouped per changed symbol, with an honest degraded state. The PR's Overview tab and the MCP tool both read that
route, so the browser and Claude Code show the same map. The route analyses nothing again and calls no model.

## Scope

- **Server, new module** `src/modules/blast/` (onion layout):
  - `domain.ts` — `blastHealth`, `groupCallers`, `blastSummary`, `toBlastRadius`, `noPrFilesBlast`,
    `FACADE_CALLER_CAP = 20`, plus types that mirror the facade's shapes (no import from repo-intel).
  - `ports.ts` — `BlastPullSource`, `BlastIndex`, `BlastDeps`.
  - `service.ts` — `BlastService.forPull(workspaceId, prId)`.
  - `routes.ts` — `GET /pulls/:id/blast`.
- **Server, changed:**
  - `src/modules/index.ts` — the module is registered there.
  - `src/platform/container.ts` — a getter `blastPulls: BlastPullSource` (pulls repository + `reviewRepo.getPrFiles`,
    the same shape as `prDiffs`).
- **Contract:** `PrBlastRadius`, `BlastTotals` and `BlastDegradedReason` go into `src/vendor/shared/contracts/review-api.ts`,
  with an identical change in `client/src/vendor/shared/contracts/review-api.ts`.
- **MCP:** `get_blast_radius` calls the route (`mcp/src/{ports,adapters/http-api,services/get-blast-radius,tools/get-blast-radius}.ts`).
  Its description and `note` texts are fixed in the plan, step S8.
- **No** schema change, migration, job, LLM call or GitHub call.

## API / Data

### Route

| Method · path | Request | Response | Statuses |
|---|---|---|---|
| `GET /pulls/:id/blast` | params `IdParams` | `PrBlastRadius` | 200 · 404 `not_found` (unknown PR or another workspace's) · 422 (id not a uuid) |

### Contract

`PrBlastRadius = BlastRadius.extend({...})`. `BlastRadius` and `PrBrief.blast` in `contracts/brief.ts` stay unchanged.

| Field | Type | Meaning |
|---|---|---|
| `changed_symbols` | `ChangedSymbol[]` | every symbol declared in the PR's changed files (facade semantics) |
| `downstream` | `DownstreamImpact[]` | one group per changed symbol that has callers |
| `summary` | string | plain text built from the numbers, no model |
| `repo` | string | `"owner/name"`, for GitHub links |
| `ref` | string | commit the caller lines come from: the index's `lastIndexedSha`, or `base` when it is empty |
| `degraded` | boolean | the map may be incomplete |
| `reason` | `BlastDegradedReason \| null` | `flag_off · index_failed · index_partial · repo_too_large · no_data · no_pr_files`; `null` ⇔ `!degraded` |
| `totals` | `{ symbols, callers, endpoints, crons }` | the numbers of the summary row |
| `callers_capped` | boolean | the facade cut the caller list at 20 |
| `endpoints_unattributed` | string[] | endpoints that can't be tied to a symbol (fallback path, no `factsByFile`) |

### Flow

1. The service loads the PR through `pullInWorkspace`; a missing PR → `NotFoundError` (404).
2. If no files are stored for the PR in `pr_files`, the service returns `noPrFilesBlast` (`degraded`,
   `no_pr_files`) without calling the facade.
3. Otherwise it calls `repoIntel.getIndexState(repoId)` and **exactly one** `repoIntel.getBlastRadius(repoId, files)`
   in parallel.
4. `toBlastRadius` maps the result to the contract (rules below).

### Mapping rules

- **Groups.** `callers` are grouped by `viaSymbol`; each group is a `DownstreamImpact`, and
  `BlastCaller.name` is the facade's `symbol` (the enclosing function, or the file's basename).
- **Order.** Groups: more callers first, then by symbol name. Callers: `rank` descending, then `file`, then `line`.
  Duplicates `(file, line, name)` are dropped.
- **Endpoints and crons of a group:** the union of `factsByFile[file]` over the group's caller files, without
  repeats, in order of first appearance. Without `factsByFile` (fallback path) groups get `[]`, and the unique
  `impactedEndpoints` go to `endpoints_unattributed`.
- **Symbols without callers** form no group. They count in `totals.symbols`.
- **`totals`:**
  - `symbols` = `changed_symbols.length`;
  - `callers` = the sum over groups;
  - `endpoints` = unique endpoints across groups and `endpoints_unattributed`;
  - `crons` = unique crons across groups.
- **`callers_capped`** = `!degraded result && callers.length >= 20`.
- **`summary`** = `"{s} changed symbol(s) · {c}[+] caller(s) · {e} endpoint(s) · {k} cron(s)"`, singular at 1,
  e.g. `2 changed symbols · 14 callers · 3 endpoints · 1 cron`. When `degraded`, the suffix
  ` · index incomplete ({reason})` is added.

### Degraded state

The facade alone can't say why the map is incomplete: it reports a `partial` index as `degraded: false`
(`src/modules/repo-intel/service.ts:320,389`), and its fallback path always says `no_data`
(`src/modules/repo-intel/service.ts:228-234,296-302`). So `blastHealth` combines the facade's result with the
index state:

| Condition | `degraded` | `reason` |
|---|---|---|
| no stored files for the PR | true | `no_pr_files` (facade not called) |
| result not degraded, index `full` | false | `null` |
| result not degraded, index `partial` | true | `index_partial` |
| result degraded | true | `state.degradedReason`; if absent: `failed` → `index_failed`, `degraded` → `no_data`, `full`/`partial` → `flag_off` |
| result not degraded, index `degraded` or `failed` | true | same as the row above: `state.degradedReason`; if absent: `failed` → `index_failed`, `degraded` → `no_data`. Happens only when the index state changes between the two reads; keeps `reason` null exactly when not `degraded` |

### Known limitations (facade behaviour, not changed here)

- The 20-caller cap (`MAX_CALLERS_PER_SYMBOL`) applies to the **whole** caller list, not to each symbol
  (`src/modules/repo-intel/service.ts:386`); `callers_capped` makes that visible.
- Callers are direct only. `BFS_DEPTH` is not used by `getBlastRadius`.
- "Changed symbols" are all symbols declared in a changed file, not only the ones whose lines changed.
- Caller lines come from the index of the default branch (`ref`), so they can differ from the PR's head.

## Acceptance criteria

- **AC8** `GET /pulls/:id/blast`:
  - returns 200 with a body that parses as `PrBlastRadius`;
  - an unknown PR or another workspace's PR is 404 `not_found`, and a non-uuid id is 422;
  - one request makes exactly one `getBlastRadius` call when the PR has stored files, and none for `no_pr_files`;
  - no LLM or GitHub call.
- **AC9** Grouping, order, de-duplication, endpoint/cron attribution, `totals` and `summary` follow
  *Mapping rules*. `callers_capped` follows the cap rule. `ref` is the indexed sha, or `base` when that is empty.
- **AC10** `degraded` and `reason` follow the *Degraded state* table. The seeded `acme/payments-api` #482 (no
  clone) returns `degraded: true, reason: "no_data"`.
- **AC11** (P1.6) MCP `get_blast_radius`:
  - for `repo` + `pr` it returns the route's JSON (`jq -S` equal to the `curl` response once `note` is removed);
  - when `degraded`, it adds a `note` naming the next step, and the result is not `isError`;
  - a PR not imported into DevDigest gives `isError` with `pullNotFoundText`;
  - the tool keeps `readOnlyHint: true`, and its description is the one in plan step S8, word for word.
- **AC13** Both `vendor/shared` copies are identical (`diff -r` prints nothing). `BlastRadius` and `PrBrief` are
  unchanged.

## Unchanged (zero diff)

- `server/src/modules/repo-intel/**`
- `server/src/vendor/shared/contracts/brief.ts`
- `client/src/vendor/shared/contracts/brief.ts`
- `server/src/modules/pulls/**`
- `server/src/modules/reviews/**`
- `server/src/db/schema/**`
- `server/src/db/migrations/**`
- `e2e/**`

## Open questions

- None blocking. The test PR for the `full`-index check and the demo video is the user's choice (U4).
