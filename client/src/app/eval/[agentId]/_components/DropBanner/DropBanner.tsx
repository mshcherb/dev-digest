/* DropBanner — says which metric of the latest usable run fell 2 percentage points or more below the
   previous usable run (AC-87). The decision is `metricDrops` (same dataset version, no errors, no
   null value); this component only words it. The drop is written in words ("fell by 5.5 percentage points"), so it
   does not rest on colour (AC-94). Nothing is rendered without a drop. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { AgentEvalRunSummary } from "@devdigest/shared";
import { metricDrops } from "@/lib/eval-delta";
import { formatMetricPrecise } from "@/lib/eval-format";
import { s } from "./styles";

export function DropBanner({ runs }: { runs: readonly AgentEvalRunSummary[] }) {
  const t = useTranslations("eval");
  const drops = metricDrops(runs);
  if (drops.length === 0) return null;
  return (
    <section aria-label={t("drop.heading")} style={s.banner}>
      <strong>{t("drop.heading")}</strong>
      <ul style={s.list}>
        {drops.map((d) => (
          <li key={d.metric}>
            {t("drop.line", {
              metric: t(`trend.metric.${d.metric}`),
              points: (d.tenths / 10).toFixed(1),
              from: formatMetricPrecise(d.from),
              to: formatMetricPrecise(d.to),
            })}
          </li>
        ))}
      </ul>
    </section>
  );
}
