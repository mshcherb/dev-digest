/* useMetricChanges — the worded change of recall, precision and grounding between the two latest usable
   runs (or the reason for none) and their sparkline series, in the shape `RunMetricTiles` takes. The agent
   eval page and the agent's Evals tab read the same text for the same list of runs. */
"use client";

import { useTranslations } from "next-intl";
import type { AgentEvalRunList } from "@devdigest/shared";
import { metricDelta, metricSeries, type DeltaMetric } from "@/lib/eval-delta";
import { formatDeltaPoints } from "@/lib/eval-format";
import type { DeltaDirection } from "../MetricTile";

const DELTA_METRICS = ["recall", "precision", "grounding"] as const satisfies readonly DeltaMetric[];

export interface MetricChanges {
  deltas: Partial<Record<DeltaMetric, string>>;
  directions: Partial<Record<DeltaMetric, DeltaDirection>>;
  trends: Partial<Record<DeltaMetric, number[]>>;
}

export function useMetricChanges(list: Pick<AgentEvalRunList, "usable"> | undefined): MetricChanges {
  const t = useTranslations("eval");
  const out: MetricChanges = { deltas: {}, directions: {}, trends: {} };
  if (!list || list.usable.length === 0) return out;
  for (const metric of DELTA_METRICS) {
    const d = metricDelta(metric, list.usable);
    if (d.kind === "delta") out.directions[metric] = d.direction;
    out.deltas[metric] =
      d.kind === "delta"
        ? t(`agentPage.delta.${d.direction}`, { points: formatDeltaPoints(d.value) })
        : t(`agentPage.noDelta.${d.reason}`);
    out.trends[metric] = metricSeries(metric, list.usable);
  }
  return out;
}
