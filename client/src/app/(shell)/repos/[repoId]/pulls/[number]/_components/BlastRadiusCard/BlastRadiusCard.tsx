/* BlastRadiusCard — what else in the repo a PR can reach: totals, the changed
   symbols with their callers (each a link to the line on GitHub) and the
   endpoints and crons behind them. Presentational: the Overview tab owns the
   data hook and passes the state in. */
"use client";

import React, { useState } from "react";
import { useTranslations } from "next-intl";
import { Button, Card, Icon, SectionLabel, Skeleton } from "@devdigest/ui";
import type { DownstreamImpact, PrBlastRadius } from "@devdigest/shared";
import { REASON_KEY } from "./constants";
import { callerHref, statItems, symbolLabel, withoutCallersCount } from "./helpers";
import { s } from "./styles";

interface BlastRadiusCardProps {
  data: PrBlastRadius | undefined;
  /** The first read is in flight. */
  loading: boolean;
  error: boolean;
  onRetry: () => void;
}

function Chips({ items, icon }: { items: string[]; icon: "Globe" | "Clock" }) {
  const Mark = Icon[icon];
  return (
    <>
      {items.map((item) => (
        <span key={`${icon}:${item}`} style={s.chip} className="mono">
          <Mark size={12} />
          {item}
        </span>
      ))}
    </>
  );
}

function Group({
  data,
  group,
  kind,
  open,
  onToggle,
}: {
  data: PrBlastRadius;
  group: DownstreamImpact;
  kind: string;
  open: boolean;
  onToggle: () => void;
}) {
  const t = useTranslations("blast");
  const Chevron = open ? Icon.ChevronDown : Icon.ChevronRight;
  return (
    <div style={s.group(open)}>
      <button type="button" style={s.groupHead} aria-expanded={open} onClick={onToggle}>
        <Chevron size={14} style={s.chevron} />
        <span style={s.symbol} className="mono">
          {symbolLabel(group.symbol, kind)}
        </span>
        <span style={s.count}>{t("callerCount", { count: group.callers.length })}</span>
      </button>
      {open && (
        <div style={s.body}>
          {group.callers.map((caller) => (
            <div key={`${caller.file}:${caller.line}:${caller.name}`} style={s.caller}>
              <span style={s.marker} aria-hidden>
                ↳
              </span>
              <span style={s.callerName}>{caller.name}</span>
              <a
                href={callerHref(data, caller)}
                target="_blank"
                rel="noopener noreferrer"
                style={s.link}
                className="mono"
              >
                {caller.file}:{caller.line}
              </a>
            </div>
          ))}
          {(group.endpoints_affected.length > 0 || group.crons_affected.length > 0) && (
            <div style={s.chips}>
              <Chips items={group.endpoints_affected} icon="Globe" />
              <Chips items={group.crons_affected} icon="Clock" />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Mounted only with data, so the open set starts from the data's first group. */
function Loaded({ data }: { data: PrBlastRadius }) {
  const t = useTranslations("blast");
  const [open, setOpen] = useState<Set<string>>(() => new Set(data.downstream.slice(0, 1).map((g) => g.symbol)));
  const toggle = (symbol: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (!next.delete(symbol)) next.add(symbol);
      return next;
    });
  const kindOf = (name: string) => data.changed_symbols.find((sym) => sym.name === name)?.kind ?? "";
  const without = withoutCallersCount(data);

  return (
    <>
      <div style={s.stats}>
        {statItems(data.totals, data.callers_capped).map((item) => {
          const Mark = Icon[item.icon];
          return (
            <div key={item.labelKey} style={s.stat}>
              <Mark size={16} style={s.statIcon} />
              <span style={s.statValue} className="tnum">
                {item.value}
              </span>
              <span style={s.statLabel}>{t(item.labelKey)}</span>
            </div>
          );
        })}
      </div>
      {data.degraded && (
        <div style={s.notice} role="status">
          <Icon.AlertTriangle size={14} />
          <div>
            <div>{t("degraded.title")}</div>
            {data.reason && <div style={s.noticeReason}>{t(`degraded.reason.${REASON_KEY[data.reason]}`)}</div>}
          </div>
        </div>
      )}
      {data.downstream.length > 0 ? (
        <div style={s.tree}>
          {data.downstream.map((group) => (
            <Group
              key={group.symbol}
              data={data}
              group={group}
              kind={kindOf(group.symbol)}
              open={open.has(group.symbol)}
              onToggle={() => toggle(group.symbol)}
            />
          ))}
        </div>
      ) : (
        !data.degraded && <div style={s.muted}>{t("noDownstream", { count: data.totals.symbols })}</div>
      )}
      {data.endpoints_unattributed.length > 0 && (
        <div style={s.unattributed}>
          <div style={s.unattributedLabel}>{t("unattributed")}</div>
          <div style={s.chips}>
            <Chips items={data.endpoints_unattributed} icon="Globe" />
          </div>
        </div>
      )}
      {data.downstream.length > 0 && without > 0 && <div style={s.more}>{t("moreWithoutCallers", { count: without })}</div>}
    </>
  );
}

export function BlastRadiusCard({ data, loading, error, onRetry }: BlastRadiusCardProps) {
  const t = useTranslations("brief");
  const tb = useTranslations("blast");
  const title = t("block.blast");

  if (!data && loading) {
    return (
      <section>
        <SectionLabel icon="Workflow">{title}</SectionLabel>
        <Skeleton height={64} />
      </section>
    );
  }

  return (
    <section>
      <SectionLabel icon="Workflow">{title}</SectionLabel>
      <Card>
        {data ? (
          <Loaded data={data} />
        ) : (
          error && (
            <div style={s.error} role="alert">
              <span>{tb("loadError")}</span>
              <Button kind="secondary" onClick={onRetry}>
                {tb("retry")}
              </Button>
            </div>
          )
        )}
      </Card>
    </section>
  );
}
