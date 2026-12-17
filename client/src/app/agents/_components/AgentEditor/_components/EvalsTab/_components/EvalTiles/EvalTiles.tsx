/* EvalTiles — the metrics of the latest usable run of an agent: recall, precision, grounding pass rate
   with its invalid citations, and passed X/Y (AC-65). They come from `usable[0]` only: a newer single
   run or a newer failed run never replaces them; a newer full run that is running or failed is named
   in a note. Y is every case of that run (`metrics.total`), not only the scored ones. An unknown ratio
   reads "n/a", never 0. */
"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import type { AgentEvalRunList } from "@devdigest/shared";
import { EvalState, MetricTile } from "@/components/eval-runs";
import { formatMetric } from "@/lib/eval-format";
import { formatDateTimeShort } from "@/lib/format";
import { s } from "./styles";

export function EvalTiles({ agentId, list }: { agentId: string; list: AgentEvalRunList }) {
  const t = useTranslations("eval");
  const latest = list.usable[0] ?? null;
  const m = latest?.metrics ?? null;
  const newer = list.newer_full;

  return (
    <section style={s.wrap} aria-label={t("tab.tilesHeading")}>
      <div style={s.head}>
        <h2 style={s.h2}>{t("tab.tilesHeading")}</h2>
        <span style={s.spacer} />
        <Link href={`/eval/${agentId}`} style={s.link}>
          {t("tab.dashboardLink")}
        </Link>
      </div>
      {newer && (
        <p role="note" style={s.note}>
          {newer.status === "failed" ? t("tab.newerFullFailed") : t("tab.newerFullRunning")}{" "}
          <Link href={`/eval/runs/${newer.id}`} style={s.link}>
            {t("tab.newerFullOpen")}
          </Link>
        </p>
      )}
      {latest == null ? (
        <EvalState kind="empty" message={t("tab.tilesEmpty")} next={t("tab.tilesEmptyNext")} />
      ) : (
        <>
          <div style={s.tiles}>
            <MetricTile label={t("runDetail.recall")} value={formatMetric(m?.recall)} />
            <MetricTile label={t("runDetail.precision")} value={formatMetric(m?.precision)} />
            <MetricTile
              label={t("runDetail.grounding")}
              value={formatMetric(m?.grounding)}
              note={m ? t("runDetail.invalidCitations", { count: m.dropped }) : undefined}
            />
            <MetricTile
              label={t("runs.columns.passed")}
              value={m ? t("runs.passedValue", { passed: m.passed, total: m.total }) : formatMetric(null)}
            />
          </div>
          <p style={s.muted}>{t("tab.tilesFromRun", { time: formatDateTimeShort(latest.started_at) })}</p>
        </>
      )}
    </section>
  );
}
