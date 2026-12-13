import type { BlastDegradedReason, BlastTotals, DownstreamImpact, PrBlastRadius } from '@devdigest/shared';

/**
 * Blast radius: the pure mapping from repo-intel's flat answer to the `PrBlastRadius` contract.
 * The types below mirror the facade's shapes on purpose: this module does not import repo-intel.
 */

/** The facade truncates the whole caller list to this many rows (repo-intel `MAX_CALLERS_PER_SYMBOL`). */
export const FACADE_CALLER_CAP = 20;

export type IndexDegradedReason = Exclude<BlastDegradedReason, 'no_pr_files'>;

export interface BlastIndexState {
  status: 'full' | 'partial' | 'degraded' | 'failed';
  lastIndexedSha: string;
  degradedReason?: IndexDegradedReason | undefined;
}

export interface BlastIndexResult {
  changedSymbols: { file: string; name: string; kind: string }[];
  callers: { file: string; symbol: string; viaSymbol: string; line: number; rank: number }[];
  impactedEndpoints: string[];
  factsByFile?: Record<string, { endpoints: string[]; crons: string[] }> | undefined;
  degraded?: boolean | undefined;
  reason?: IndexDegradedReason | undefined;
}

export interface BlastPull {
  repoId: string;
  /** "owner/name". */
  repo: string;
  base: string;
  files: string[];
}

const EMPTY_TOTALS: BlastTotals = { symbols: 0, callers: 0, endpoints: 0, crons: 0 };

/** Why the index could not answer in full, from its state alone. */
function reasonFromState(state: BlastIndexState): IndexDegradedReason {
  if (state.degradedReason) return state.degradedReason;
  switch (state.status) {
    case 'failed':
      return 'index_failed';
    case 'degraded':
      return 'no_data';
    case 'full':
    case 'partial':
      // Only a disabled repo-intel gives a degraded result on a full/partial index.
      return 'flag_off';
  }
}

/**
 * Whether the map may be incomplete, and why. The facade reports a partial index as not
 * degraded, and its fallback always says `no_data`, so the index state decides the reason.
 * A healthy result on a `degraded`/`failed` index can only come from a race between two reads;
 * it is reported with the state's reason, so `reason` is null exactly when not degraded.
 */
export function blastHealth(
  state: BlastIndexState,
  result: BlastIndexResult,
): { degraded: boolean; reason: BlastDegradedReason | null } {
  if (result.degraded === true) return { degraded: true, reason: reasonFromState(state) };
  if (state.status === 'full') return { degraded: false, reason: null };
  if (state.status === 'partial') return { degraded: true, reason: 'index_partial' };
  return { degraded: true, reason: reasonFromState(state) };
}

function unique(values: string[]): string[] {
  return [...new Set(values)];
}

/** One group per changed symbol that has callers; callers ordered and de-duplicated. */
export function groupCallers(result: BlastIndexResult): DownstreamImpact[] {
  const bySymbol = new Map<string, BlastIndexResult['callers']>();
  for (const c of result.callers) {
    const list = bySymbol.get(c.viaSymbol);
    if (list) list.push(c);
    else bySymbol.set(c.viaSymbol, [c]);
  }

  const groups: DownstreamImpact[] = [];
  for (const [symbol, rows] of bySymbol) {
    const sorted = [...rows].sort(
      (a, b) => b.rank - a.rank || a.file.localeCompare(b.file) || a.line - b.line || a.symbol.localeCompare(b.symbol),
    );
    const seen = new Set<string>();
    const callers: DownstreamImpact['callers'] = [];
    const endpoints: string[] = [];
    const crons: string[] = [];
    for (const c of sorted) {
      const key = `${c.file}\u0000${c.line}\u0000${c.symbol}`;
      if (seen.has(key)) continue;
      seen.add(key);
      callers.push({ name: c.symbol, file: c.file, line: c.line });
      const facts = result.factsByFile?.[c.file];
      if (facts) {
        endpoints.push(...facts.endpoints);
        crons.push(...facts.crons);
      }
    }
    groups.push({ symbol, callers, endpoints_affected: unique(endpoints), crons_affected: unique(crons) });
  }

  return groups.sort((a, b) => b.callers.length - a.callers.length || a.symbol.localeCompare(b.symbol));
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function blastSummary(totals: BlastTotals, capped: boolean, reason: BlastDegradedReason | null): string {
  const callers = `${totals.callers}${capped ? '+' : ''} ${totals.callers === 1 ? 'caller' : 'callers'}`;
  const parts = [
    plural(totals.symbols, 'changed symbol', 'changed symbols'),
    callers,
    plural(totals.endpoints, 'endpoint', 'endpoints'),
    plural(totals.crons, 'cron', 'crons'),
  ];
  return reason ? `${parts.join(' · ')} · index incomplete (${reason})` : parts.join(' · ');
}

export function toBlastRadius(input: { pull: BlastPull; state: BlastIndexState; result: BlastIndexResult }): PrBlastRadius {
  const { pull, state, result } = input;
  const { degraded, reason } = blastHealth(state, result);
  const downstream = groupCallers(result);

  // Without per-file facts nothing ties an endpoint to a symbol (fallback path).
  const endpointsUnattributed = result.factsByFile ? [] : unique(result.impactedEndpoints);
  const totals: BlastTotals = {
    symbols: result.changedSymbols.length,
    callers: downstream.reduce((n, g) => n + g.callers.length, 0),
    endpoints: unique([...downstream.flatMap((g) => g.endpoints_affected), ...endpointsUnattributed]).length,
    crons: unique(downstream.flatMap((g) => g.crons_affected)).length,
  };
  const capped = result.degraded !== true && result.callers.length >= FACADE_CALLER_CAP;

  return {
    changed_symbols: result.changedSymbols.map((s) => ({ name: s.name, file: s.file, kind: s.kind })),
    downstream,
    summary: blastSummary(totals, capped, reason),
    repo: pull.repo,
    ref: state.lastIndexedSha || pull.base,
    degraded,
    reason,
    totals,
    callers_capped: capped,
    endpoints_unattributed: endpointsUnattributed,
  };
}

/** The answer for a PR with no stored files: nothing to ask the index about. */
export function noPrFilesBlast(pull: BlastPull): PrBlastRadius {
  return {
    changed_symbols: [],
    downstream: [],
    summary: blastSummary(EMPTY_TOTALS, false, 'no_pr_files'),
    repo: pull.repo,
    ref: pull.base,
    degraded: true,
    reason: 'no_pr_files',
    totals: { ...EMPTY_TOTALS },
    callers_capped: false,
    endpoints_unattributed: [],
  };
}
