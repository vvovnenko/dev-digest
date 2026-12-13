/* hooks/blast.ts — React Query hook for a PR's blast radius: the symbols the PR's
   files declare, their callers and the endpoints and crons behind them. */
"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "../api";
import { prKeys } from "./keys";
import type { PrBlastRadius } from "@devdigest/shared";

/** The read-model changes only after a resync or a PR sync, so a minute is fresh enough. */
const BLAST_STALE_MS = 60_000;

/** The PR's blast radius. Waits for a PR id. */
export function usePrBlast(prId: string | null | undefined) {
  return useQuery({
    queryKey: prKeys.blast(prId ?? ""),
    queryFn: () => api.get<PrBlastRadius>(`/pulls/${prId}/blast`),
    enabled: !!prId,
    staleTime: BLAST_STALE_MS,
  });
}
