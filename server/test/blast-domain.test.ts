import { describe, it, expect } from 'vitest';
import { PrBlastRadius } from '@devdigest/shared';
import {
  FACADE_CALLER_CAP,
  blastHealth,
  blastSummary,
  groupCallers,
  noPrFilesBlast,
  toBlastRadius,
  type BlastIndexResult,
  type BlastIndexState,
  type BlastPull,
} from '../src/modules/blast/domain.js';

/**
 * Blast-radius mapping (plan docs/plans/2026-11-29-blast-radius.md S2, decisions D3-D7;
 * server/specs/07-blast-radius.md "Mapping rules" and "Degraded state", AC9, AC10).
 * Pure functions: input -> output, no doubles.
 */

const PULL: BlastPull = { repoId: 'repo-1', repo: 'acme/payments-api', base: 'main', files: ['src/a.ts'] };
const FULL: BlastIndexState = { status: 'full', lastIndexedSha: 'abc123' };

type Caller = BlastIndexResult['callers'][number];
const caller = (file: string, symbol: string, viaSymbol: string, line: number, rank = 0): Caller => ({
  file,
  symbol,
  viaSymbol,
  line,
  rank,
});
const result = (over: Partial<BlastIndexResult> = {}): BlastIndexResult => ({
  changedSymbols: [],
  callers: [],
  impactedEndpoints: [],
  ...over,
});
const map = (res: BlastIndexResult, state: BlastIndexState = FULL, pull: BlastPull = PULL) =>
  toBlastRadius({ pull, state, result: res });

describe('FACADE_CALLER_CAP', () => {
  it('mirrors the facade cap of 20 callers (plan D7)', () => {
    expect(FACADE_CALLER_CAP).toBe(20);
  });
});

describe('groupCallers', () => {
  it('groups callers by viaSymbol: more callers first, then symbol name (plan S2 a, D4)', () => {
    const groups = groupCallers(
      result({
        callers: [
          caller('f1.ts', 'x', 'alpha', 1),
          caller('f2.ts', 'x', 'gamma', 1),
          caller('f3.ts', 'x', 'gamma', 2),
          caller('f4.ts', 'x', 'beta', 1),
          caller('f5.ts', 'x', 'beta', 2),
        ],
      }),
    );
    expect(groups.map((g) => [g.symbol, g.callers.length])).toEqual([
      ['beta', 2],
      ['gamma', 2],
      ['alpha', 1],
    ]);
  });

  it('orders callers by rank desc, file asc, line asc and drops (file, line, name) duplicates (plan S2 b)', () => {
    const [group] = groupCallers(
      result({
        callers: [
          caller('z.ts', 'fz', 'sym', 1, 1),
          caller('b.ts', 'fb', 'sym', 9, 5),
          caller('b.ts', 'fb2', 'sym', 2, 5),
          caller('a.ts', 'fa', 'sym', 7, 5),
          caller('a.ts', 'fa', 'sym', 7, 3), // duplicate of the rank-5 one
          caller('a.ts', 'other', 'sym', 7, 4), // same file and line, other name: kept
        ],
      }),
    );
    expect(group!.callers).toEqual([
      { name: 'fa', file: 'a.ts', line: 7 },
      { name: 'fb2', file: 'b.ts', line: 2 },
      { name: 'fb', file: 'b.ts', line: 9 },
      { name: 'other', file: 'a.ts', line: 7 },
      { name: 'fz', file: 'z.ts', line: 1 },
    ]);
  });

  it('breaks a rank tie by file, then by line (plan S2 b)', () => {
    const [group] = groupCallers(
      result({
        callers: [
          caller('b.ts', 'n1', 'sym', 1, 2),
          caller('a.ts', 'n2', 'sym', 30, 2),
          caller('a.ts', 'n3', 'sym', 4, 2),
        ],
      }),
    );
    expect(group!.callers.map((c) => `${c.file}:${c.line}`)).toEqual(['a.ts:4', 'a.ts:30', 'b.ts:1']);
  });

  it('takes a group\'s endpoints and crons from factsByFile of its caller files, unique, in order of first appearance (plan S2 c)', () => {
    const groups = groupCallers(
      result({
        callers: [
          caller('f1.ts', 'x', 'alpha', 1, 3),
          caller('f2.ts', 'x', 'alpha', 1, 2),
          caller('f4.ts', 'x', 'alpha', 1, 1), // no entry in factsByFile
          caller('f3.ts', 'x', 'beta', 1, 1),
        ],
        factsByFile: {
          'f1.ts': { endpoints: ['GET /a', 'POST /b'], crons: ['0 * * * *'] },
          'f2.ts': { endpoints: ['GET /a', 'GET /c'], crons: ['0 * * * *', '5 4 * * *'] },
          'f3.ts': { endpoints: ['GET /z'], crons: [] },
          'unrelated.ts': { endpoints: ['GET /nope'], crons: ['* * * * *'] },
        },
      }),
    );
    const alpha = groups.find((g) => g.symbol === 'alpha')!;
    const beta = groups.find((g) => g.symbol === 'beta')!;
    expect(alpha.endpoints_affected).toEqual(['GET /a', 'POST /b', 'GET /c']);
    expect(alpha.crons_affected).toEqual(['0 * * * *', '5 4 * * *']);
    expect(beta.endpoints_affected).toEqual(['GET /z']);
    expect(beta.crons_affected).toEqual([]);
  });

  it('gives groups empty endpoint and cron lists when factsByFile is absent (plan S2 d)', () => {
    const groups = groupCallers(
      result({ callers: [caller('f1.ts', 'x', 'alpha', 1)], impactedEndpoints: ['GET /x'] }),
    );
    expect(groups).toEqual([
      { symbol: 'alpha', callers: [{ name: 'x', file: 'f1.ts', line: 1 }], endpoints_affected: [], crons_affected: [] },
    ]);
  });

  it('makes no group for a changed symbol without callers (plan D4)', () => {
    const groups = groupCallers(
      result({
        changedSymbols: [
          { file: 'a.ts', name: 'withCallers', kind: 'function' },
          { file: 'a.ts', name: 'lonely', kind: 'function' },
        ],
        callers: [caller('f1.ts', 'x', 'withCallers', 1)],
      }),
    );
    expect(groups.map((g) => g.symbol)).toEqual(['withCallers']);
  });
});

describe('toBlastRadius', () => {
  it('maps a full-index result to the contract, end to end (plan S2, AC9)', () => {
    const out = map(
      result({
        changedSymbols: [
          { file: 'src/a.ts', name: 'alpha', kind: 'function' },
          { file: 'src/a.ts', name: 'lonely', kind: 'const' },
        ],
        callers: [caller('src/h.ts', 'handler', 'alpha', 12, 2)],
        impactedEndpoints: ['GET /h'],
        factsByFile: { 'src/h.ts': { endpoints: ['GET /h'], crons: ['0 3 * * *'] } },
      }),
    );
    expect(out).toEqual({
      changed_symbols: [
        { name: 'alpha', file: 'src/a.ts', kind: 'function' },
        { name: 'lonely', file: 'src/a.ts', kind: 'const' },
      ],
      downstream: [
        {
          symbol: 'alpha',
          callers: [{ name: 'handler', file: 'src/h.ts', line: 12 }],
          endpoints_affected: ['GET /h'],
          crons_affected: ['0 3 * * *'],
        },
      ],
      summary: '2 changed symbols · 1 caller · 1 endpoint · 1 cron',
      repo: 'acme/payments-api',
      ref: 'abc123',
      degraded: false,
      reason: null,
      totals: { symbols: 2, callers: 1, endpoints: 1, crons: 1 },
      callers_capped: false,
      endpoints_unattributed: [],
    });
    expect(PrBlastRadius.parse(out)).toEqual(out);
  });

  it('without factsByFile: unique impactedEndpoints go to endpoints_unattributed (plan S2 d)', () => {
    const out = map(
      result({
        callers: [caller('f1.ts', 'x', 'alpha', 1)],
        impactedEndpoints: ['GET /x', 'GET /x', 'POST /y'],
      }),
    );
    expect(out.endpoints_unattributed).toEqual(['GET /x', 'POST /y']);
    expect(out.downstream.map((d) => d.endpoints_affected)).toEqual([[]]);
    expect(out.totals.endpoints).toBe(2);
  });

  it('with factsByFile, endpoints_unattributed stays empty (spec: only the fallback path fills it)', () => {
    const out = map(
      result({
        callers: [caller('f1.ts', 'x', 'alpha', 1)],
        impactedEndpoints: ['GET /a'],
        factsByFile: { 'f1.ts': { endpoints: ['GET /a'], crons: [] } },
      }),
    );
    expect(out.endpoints_unattributed).toEqual([]);
  });

  it('counts totals: symbols with and without callers, callers after dedup, unique endpoints and crons (plan S2 e)', () => {
    const out = map(
      result({
        changedSymbols: [
          { file: 'a.ts', name: 's1', kind: 'function' },
          { file: 'a.ts', name: 's2', kind: 'function' },
          { file: 'a.ts', name: 's3', kind: 'function' },
        ],
        callers: [
          caller('f1.ts', 'x', 's1', 1),
          caller('f1.ts', 'x', 's1', 1), // duplicate, counted once
          caller('f2.ts', 'y', 's1', 5),
          caller('f2.ts', 'y', 's2', 5),
        ],
        factsByFile: {
          'f1.ts': { endpoints: ['GET /a'], crons: ['nightly'] },
          'f2.ts': { endpoints: ['GET /a', 'GET /b'], crons: ['nightly'] }, // same cron in both groups
        },
      }),
    );
    expect(out.totals).toEqual({ symbols: 3, callers: 3, endpoints: 2, crons: 1 });
  });

  it.each([
    [20, true],
    [19, false],
  ])('callers_capped with %i callers on a healthy result is %s (plan S2 g, D7)', (n, capped) => {
    const callers = Array.from({ length: n }, (_, i) => caller(`f${i}.ts`, 'x', 'alpha', i + 1));
    const out = map(result({ callers, factsByFile: {} }));
    expect(out.callers_capped).toBe(capped);
  });

  it('callers_capped is false on the degraded path even with 20 callers (plan S2 g)', () => {
    const callers = Array.from({ length: 20 }, (_, i) => caller(`f${i}.ts`, 'x', 'alpha', i + 1));
    const out = map(result({ callers, degraded: true }), { status: 'degraded', lastIndexedSha: 'abc123' });
    expect(out.callers_capped).toBe(false);
  });

  it('writes callers_capped into the summary as "20+ callers" (plan S2 i)', () => {
    const callers = Array.from({ length: 20 }, (_, i) => caller(`f${i}.ts`, 'x', 'alpha', i + 1));
    const out = map(
      result({ changedSymbols: [{ file: 'a.ts', name: 'alpha', kind: 'function' }], callers, factsByFile: {} }),
    );
    expect(out.summary).toBe('1 changed symbol · 20+ callers · 0 endpoints · 0 crons');
  });

  it('ref is the indexed sha, or the PR base when the sha is empty (plan S2 h, D5)', () => {
    expect(map(result()).ref).toBe('abc123');
    expect(map(result(), { status: 'full', lastIndexedSha: '' }).ref).toBe('main');
  });

  it('reports a degraded result with the reason and the suffix in the summary (plan S2 f/i)', () => {
    const out = map(
      result({ degraded: true, changedSymbols: [{ file: 'a.ts', name: 'alpha', kind: 'function' }] }),
      { status: 'degraded', lastIndexedSha: '' },
    );
    expect(out).toMatchObject({
      degraded: true,
      reason: 'no_data',
      ref: 'main',
      summary: '1 changed symbol · 0 callers · 0 endpoints · 0 crons · index incomplete (no_data)',
    });
  });
});

describe('blastHealth (plan D3 table, spec "Degraded state")', () => {
  const state = (over: Partial<BlastIndexState>): BlastIndexState => ({ status: 'full', lastIndexedSha: 'x', ...over });

  it('full index, healthy result: not degraded, reason null', () => {
    expect(blastHealth(state({ status: 'full' }), result())).toEqual({ degraded: false, reason: null });
    expect(blastHealth(state({ status: 'full' }), result({ degraded: false }))).toEqual({
      degraded: false,
      reason: null,
    });
  });

  it('partial index, healthy result: degraded with index_partial', () => {
    expect(blastHealth(state({ status: 'partial' }), result())).toEqual({ degraded: true, reason: 'index_partial' });
  });

  it('degraded result: state.degradedReason wins over the status', () => {
    expect(
      blastHealth(state({ status: 'failed', degradedReason: 'repo_too_large' }), result({ degraded: true })),
    ).toEqual({ degraded: true, reason: 'repo_too_large' });
    expect(
      blastHealth(state({ status: 'full', degradedReason: 'index_partial' }), result({ degraded: true })),
    ).toEqual({ degraded: true, reason: 'index_partial' });
  });

  it.each([
    ['failed', 'index_failed'],
    ['degraded', 'no_data'],
    ['full', 'flag_off'],
    ['partial', 'flag_off'],
  ] as const)('degraded result, no degradedReason, status %s: reason %s', (status, reason) => {
    expect(blastHealth(state({ status }), result({ degraded: true }))).toEqual({ degraded: true, reason });
  });
});

describe('blastSummary (plan S2 i, D4)', () => {
  it('plural form', () => {
    expect(blastSummary({ symbols: 2, callers: 14, endpoints: 3, crons: 1 }, false, null)).toBe(
      '2 changed symbols · 14 callers · 3 endpoints · 1 cron',
    );
  });

  it('singular at 1, plural at 0', () => {
    expect(blastSummary({ symbols: 1, callers: 1, endpoints: 0, crons: 0 }, false, null)).toBe(
      '1 changed symbol · 1 caller · 0 endpoints · 0 crons',
    );
    expect(blastSummary({ symbols: 1, callers: 1, endpoints: 1, crons: 1 }, false, null)).toBe(
      '1 changed symbol · 1 caller · 1 endpoint · 1 cron',
    );
  });

  it('appends the incomplete-index suffix when a reason is given', () => {
    expect(blastSummary({ symbols: 2, callers: 14, endpoints: 3, crons: 1 }, false, 'no_data')).toBe(
      '2 changed symbols · 14 callers · 3 endpoints · 1 cron · index incomplete (no_data)',
    );
  });

  it('marks a capped caller count with a plus', () => {
    expect(blastSummary({ symbols: 2, callers: 20, endpoints: 3, crons: 1 }, true, null)).toBe(
      '2 changed symbols · 20+ callers · 3 endpoints · 1 cron',
    );
  });
});

describe('noPrFilesBlast (plan S2 j, D3 first row)', () => {
  it('is an empty degraded map with reason no_pr_files', () => {
    const out = noPrFilesBlast({ ...PULL, files: [] });
    expect(out).toMatchObject({
      changed_symbols: [],
      downstream: [],
      endpoints_unattributed: [],
      totals: { symbols: 0, callers: 0, endpoints: 0, crons: 0 },
      callers_capped: false,
      degraded: true,
      reason: 'no_pr_files',
      repo: 'acme/payments-api',
    });
    expect(PrBlastRadius.parse(out)).toEqual(out);
  });

  it('uses the PR base as ref: there is no index state to take a sha from (spec: ref falls back to base)', () => {
    expect(noPrFilesBlast({ ...PULL, files: [] }).ref).toBe('main');
  });
});

describe('blastHealth: a healthy result on a degraded/failed index (reason null <=> !degraded)', () => {
  it.each([
    ['failed', 'index_failed'],
    ['degraded', 'no_data'],
  ] as const)('status %s without degradedReason: degraded with %s', (status, reason) => {
    expect(blastHealth({ status, lastIndexedSha: 'x' }, result())).toEqual({ degraded: true, reason });
  });

  it('state.degradedReason takes priority over the status', () => {
    expect(
      blastHealth({ status: 'failed', lastIndexedSha: 'x', degradedReason: 'repo_too_large' }, result()),
    ).toEqual({ degraded: true, reason: 'repo_too_large' });
  });
});
