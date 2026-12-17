/* RunMetricTiles — recall, precision and grounding pass rate (with its invalid citations) of one run,
   and optionally passed X/Y, as `MetricTile`s (AC-65, AC-73). One place formats them, so the tab and
   the agent page show the same text for the same run. Y is every case of the run (`metrics.total`),
   not only the scored ones. An unknown ratio reads "n/a", never 0. `deltas` holds the already worded
   change of a metric. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { AgentEvalMetrics } from "@devdigest/shared";
import { formatMetric } from "@/lib/eval-format";
import { MetricTile } from "../MetricTile";
import { s } from "./styles";

export interface RunMetricTilesProps {
  metrics: AgentEvalMetrics | null;
  withPassed?: boolean;
  deltas?: Partial<Record<"recall" | "precision" | "grounding", string>>;
}

export function RunMetricTiles({ metrics: m, withPassed = false, deltas }: RunMetricTilesProps) {
  const t = useTranslations("eval");
  return (
    <div style={s.tiles}>
      <MetricTile label={t("runDetail.recall")} value={formatMetric(m?.recall)} delta={deltas?.recall} />
      <MetricTile label={t("runDetail.precision")} value={formatMetric(m?.precision)} delta={deltas?.precision} />
      <MetricTile
        label={t("runDetail.grounding")}
        value={formatMetric(m?.grounding)}
        note={m ? t("runDetail.invalidCitations", { count: m.dropped }) : undefined}
        delta={deltas?.grounding}
      />
      {withPassed && (
        <MetricTile
          label={t("runs.columns.passed")}
          value={m ? t("runs.passedValue", { passed: m.passed, total: m.total }) : formatMetric(null)}
        />
      )}
    </div>
  );
}
