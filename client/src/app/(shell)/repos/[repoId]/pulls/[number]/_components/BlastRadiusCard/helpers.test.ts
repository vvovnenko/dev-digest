import { describe, it, expect } from "vitest";
import type { PrBlastRadius } from "@devdigest/shared";
import { callerHref, statItems, symbolLabel, withoutCallersCount } from "./helpers";

// Plan docs/plans/2026-11-29-blast-radius.md S6 (helpers.ts) · client/specs/07-blast-radius.md AC2–AC4.

const blast = (patch: Partial<PrBlastRadius> = {}): PrBlastRadius => ({
  changed_symbols: [],
  downstream: [],
  summary: "",
  repo: "acme/payments-api",
  ref: "abc123",
  degraded: false,
  reason: null,
  totals: { symbols: 0, callers: 0, endpoints: 0, crons: 0 },
  callers_capped: false,
  endpoints_unattributed: [],
  ...patch,
});

const group = (symbol: string) => ({ symbol, callers: [], endpoints_affected: [], crons_affected: [] });

describe("statItems", () => {
  // The plan does not fix the item shape; AC2 fixes order, labels and icons, so the minimal shape is
  // { labelKey: "stat.<name>", icon: "<Icon>", value: string } — decision for the implementer.
  it("lists symbols, callers, endpoints, crons in that order with their icons and totals", () => {
    expect(statItems({ symbols: 3, callers: 14, endpoints: 5, crons: 4 }, false)).toEqual([
      { labelKey: "stat.symbols", icon: "Code", value: "3" },
      { labelKey: "stat.callers", icon: "CornerDownRight", value: "14" },
      { labelKey: "stat.endpoints", icon: "Globe", value: "5" },
      { labelKey: "stat.crons", icon: "Clock", value: "4" },
    ]);
  });

  it("callers_capped: only the callers value gets a +", () => {
    expect(statItems({ symbols: 3, callers: 20, endpoints: 5, crons: 4 }, true).map((i) => i.value)).toEqual([
      "3",
      "20+",
      "5",
      "4",
    ]);
  });
});

describe("symbolLabel", () => {
  it("adds () only for function and method", () => {
    expect(symbolLabel("chargeCard", "function")).toBe("chargeCard()");
    expect(symbolLabel("refund", "method")).toBe("refund()");
    expect(symbolLabel("PaymentClient", "class")).toBe("PaymentClient");
    expect(symbolLabel("Charge", "interface")).toBe("Charge");
  });
});

describe("withoutCallersCount", () => {
  it("is the unique changed-symbol names minus the number of downstream groups", () => {
    const data = blast({
      changed_symbols: [
        { name: "a", file: "src/a.ts", kind: "function" },
        { name: "a", file: "src/other.ts", kind: "function" }, // same name, counted once
        { name: "b", file: "src/a.ts", kind: "class" },
        { name: "c", file: "src/c.ts", kind: "method" },
      ],
      downstream: [group("a")],
    });
    expect(withoutCallersCount(data)).toBe(2);
  });

  it("is 0 when every symbol has a group, and never negative", () => {
    expect(
      withoutCallersCount(
        blast({
          changed_symbols: [{ name: "a", file: "src/a.ts", kind: "function" }],
          downstream: [group("a"), group("b"), group("c")],
        }),
      ),
    ).toBe(0);
    expect(withoutCallersCount(blast())).toBe(0);
  });
});

describe("callerHref", () => {
  it("builds the GitHub blob URL from repo, ref, file and line", () => {
    expect(callerHref(blast(), { name: "run", file: "src/payments/client.ts", line: 42 })).toBe(
      "https://github.com/acme/payments-api/blob/abc123/src/payments/client.ts#L42",
    );
  });

  it("encodes the path but keeps the / separators", () => {
    expect(callerHref(blast(), { name: "run", file: "src/my dir/a#b.ts", line: 7 })).toBe(
      "https://github.com/acme/payments-api/blob/abc123/src/my%20dir/a%23b.ts#L7",
    );
  });
});
