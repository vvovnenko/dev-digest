# docs/plans

Work plans for the Claude Code agent harness (`.claude/agents/`, `.claude/skills/`) — kept so a later
session can execute or audit them without this conversation. Feature intent for the app lives in
`<pkg>/specs/`, not here.

- One plan per file: `YYYY-MM-DD-kebab-name.md`, with its research digest next to it as
  `YYYY-MM-DD-kebab-name-research.md`.
- A plan's `**Status:**` line says whether it is a draft, approved or done; the body is the record of
  what was decided and is not rewritten afterwards — later changes go in a dated note at the end.

Files:

- [`2026-10-08-review-test-doc-agents.md`](2026-10-08-review-test-doc-agents.md) — test-writer-ui /
  test-writer-backend, architecture-reviewer, plan-verifier, doc-writer subagents (done 2026-10-08).
- [`2026-10-09-intent-layer.md`](2026-10-09-intent-layer.md) — L03 Intent Layer: PR intent classifier,
  review-prompt injection and out-of-scope filter, Overview card (approved 2026-10-09).
- [`2026-11-25-devdigest-mcp.md`](2026-11-25-devdigest-mcp.md) — L04 local stdio MCP server `devdigest`
  in a new `mcp/` package: five tools over the existing API (draft 2026-11-25).
- [`2026-11-29-blast-radius.md`](2026-11-29-blast-radius.md) — L04 HW Blast Radius: `GET /pulls/:id/blast`, Overview card
  beside Intent, real `get_blast_radius` MCP tool (approved 2026-11-29).
