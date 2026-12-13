import { describe, expect, it } from 'vitest';
import { MAX_FINDINGS, MAX_TEXT_CHARS } from '../src/domain/constants.js';
import type { BlastReason } from '../src/domain/api-types.js';
import { ToolError, blastNoteText } from '../src/domain/errors.js';
import {
  formatAgents,
  formatConventions,
  formatReview,
  latestPerAgent,
  runOutcome,
  skillNameFor,
  withBlastNote,
} from '../src/domain/format.js';
import { assertEnabled, resolveAgent, resolvePull, resolveRepo } from '../src/domain/resolve.js';
import { agent, blast, conventions, finding, pull, repo, review } from './helpers/fixtures.js';

const messageOf = (fn: () => unknown): string => {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(ToolError);
    return (e as Error).message;
  }
  throw new Error('did not throw');
};

describe('resolveRepo', () => {
  it('matches full_name case-insensitively', () => {
    expect(resolveRepo([repo()], 'ACME/Shop-API').id).toBe('repo-1');
  });

  it('lists known repos (max 10, then +N more)', () => {
    const repos = Array.from({ length: 12 }, (_, i) => repo({ id: `r${i}`, full_name: `o/r${i}` }));
    const text = messageOf(() => resolveRepo(repos, 'o/missing'));
    expect(text).toContain('Repo "o/missing" is not in DevDigest. Known: o/r0');
    expect(text).toContain('o/r9, +2 more');
    expect(text).not.toContain('o/r10');
  });

  it('says so when there are no repos at all', () => {
    expect(messageOf(() => resolveRepo([], 'o/r'))).toBe('No repos in DevDigest yet — add one in the UI.');
  });

  it('rejects a bad format', () => {
    expect(messageOf(() => resolveRepo([repo()], 'shop-api'))).toBe('repo must be "owner/name", got "shop-api".');
  });
});

describe('resolvePull', () => {
  it('finds an imported PR; skips PRs without id', () => {
    expect(resolvePull([pull(5)], 5, 'acme/shop-api').id).toBe('pr-5');
    const text = messageOf(() => resolvePull([pull(5, { id: null })], 5, 'acme/shop-api'));
    expect(text).toContain('Latest imported: none');
  });

  it('lists the 5 latest imported numbers when missing', () => {
    const pulls = [1, 2, 3, 4, 5, 6, 7].map((n) => pull(n));
    const text = messageOf(() => resolvePull(pulls, 99, 'acme/shop-api'));
    expect(text).toBe(
      'PR 99 is not imported for acme/shop-api. Latest imported: #7, #6, #5, #4, #3. Import or refresh it in the DevDigest UI.',
    );
  });
});

describe('resolveAgent', () => {
  const agents = [agent(), agent({ id: 'a2', name: 'Security' }), agent({ id: 'a3', name: 'security' })];

  it('prefers the exact id, then the name (case, trimmed)', () => {
    expect(resolveAgent(agents, 'a2').name).toBe('Security');
    expect(resolveAgent(agents, '  general ').id).toBe('agent-general');
  });

  it('reports a duplicate name with ids, and an unknown agent', () => {
    expect(messageOf(() => resolveAgent(agents, 'SECURITY'))).toBe(
      'Agent name "SECURITY" matches several agents: a2 (Security), a3 (security). Pass the id.',
    );
    expect(messageOf(() => resolveAgent(agents, 'nope'))).toBe('Agent "nope" not found. Call list_agents for valid ids.');
  });

  it('refuses a disabled agent', () => {
    expect(messageOf(() => assertEnabled(agent({ enabled: false })))).toContain('is disabled');
  });
});

describe('formatAgents', () => {
  it('keeps one line of at most 120 chars and defaults skill_count', () => {
    const long = 'x'.repeat(300);
    const [a] = formatAgents([agent({ description: `${long}\nsecond line`, skill_count: null })]).agents;
    expect(a?.description).toHaveLength(120);
    expect(a?.description.endsWith('…')).toBe(true);
    expect(a?.skill_count).toBe(0);
  });
});

describe('formatReview', () => {
  it('sorts by severity, file, line and filters by min_severity', () => {
    const r = review({
      findings: [
        finding({ id: 's', severity: 'SUGGESTION' }),
        finding({ id: 'w2', severity: 'WARNING', file: 'b.ts', start_line: 1 }),
        finding({ id: 'w1', severity: 'WARNING', file: 'a.ts', start_line: 9 }),
        finding({ id: 'c', severity: 'CRITICAL' }),
      ],
    });
    const all = formatReview(r, { minSeverity: 'SUGGESTION', detail: false });
    expect(all.findings.map((f) => f.id)).toEqual(['c', 'w1', 'w2', 's']);
    const warn = formatReview(r, { minSeverity: 'WARNING', detail: false });
    expect(warn.findings.map((f) => f.id)).toEqual(['c', 'w1', 'w2']);
    expect(all.findings[0]).toEqual({
      id: 'c',
      severity: 'CRITICAL',
      category: 'bug',
      file: 'src/a.ts',
      line: 10,
      title: 'Null deref',
    });
  });

  it('caps at 20 findings and reports the rest in `more`', () => {
    const findings = Array.from({ length: 25 }, (_, i) => finding({ id: `f${i}`, start_line: i }));
    const v = formatReview(review({ findings }), { minSeverity: 'SUGGESTION', detail: false });
    expect(v.findings).toHaveLength(MAX_FINDINGS);
    expect(v.more).toBe('+5 more — narrow with min_severity');
  });

  it('adds rationale/suggestion only with detail, cut to 600 chars', () => {
    const f = finding({ rationale: 'r'.repeat(900), suggestion: 's'.repeat(900) });
    const [v] = formatReview(review({ findings: [f] }), { minSeverity: 'SUGGESTION', detail: true }).findings;
    expect(v?.rationale).toHaveLength(MAX_TEXT_CHARS);
    expect(v?.suggestion?.endsWith('…')).toBe(true);
    const [plain] = formatReview(review({ findings: [f] }), { minSeverity: 'SUGGESTION', detail: false }).findings;
    expect(plain).not.toHaveProperty('rationale');
  });
});

describe('latestPerAgent', () => {
  it('keeps the newest review of each agent', () => {
    const out = latestPerAgent([
      review({ run_id: 'old', created_at: '2026-11-24T00:00:00Z' }),
      review({ run_id: 'new', created_at: '2026-11-25T00:00:00Z' }),
      review({ run_id: 'other', agent_id: 'a2', agent_name: 'Security', created_at: '2026-11-20T00:00:00Z' }),
    ]);
    expect(out.map((r) => r.run_id)).toEqual(['new', 'other']);
  });
});

describe('runOutcome', () => {
  it('treats unknown and null statuses as running', () => {
    expect(runOutcome({ status: 'done' })).toBe('done');
    expect(runOutcome({ status: 'cancelled' })).toBe('cancelled');
    expect(runOutcome({ status: 'queued' })).toBe('running');
    expect(runOutcome({ status: null })).toBe('running');
  });
});

describe('formatConventions', () => {
  const r = repo();

  it('returns accepted rules only (file:line, no snippet) and the skill name', () => {
    expect(formatConventions(conventions(), r)).toEqual({
      repo: 'acme/shop-api',
      skill: 'shop-api-conventions',
      conventions: [{ category: 'naming', rule: 'Use kebab-case file names', file: 'src/foo-bar.ts', line: 1 }],
    });
  });

  it('explains each state without accepted rules', () => {
    expect(messageOf(() => formatConventions(conventions({ scan: null, latest_scan: null, candidates: [] }), r))).toContain(
      'No convention scan for acme/shop-api yet',
    );
    expect(
      messageOf(() => formatConventions(conventions({ latest_scan: { status: 'running' }, candidates: [] }), r)),
    ).toBe('A convention scan for acme/shop-api is running. Retry in 1–2 min.');
    expect(
      messageOf(() =>
        formatConventions(conventions({ scan: null, latest_scan: { status: 'failed', error: 'boom' }, candidates: [] }), r),
      ),
    ).toBe('The last convention scan for acme/shop-api failed: boom. Re-run it in DevDigest.');
    const pendingOnly = conventions().candidates.slice(1);
    expect(messageOf(() => formatConventions(conventions({ candidates: pendingOnly }), r))).toBe(
      'acme/shop-api has 1 convention candidates, none accepted. Accept them in DevDigest (Conventions), then retry.',
    );
  });

  it('keeps accepted rules and adds a note while a newer scan runs or after a failed one', () => {
    expect(formatConventions(conventions({ latest_scan: { status: 'running' } }), r).note).toContain('running');
    expect(formatConventions(conventions({ latest_scan: { status: 'failed', error: 'x' } }), r).note).toContain('failed');
  });
});

describe('blastNoteText', () => {
  it('names the next step for each of the six reasons, word for word (plan amendment A9)', () => {
    const note = (reason: BlastReason) => blastNoteText(reason, 'acme/shop-api', 485, 'repo-1');
    expect(note('index_partial')).toBe(
      'Index of acme/shop-api is partial; some callers may be missing. Resync it (POST /repos/repo-1/resync on the DevDigest API), wait ~1 min, retry.',
    );
    expect(note('index_failed')).toBe(
      'Indexing acme/shop-api failed; callers come from a text search. Resync it (POST /repos/repo-1/resync on the DevDigest API), wait ~1 min, retry.',
    );
    expect(note('no_data')).toBe(
      'acme/shop-api has no repo index (no local clone or never indexed); callers are missing. Re-add the repo in DevDigest to clone and index it.',
    );
    expect(note('repo_too_large')).toBe(
      'acme/shop-api is too large to index fully; the map is partial. Use get_findings for this PR.',
    );
    expect(note('flag_off')).toBe(
      'Repo intelligence is off on the DevDigest API (REPO_INTEL_ENABLED=false). Turn it on, restart the API, retry.',
    );
    expect(note('no_pr_files')).toBe(
      'No changed files stored for PR 485 of acme/shop-api. Open the PR in DevDigest once to sync its files, then retry.',
    );
  });
});

describe('withBlastNote', () => {
  it('returns a healthy map unchanged and a degraded one with its note', () => {
    expect(withBlastNote(blast(), 485, 'repo-1')).toEqual(blast());
    const degraded = blast({ degraded: true, reason: 'repo_too_large' });
    expect(withBlastNote(degraded, 485, 'repo-1')).toEqual({
      ...degraded,
      note: blastNoteText('repo_too_large', 'acme/shop-api', 485, 'repo-1'),
    });
  });
});

describe('skillNameFor (golden — mirrors server/src/modules/conventions/domain.ts)', () => {
  it('matches the server for typical names', () => {
    expect(skillNameFor('dev-digest')).toBe('dev-digest-conventions');
    expect(skillNameFor('Ünïcode Repo!')).toBe('unicode-repo-conventions');
    expect(skillNameFor('Next.js_App')).toBe('next-js-app-conventions');
    expect(skillNameFor('!!!')).toBe('repo-conventions');
  });

  it('keeps long names within 64 chars', () => {
    const name = skillNameFor('a'.repeat(100));
    expect(name).toHaveLength(64);
    expect(name.endsWith('-conventions')).toBe(true);
  });
});
