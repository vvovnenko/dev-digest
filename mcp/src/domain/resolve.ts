import type { Agent, ImportedPull, Pull, Repo } from './api-types.js';
import { MAX_KNOWN_PRS, MAX_KNOWN_REPOS } from './constants.js';
import {
  ToolError,
  agentAmbiguousText,
  agentDisabledText,
  agentNotFoundText,
  pullNotFoundText,
  repoFormatText,
  repoNotFoundText,
} from './errors.js';

const OWNER_NAME = /^[^/\s]+\/[^/\s]+$/;

/** `repo` ("owner/name", case-insensitive) → the matching repo. */
export function resolveRepo(repos: readonly Repo[], input: string): Repo {
  const wanted = input.trim();
  if (!OWNER_NAME.test(wanted)) throw new ToolError(repoFormatText(input));
  const found = repos.find((r) => r.full_name.toLowerCase() === wanted.toLowerCase());
  if (!found) {
    throw new ToolError(
      repoNotFoundText(
        input,
        repos.map((r) => r.full_name),
        MAX_KNOWN_REPOS,
      ),
    );
  }
  return found;
}

/** PR number → an imported PR (one that has an id). */
export function resolvePull(pulls: readonly Pull[], pr: number, repoFullName: string): ImportedPull {
  const imported: ImportedPull[] = [];
  for (const p of pulls) if (p.id) imported.push({ id: p.id, number: p.number, title: p.title });
  const found = imported.find((p) => p.number === pr);
  if (!found) {
    const latest = imported
      .map((p) => p.number)
      .sort((a, b) => b - a)
      .slice(0, MAX_KNOWN_PRS);
    throw new ToolError(pullNotFoundText(pr, repoFullName, latest));
  }
  return found;
}

/** `agent` → exact id first, then name (case-insensitive, trimmed). */
export function resolveAgent(agents: readonly Agent[], input: string): Agent {
  const wanted = input.trim();
  const byId = agents.find((a) => a.id === wanted);
  if (byId) return byId;
  const byName = agents.filter((a) => a.name.trim().toLowerCase() === wanted.toLowerCase());
  if (byName.length === 1 && byName[0]) return byName[0];
  if (byName.length > 1) {
    throw new ToolError(agentAmbiguousText(input, byName.map((a) => `${a.id} (${a.name})`)));
  }
  throw new ToolError(agentNotFoundText(input));
}

export function assertEnabled(agent: Agent): void {
  if (!agent.enabled) throw new ToolError(agentDisabledText(agent.name));
}
