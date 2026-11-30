import type { BlastDegradedReason } from "@devdigest/shared";

/** The `blast.degraded.reason.*` message key for each degraded reason. */
export const REASON_KEY: Record<BlastDegradedReason, string> = {
  flag_off: "flagOff",
  index_failed: "indexFailed",
  index_partial: "indexPartial",
  repo_too_large: "repoTooLarge",
  no_data: "noData",
  no_pr_files: "noPrFiles",
};
