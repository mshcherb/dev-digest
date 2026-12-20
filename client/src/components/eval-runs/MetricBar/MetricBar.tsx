/* MetricBar — a metric as a coloured bar with its percentage (AC-94: the number stays as text, the
   colour and length are a second cue). An unknown value is the text "n/a" with no bar (AC-43). */
import React from "react";
import { formatMetric } from "@/lib/eval-format";
import { metricColor, metricTone } from "@/lib/metric-tone";
import { s } from "./styles";

export function MetricBar({ ratio }: { ratio: number | null | undefined }) {
  const text = formatMetric(ratio);
  if (metricTone(ratio) === "none") return <span style={s.text}>{text}</span>;
  const width = Math.min(1, Math.max(0, ratio as number)) * 100;
  return (
    <span style={s.wrap}>
      <span style={s.track} aria-hidden="true" data-testid="metric-bar">
        <span style={{ ...s.fill, width: `${width}%`, background: metricColor(metricTone(ratio)) }} />
      </span>
      <span style={s.text}>{text}</span>
    </span>
  );
}
