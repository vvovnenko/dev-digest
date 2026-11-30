/**
 * Blast-radius hook: reads GET /pulls/:id/blast under the PR's key prefix and
 * sends no request until it has a PR id.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import React from "react";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { PrBlastRadius } from "@devdigest/shared";

const { get } = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("../api", () => ({ api: { get, post: vi.fn(), put: vi.fn(), del: vi.fn() }, API_BASE: "http://api" }));

import { usePrBlast } from "./blast";
import { prKeys } from "./keys";

const blast: PrBlastRadius = {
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
};

afterEach(() => get.mockReset());

describe("usePrBlast", () => {
  it("waits for a PR id, then reads the blast radius under the PR's key", async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={qc}>{children}</QueryClientProvider>
    );
    get.mockResolvedValue(blast);
    const { result, rerender } = renderHook(({ id }) => usePrBlast(id), {
      wrapper,
      initialProps: { id: null as string | null },
    });
    expect(get).not.toHaveBeenCalled();

    rerender({ id: "p1" });
    await waitFor(() => expect(result.current.data).toEqual(blast));
    expect(get).toHaveBeenCalledWith("/pulls/p1/blast");
    expect(prKeys.blast("p1")).toEqual(["pr", "p1", "blast"]);
    expect(qc.getQueryData(["pr", "p1", "blast"])).toEqual(blast);
  });
});
