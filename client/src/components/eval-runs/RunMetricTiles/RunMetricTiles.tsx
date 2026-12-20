/* RunMetricTiles — recall, precision and grounding pass rate (with its invalid citations) of one run,
   and optionally passed X/Y, as `MetricTile`s (AC-65, AC-73). One place formats them, so the tab and
   the agent page show the same text for the same run. Y is every case of the run (`metrics.total`),
   not only the scored ones. An unknown ratio reads "n/a", never 0. `deltas` holds the already worded
   change of a metric; `deltaDirections` and `trends` (values oldest first) are opt-in and add an arrow and a
   sparkline to a tile. `colorValues` paints each large value with its tone (the percentage stays printed). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { AgentEvalMetrics } from "@devdigest/shared";
import { formatMetric } from "@/lib/eval-format";
import { metricColor, metricTone } from "@/lib/metric-tone";
import { MetricTile, type DeltaDirection } from "../MetricTile";
import { s } from "./styles";

type TileMetric = "recall" | "precision" | "grounding";

export interface RunMetricTilesProps {
  metrics: AgentEvalMetrics | null;
  withPassed?: boolean;
  deltas?: Partial<Record<TileMetric, string>>;
  deltaDirections?: Partial<Record<TileMetric, DeltaDirection>>;
  trends?: Partial<Record<TileMetric, number[]>>;
  colorValues?: boolean;
}

export function RunMetricTiles({ metrics: m, withPassed = false, deltas, deltaDirections, trends, colorValues = false }: RunMetricTilesProps) {
  const t = useTranslations("eval");
  const extra = (metric: TileMetric) => {
    const data = trends?.[metric];
    return {
      valueColor: colorValues ? metricColor(metricTone(m?.[metric])) : undefined,
      delta: deltas?.[metric],
      deltaDirection: deltaDirections?.[metric],
      trend: data && data.length >= 2 ? { data, color: metricColor(metricTone(m?.[metric])) } : undefined,
    };
  };
  return (
    <div style={s.tiles}>
      <MetricTile label={t("runDetail.recall")} value={formatMetric(m?.recall)} {...extra("recall")} />
      <MetricTile label={t("runDetail.precision")} value={formatMetric(m?.precision)} {...extra("precision")} />
      <MetricTile
        label={t("runDetail.grounding")}
        value={formatMetric(m?.grounding)}
        note={m ? t("runDetail.invalidCitations", { count: m.dropped }) : undefined}
        {...extra("grounding")}
      />
      {withPassed && (
        <MetricTile
          label={t("runs.columns.passed")}
          value={m ? t("runs.passedValue", { passed: m.passed, total: m.total }) : formatMetric(null)}
          valueColor={colorValues && m && m.total > 0 ? metricColor(metricTone(m.passed / m.total)) : undefined}
        />
      )}
    </div>
  );
}
