# Blast Radius

**Status:** agreed

The feature spans the API and the UI. The route, the contract, the mapping rules and the degraded-state table are in
[`server/specs/07-blast-radius.md`](../../server/specs/07-blast-radius.md); this spec is the UI half. Plan:
[`docs/plans/2026-11-29-blast-radius.md`](../../docs/plans/2026-11-29-blast-radius.md). Acceptance criteria share
one numbering across the plan and both specs (AC1–AC14).

## Problem

A reviewer on the PR page has to see, next to the PR's intent, what else in the repository the change can reach:
which symbols the PR's files declare, who calls them (as `file:line`, one click from the line on GitHub), and which
HTTP endpoints and crons sit behind those callers. When the repo index is incomplete, the card must say so instead of
looking empty.

## Scope

The design screenshots set the scope, narrowed by the user's decisions:

- **U1:** P1 plus the collapsible tree.
- **U2:** the card sits beside Intent.
- **U3:** a degraded index gets a message only.

Not built: the Tree / Graph toggle, the graph view, "Prior PRs touching these files", a Re-index button.

- **Route** `/repos/:repoId/pulls/:number`, tab **Overview**. No new route and no sidebar change.
- **Component, new:** `BlastRadiusCard` in
  `src/app/(shell)/repos/[repoId]/pulls/[number]/_components/BlastRadiusCard/`
  (`BlastRadiusCard.tsx`, `index.ts`, `styles.ts`, `constants.ts`, `helpers.ts`, `helpers.test.ts`,
  `BlastRadiusCard.test.tsx`).
  - Presentational, like `IntentCard`. Props: `{ data: PrBlastRadius | undefined; loading; error; onRetry }`.
  - The open/closed state of the tree lives in a module-level child component that mounts only with data.
- **Component, changed:** `OverviewTab` calls `usePrBlast(prId)`. It renders a two-column row, `IntentCard` left
  and `BlastRadiusCard` right (CSS grid `repeat(auto-fit, minmax(min(100%, 380px), 1fr))`, `alignItems: start`),
  which stacks on narrow widths. Description stays below, unchanged.
- **Hook, new:** `usePrBlast(prId)` in `src/lib/hooks/blast.ts`:
  - key `prKeys.blast(prId)` = `["pr", prId, "blast"]`, under the PR prefix;
  - `staleTime: 60_000`;
  - `enabled: !!prId`.

  It is exported from `src/lib/hooks/index.ts`.
- **Messages:** new keys only in `messages/en/blast.json`; the existing keys stay as they are.

## API / Data

- `GET /pulls/:id/blast` → `PrBlastRadius` (see the server spec), type-only import from `@devdigest/shared`.
- Links: `githubBlobUrl(data.repo, data.ref, caller.file, caller.line)` from `src/lib/github-urls.ts`. They point to
  the commit the index was built on (`ref`), not to the PR's head.
- Labels used:
  - `brief.block.blast` (section title);
  - `blast.stat.{symbols,callers,endpoints,crons}`;
  - `blast.callerCount`;
  - `blast.noDownstream`.

  `blast.view.*` and `blast.graph.*` stay unused (U1).
- New keys in `messages/en/blast.json`:

  | Key | Text |
  |---|---|
  | `loadError` | Couldn't load the blast radius. |
  | `retry` | Retry |
  | `unattributed` | Endpoints reached by callers |
  | `moreWithoutCallers` | +{count} changed symbol(s) with no callers |
  | `degraded.title` | Repo index incomplete — this map may be partial. |
  | `degraded.reason.indexPartial` | Some files of the repo were not indexed. |
  | `degraded.reason.indexFailed` | The last indexing run failed; callers come from a text search. |
  | `degraded.reason.noData` | This repo has no index yet (no local clone or never indexed). |
  | `degraded.reason.repoTooLarge` | The repo is too large to index fully. |
  | `degraded.reason.flagOff` | Repo intelligence is turned off on this server. |
  | `degraded.reason.noPrFiles` | No changed files are stored for this PR yet. |

## Acceptance criteria

- **AC1** (P1.1, U2) On Overview the Blast radius card stands right of `IntentCard` in one row. When the row is
  too narrow, it stacks into a column. `IntentCard` is unchanged.
- **AC2** (P1.2) The stat row shows:
  - `totals.symbols`, `callers`, `endpoints` and `crons`;
  - the `stat.*` labels;
  - the Code, CornerDownRight, Globe and Clock icons.

  With `callers_capped` the callers number reads `N+`.
- **AC3** (P1.3, U1) Each `downstream` group is a row with:
  - a chevron;
  - the name, as `name()` for kind function/method and plain `name` otherwise;
  - a muted `callerCount`.

  The first group is expanded and the others are collapsed. The chevron is a `<button aria-expanded>`. An
  expanded group lists its callers as `file:line`, with endpoint chips (Globe) and cron chips (Clock) below; the
  chips wrap. Chips are `<span>`s, not buttons. The tree's markers are drawn by hand, because Tailwind's preflight
  removes list bullets.
- **AC4** (P1.4) Each `file:line` is a link to `https://github.com/<repo>/blob/<ref>/<file>#L<line>` with
  `target="_blank" rel="noopener noreferrer"`.
- **AC5** (P1.5) No callers:
  - if `!degraded` and `downstream` is empty, the card shows `noDownstream` with `count = totals.symbols` and no
    tree;
  - if some changed symbols have no callers while others do, a muted `moreWithoutCallers` line closes the list.
- **AC6** (P1.5, U3) When `degraded`, a notice `degraded.title` with the reason text `degraded.reason.*` is shown
  on top, and whatever partial data came back is shown under it. There is no Re-index button.
- **AC7** `endpoints_unattributed` (fallback path) is shown as chips below the tree, under the label
  `unattributed`.
- **AC12** While loading, the card shows a Skeleton. On error it shows `loadError` and a `retry` button that
  refetches.
- **AC14** (U1) There is no Tree / Graph toggle, no graph and no "Prior PRs". The card renders no "Tree", "Graph"
  or "Prior PRs" text.

## Unchanged (zero diff)

- `client/src/app/(shell)/repos/[repoId]/pulls/[number]/_components/IntentCard/**`
- `client/src/app/(shell)/repos/[repoId]/pulls/[number]/_components/PrDetailView/**`
- `client/src/lib/hooks/repo-intel.ts`
- `client/src/lib/github-urls.ts`
- `client/src/vendor/shared/contracts/brief.ts`
- `client/src/vendor/ui/**`
- `client/messages/en/brief.json`
- the existing keys of `client/messages/en/blast.json` (`stat.*`, `view.*`, `graph.*`, `callerCount`, `noDownstream`)
