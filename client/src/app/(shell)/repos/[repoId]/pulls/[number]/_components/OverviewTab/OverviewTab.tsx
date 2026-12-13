"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { SectionLabel } from "@devdigest/ui";
import { useDeriveIntent, usePrBlast, usePrIntent } from "@/lib/hooks";
import { BlastRadiusCard } from "../BlastRadiusCard";
import { IntentCard } from "../IntentCard";
import { s } from "./styles";

interface OverviewTabProps {
  prId: string;
  prBody: string | null | undefined;
}

export function OverviewTab({ prId, prBody }: OverviewTabProps) {
  const t = useTranslations("prReview.overview");
  const intent = usePrIntent(prId);
  const derive = useDeriveIntent();
  const blast = usePrBlast(prId);
  return (
    <>
      <div style={s.briefRow}>
        <IntentCard
          state={intent.data}
          loading={intent.isLoading}
          onDerive={() => derive.mutate(prId)}
          deriving={derive.isPending}
        />
        <BlastRadiusCard
          data={blast.data}
          loading={blast.isLoading}
          error={blast.isError}
          onRetry={() => void blast.refetch()}
        />
      </div>
      {prBody && (
        <section>
          <SectionLabel icon="MessageSquare">{t("description")}</SectionLabel>
          <div style={s.descriptionBox}>{prBody}</div>
        </section>
      )}
    </>
  );
}
