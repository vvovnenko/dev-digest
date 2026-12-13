import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import type { PrBlastRadius } from "@devdigest/shared";
import brief from "../../../../../../../../../messages/en/brief.json";
import blastMessages from "../../../../../../../../../messages/en/blast.json";
import { BlastRadiusCard } from "./BlastRadiusCard";

// Plan docs/plans/2026-11-29-blast-radius.md S6 (a)–(i) · client/specs/07-blast-radius.md AC2–AC7, AC12, AC14.

afterEach(cleanup);

const DATA: PrBlastRadius = {
  changed_symbols: [
    { name: "chargeCard", file: "src/payments/charge.ts", kind: "function" },
    { name: "PaymentClient", file: "src/payments/client.ts", kind: "class" },
    { name: "unusedHelper", file: "src/payments/util.ts", kind: "function" },
  ],
  downstream: [
    {
      symbol: "chargeCard",
      callers: [
        { name: "checkout", file: "src/payments/client.ts", line: 42 },
        { name: "retryJob", file: "src/jobs/retry.ts", line: 7 },
      ],
      endpoints_affected: ["POST /charge"],
      crons_affected: ["nightly-settle"],
    },
    {
      symbol: "PaymentClient",
      callers: [{ name: "healthCheck", file: "src/health.ts", line: 3 }],
      endpoints_affected: ["GET /health"],
      crons_affected: ["hourly-ping"],
    },
  ],
  summary: "3 changed symbols · 3 callers · 2 endpoints · 2 crons",
  repo: "acme/payments-api",
  ref: "abc123",
  degraded: false,
  reason: null,
  totals: { symbols: 3, callers: 14, endpoints: 5, crons: 4 },
  callers_capped: false,
  endpoints_unattributed: [],
};

function renderCard(
  props: Partial<{ data: PrBlastRadius | undefined; loading: boolean; error: boolean }> = {},
) {
  const onRetry = vi.fn();
  const view = render(
    <NextIntlClientProvider locale="en" messages={{ brief, blast: blastMessages }}>
      <BlastRadiusCard
        data={"data" in props ? props.data : DATA}
        loading={props.loading ?? false}
        error={props.error ?? false}
        onRetry={onRetry}
      />
    </NextIntlClientProvider>,
  );
  return { onRetry, ...view };
}

// Decision for the implementer: each downstream group has exactly one chevron <button aria-expanded>,
// in group order, and there are no other buttons in a loaded, non-error card (Chip = <span>, AC3).
const toggles = () => screen.getAllByRole("button");

describe("BlastRadiusCard", () => {
  it("(a) loading: a Skeleton under the section title, no stats and no tree", () => {
    const { container } = renderCard({ data: undefined, loading: true });
    expect(screen.getByText("Blast radius")).toBeInTheDocument();
    // Skeleton has no role or text: the vendored kit marks it with the .skeleton class.
    expect(container.querySelector(".skeleton")).not.toBeNull();
    expect(screen.queryByText("callers")).not.toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("(b) error: loadError and Retry, which calls onRetry", async () => {
    const user = userEvent.setup();
    const { onRetry } = renderCard({ data: undefined, error: true });
    expect(screen.getByText("Couldn't load the blast radius.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("(c) stat row shows the totals with their labels; capped callers read N+", () => {
    const { rerender, onRetry } = renderCard();
    // Decision: value and label are separate elements (value text is exactly the number).
    expect(screen.getByText("3")).toBeInTheDocument();
    expect(screen.getByText("symbols")).toBeInTheDocument();
    expect(screen.getByText("14")).toBeInTheDocument();
    expect(screen.getByText("callers")).toBeInTheDocument();
    expect(screen.getByText("5")).toBeInTheDocument();
    expect(screen.getByText("endpoints")).toBeInTheDocument();
    expect(screen.getByText("4")).toBeInTheDocument();
    expect(screen.getByText("cron/jobs")).toBeInTheDocument();

    rerender(
      <NextIntlClientProvider locale="en" messages={{ brief, blast: blastMessages }}>
        <BlastRadiusCard
          data={{ ...DATA, totals: { ...DATA.totals, callers: 20 }, callers_capped: true }}
          loading={false}
          error={false}
          onRetry={onRetry}
        />
      </NextIntlClientProvider>,
    );
    expect(screen.getByText("20+")).toBeInTheDocument();
    expect(screen.queryByText("14")).not.toBeInTheDocument();
  });

  it("(d) the first group is expanded, the second collapsed; a click toggles each", async () => {
    const user = userEvent.setup();
    renderCard();
    expect(screen.getByText("chargeCard()")).toBeInTheDocument(); // function → name()
    expect(screen.getByText("PaymentClient")).toBeInTheDocument(); // class → plain name
    expect(screen.getByText("2 callers")).toBeInTheDocument();
    expect(screen.getByText("1 callers")).toBeInTheDocument(); // callerCount is not pluralised in blast.json

    expect(toggles()).toHaveLength(2);
    expect(toggles()[0]).toHaveAttribute("aria-expanded", "true");
    expect(toggles()[1]).toHaveAttribute("aria-expanded", "false");

    await user.click(toggles()[1]!);
    expect(toggles()[1]).toHaveAttribute("aria-expanded", "true");
    expect(toggles()[0]).toHaveAttribute("aria-expanded", "true");

    await user.click(toggles()[0]!);
    expect(toggles()[0]).toHaveAttribute("aria-expanded", "false");
    expect(toggles()[1]).toHaveAttribute("aria-expanded", "true");
  });

  it("(e) a caller is a link to the GitHub blob line, opened in a new tab", () => {
    renderCard();
    const link = screen.getByRole("link", { name: /src\/payments\/client\.ts:42/ });
    expect(link).toHaveAttribute(
      "href",
      "https://github.com/acme/payments-api/blob/abc123/src/payments/client.ts#L42",
    );
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("(f) endpoint and cron chips show only for an expanded group", async () => {
    const user = userEvent.setup();
    renderCard();
    expect(screen.getByText("POST /charge")).toBeInTheDocument();
    expect(screen.getByText("nightly-settle")).toBeInTheDocument();
    expect(screen.queryByText("GET /health")).not.toBeInTheDocument();
    expect(screen.queryByText("hourly-ping")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /src\/health\.ts:3/ })).not.toBeInTheDocument();

    await user.click(toggles()[1]!);
    expect(screen.getByText("GET /health")).toBeInTheDocument();
    expect(screen.getByText("hourly-ping")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /src\/health\.ts:3/ })).toBeInTheDocument();

    await user.click(toggles()[0]!);
    expect(screen.queryByText("POST /charge")).not.toBeInTheDocument();
    expect(screen.queryByText("nightly-settle")).not.toBeInTheDocument();
  });

  it("AC5: symbols without callers close the list with a muted moreWithoutCallers line", () => {
    renderCard();
    expect(screen.getByText("+1 changed symbol(s) with no callers")).toBeInTheDocument();
  });

  it("(g) no downstream and not degraded: noDownstream with totals.symbols, no tree", () => {
    renderCard({
      data: {
        ...DATA,
        changed_symbols: DATA.changed_symbols.slice(0, 2),
        downstream: [],
        totals: { symbols: 2, callers: 0, endpoints: 0, crons: 0 },
      },
    });
    expect(screen.getByText("2 changed symbol(s), no downstream callers found.")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(screen.queryByText(/with no callers/)).not.toBeInTheDocument();
  });

  it("(h) degraded no_data: notice with the reason text, partial data under it, no Re-index", () => {
    renderCard({ data: { ...DATA, degraded: true, reason: "no_data" } });
    expect(screen.getByText("Repo index incomplete — this map may be partial.")).toBeInTheDocument();
    expect(
      screen.getByText("This repo has no index yet (no local clone or never indexed)."),
    ).toBeInTheDocument();
    expect(screen.getByText("chargeCard()")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /src\/jobs\/retry\.ts:7/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /re-?index/i })).not.toBeInTheDocument();
  });

  it("AC7: endpoints_unattributed are chips under the tree with the unattributed label", () => {
    renderCard({
      data: {
        ...DATA,
        downstream: [
          { symbol: "chargeCard", callers: [{ name: "checkout", file: "src/a.ts", line: 1 }], endpoints_affected: [], crons_affected: [] },
        ],
        endpoints_unattributed: ["GET /orphan", "POST /legacy"],
      },
    });
    expect(screen.getByText("Endpoints reached by callers")).toBeInTheDocument();
    expect(screen.getByText("GET /orphan")).toBeInTheDocument();
    expect(screen.getByText("POST /legacy")).toBeInTheDocument();
  });

  it("(i) renders no Tree / Graph toggle and no Prior PRs", () => {
    renderCard({ data: { ...DATA, degraded: true, reason: "index_partial" } });
    expect(screen.queryByText(/tree/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/graph/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/prior prs/i)).not.toBeInTheDocument();
    expect(within(document.body).queryByRole("tab")).not.toBeInTheDocument();
  });
});
