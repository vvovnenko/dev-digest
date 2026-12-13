import type { BlastCaller, BlastTotals, PrBlastRadius } from "@devdigest/shared";
import { githubBlobUrl } from "@/lib/github-urls";

export interface StatItem {
  labelKey: "stat.symbols" | "stat.callers" | "stat.endpoints" | "stat.crons";
  icon: "Code" | "CornerDownRight" | "Globe" | "Clock";
  value: string;
}

/** The stat row: symbols, callers, endpoints, crons. A capped callers count reads `N+`. */
export function statItems(totals: BlastTotals, capped: boolean): StatItem[] {
  return [
    { labelKey: "stat.symbols", icon: "Code", value: String(totals.symbols) },
    { labelKey: "stat.callers", icon: "CornerDownRight", value: `${totals.callers}${capped ? "+" : ""}` },
    { labelKey: "stat.endpoints", icon: "Globe", value: String(totals.endpoints) },
    { labelKey: "stat.crons", icon: "Clock", value: String(totals.crons) },
  ];
}

/** `name()` for a function or method, the plain name for anything else. */
export function symbolLabel(name: string, kind: string): string {
  return kind === "function" || kind === "method" ? `${name}()` : name;
}

/** Changed symbols that have no callers: unique names minus the groups in the tree. */
export function withoutCallersCount(data: PrBlastRadius): number {
  const names = new Set(data.changed_symbols.map((symbol) => symbol.name));
  return Math.max(0, names.size - data.downstream.length);
}

/** GitHub link to the caller's line, on the commit the index was built from. */
export function callerHref(data: PrBlastRadius, caller: BlastCaller): string {
  return githubBlobUrl(data.repo, data.ref, caller.file, caller.line);
}
