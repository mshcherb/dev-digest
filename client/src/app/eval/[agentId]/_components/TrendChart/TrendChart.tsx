/* TrendChart — recall, precision and grounding pass rate over the newest usable runs of one agent, in
   time order (AC-84). A local SVG: the shared LineChart turns a missing value into 0, cuts its axis at
   60 % and has no tooltip. A missing value is a gap, the axis always spans 0–100 %, and a point between
   two gaps stays visible as a marker. The three lines differ by dash and marker shape, and the legend
   names both, so colour is never the only cue (AC-94). Each run is one button: a full-height strip
   around its x, so points that coincide are still reachable and a run with no value at all is too.
   Focus or hover highlights the run's markers and opens a tooltip with its model, prompt version,
   dataset version, cost, trials and the three values (AC-85). Runs whose dataset version changed get
   a mark and a warning (AC-86); the text above a mark gives way to a short one, or to none, when marks
   are close, and the mark keeps its full accessible name. Markers of one run that coincide sit side by
   side (their y stays true). The axis text is drawn at 11 px whatever the width of the chart. The
   tooltip is portalled by `AnchoredPopover`: below the chart when there is room, else beside the
   run's column (never over its own markers), and it adds nothing to the page's scroll height. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { AgentEvalRunSummary } from "@devdigest/shared";
import { AnchoredPopover } from "@/components/anchored-popover";
import { formatDatasetLabel, formatEvalCost, formatMetric, formatVersionLabel } from "@/lib/eval-format";
import { formatDateTimeShort } from "@/lib/format";
import { s } from "./styles";
import { AXIS_TICKS, buildTrend, CHART, planChangeLabels, TREND_METRICS, yOfRatio, type TrendMetric } from "./trend-geometry";

/** Size of the axis and mark text on screen, in px. */
const TEXT_PX = 11;
/** Average width of one character of that text, as a share of its size. */
const CHAR_EM = 0.6;

/**
 * How much the SVG is scaled on screen (width in px / width of the viewBox), so text can be sized in
 * viewBox units that come out at `TEXT_PX`. 1 until the box is measured (no ResizeObserver, no layout).
 */
function useChartScale(box: React.RefObject<HTMLElement | null>): number {
  const [scale, setScale] = React.useState(1);
  React.useEffect(() => {
    const el = box.current;
    if (!el) return;
    const read = (width: number) => {
      if (width > 0) setScale(Math.min(2, Math.max(0.6, width / CHART.width)));
    };
    read(el.getBoundingClientRect().width);
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver((entries) => read(entries[0]?.contentRect.width ?? 0));
    observer.observe(el);
    return () => observer.disconnect();
  }, [box]);
  return scale;
}

type Shape = "circle" | "square" | "triangle";
interface Look {
  color: string;
  dash: string | undefined;
  shape: Shape;
}
/** Colours are theme variables; dash and shape carry the same difference without colour. */
const LOOK: Record<TrendMetric, Look> = {
  recall: { color: "var(--accent)", dash: undefined, shape: "circle" },
  precision: { color: "var(--warn)", dash: "8 4", shape: "square" },
  grounding: { color: "var(--ok)", dash: "2 4", shape: "triangle" },
};

/** A marker centred on (0, 0); the caller places it with a transform. */
function MarkerShape({ shape, color, stroke = "var(--bg-surface)" }: { shape: Shape; color: string; stroke?: string }) {
  const common = { fill: color, stroke, strokeWidth: 1.5 };
  return (
    <>
      {shape === "circle" && <circle r="4.5" {...common} />}
      {shape === "square" && <rect x="-4.5" y="-4.5" width="9" height="9" {...common} />}
      {shape === "triangle" && <polygon points="0,-5 5.5,4.5 -5.5,4.5" {...common} />}
    </>
  );
}

export function TrendChart({ runs: usable, heading }: { runs: readonly AgentEvalRunSummary[]; heading?: string }) {
  const t = useTranslations("eval");
  const tipId = React.useId();
  const trend = React.useMemo(() => buildTrend(usable), [usable]);
  const [hover, setHover] = React.useState<string | null>(null);
  const [focus, setFocus] = React.useState<string | null>(null);
  const anchorRef = React.useRef<HTMLSpanElement | null>(null);
  const stripRef = React.useRef<HTMLSpanElement | null>(null);
  const boxRef = React.useRef<HTMLDivElement | null>(null);
  const scale = useChartScale(boxRef);
  const textUnits = TEXT_PX / scale;
  const changeLabels = React.useMemo(
    () =>
      planChangeLabels(
        trend.datasetChanges,
        { full: t("trend.changeMark"), short: (c) => t("trend.changeShort", { version: c.to.slice(0, 4) }) },
        textUnits * CHAR_EM,
      ),
    [trend.datasetChanges, t, textUnits],
  );

  if (trend.runs.length === 0) return <p style={s.muted}>{t("trend.empty")}</p>;

  const active = hover ?? focus;
  const activeIndex = trend.runs.findIndex((r) => r.id === active);
  const activeRun = activeIndex >= 0 ? trend.runs[activeIndex]! : null;
  const label = (m: TrendMetric) => t(`trend.metric.${m}`);
  const datasets = new Set(trend.runs.map((r) => r.dataset_version)).size;
  const plotBottom = CHART.height - CHART.bottom;
  const pct = (units: number, total: number) => `${(units / total) * 100}%`;

  // With a `heading` the chart is a card: the title on the left, the legend on the right of the same row.
  const legend = (
    <ul style={s.legend} aria-label={t("trend.legendLabel")}>
      {TREND_METRICS.map((m) => (
        <li key={m} style={s.legendItem}>
          <svg width="34" height="12" viewBox="0 0 34 12" aria-hidden="true" focusable="false">
            <line x1="0" x2="34" y1="6" y2="6" stroke={LOOK[m].color} strokeWidth="2" strokeDasharray={LOOK[m].dash} />
            <g transform="translate(17 6)">
              <MarkerShape shape={LOOK[m].shape} color={LOOK[m].color} />
            </g>
          </svg>
          {t(`trend.legend.${m}`)}
        </li>
      ))}
    </ul>
  );
  return (
    <div style={heading ? s.card : s.plain}>
      {heading ? (
        <div style={s.cardHead}>
          <h2 style={s.cardTitle}>{heading}</h2>
          {legend}
        </div>
      ) : null}
      {trend.datasetChanges.length > 0 && <p style={s.warning}>{t("trend.mixedDatasets", { count: datasets })}</p>}
      <div style={s.wrap} ref={boxRef}>
        <svg viewBox={`0 0 ${CHART.width} ${CHART.height}`} style={s.svg} role="group" aria-label={t("trend.chartLabel")}>
          {AXIS_TICKS.map((tick) => (
            <g key={tick}>
              <line x1={CHART.left} x2={CHART.width - CHART.right} y1={yOfRatio(tick / 100)} y2={yOfRatio(tick / 100)} style={s.grid} />
              <text x={CHART.left - 8} y={yOfRatio(tick / 100)} textAnchor="end" dominantBaseline="middle" style={{ ...s.axisText, fontSize: textUnits }}>
                {tick}%
              </text>
            </g>
          ))}
          {changeLabels.map(({ change: c, text }) => (
            <g
              key={c.index}
              role="img"
              aria-label={t("trend.datasetChanged", { from: c.from.slice(0, 8), to: c.to.slice(0, 8) })}
            >
              <line x1={c.x} x2={c.x} y1={CHART.top} y2={plotBottom} style={s.change} />
              {text && (
                <text x={c.x} y={CHART.top - 4} textAnchor="middle" style={{ ...s.changeText, fontSize: textUnits }}>
                  {text}
                </text>
              )}
            </g>
          ))}
          {activeIndex >= 0 && <line x1={trend.columns[activeIndex]} x2={trend.columns[activeIndex]} y1={CHART.top} y2={plotBottom} style={s.guide} />}
          {trend.segments.map((seg, i) => (
            <polyline
              key={i}
              data-metric={seg.metric}
              data-segment=""
              points={seg.points.map((p) => `${p.x},${p.y}`).join(" ")}
              fill="none"
              stroke={LOOK[seg.metric].color}
              strokeWidth={2}
              strokeDasharray={LOOK[seg.metric].dash}
              strokeLinejoin="round"
            />
          ))}
          <g aria-hidden="true">
            {trend.points.map((p) => {
              const on = p.index === activeIndex;
              return (
                <g key={`${p.metric}:${p.index}`} data-marker={p.metric} data-active={on ? "" : undefined} transform={`translate(${p.markerX} ${p.y}) scale(${on ? 1.6 : 1})`}>
                  <MarkerShape shape={LOOK[p.metric].shape} color={LOOK[p.metric].color} stroke={on ? "var(--text-primary)" : undefined} />
                </g>
              );
            })}
          </g>
        </svg>
        {trend.runs.map((run, i) => {
          const area = trend.hitAreas[i]!;
          const time = formatDateTimeShort(run.started_at);
          return (
            <button
              key={run.id}
              type="button"
              data-run={run.id}
              aria-label={t("trend.runLabel", {
                time,
                recall: formatMetric(run.metrics?.recall),
                precision: formatMetric(run.metrics?.precision),
                grounding: formatMetric(run.metrics?.grounding),
              })}
              aria-describedby={active === run.id ? tipId : undefined}
              style={{ ...s.column, left: pct(area.from, CHART.width), width: pct(area.to - area.from, CHART.width) }}
              onMouseEnter={() => setHover(run.id)}
              onMouseLeave={() => setHover(null)}
              onFocus={() => setFocus(run.id)}
              onBlur={() => setFocus(null)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  setHover(null);
                  setFocus(null);
                }
              }}
            />
          );
        })}
        {activeRun && (
          <span
            ref={stripRef}
            aria-hidden="true"
            style={{ ...s.strip, left: pct(trend.hitAreas[activeIndex]!.from, CHART.width), width: pct(trend.hitAreas[activeIndex]!.to - trend.hitAreas[activeIndex]!.from, CHART.width) }}
          />
        )}
        {activeRun && <span ref={anchorRef} aria-hidden="true" style={{ ...s.anchor, left: pct(trend.columns[activeIndex]!, CHART.width), top: pct(plotBottom, CHART.height) }} />}
      </div>
      {!heading && legend}
      {activeRun && (
        <AnchoredPopover key={activeRun.id} id={tipId} role="tooltip" anchorRef={anchorRef} besideRef={stripRef} align="start" style={s.tip}>
          <span style={s.tipHead}>{t("trend.tip.head", { time: formatDateTimeShort(activeRun.started_at) })}</span>
          <TipRow label={t("trend.tip.model")} value={`${activeRun.provider} / ${activeRun.model}`} />
          <TipRow label={t("trend.tip.promptVersion")} value={formatVersionLabel(activeRun.agent_version, activeRun.fingerprint)} />
          <TipRow label={t("trend.tip.datasetVersion")} value={formatDatasetLabel(activeRun.dataset_version, activeRun.case_count)} />
          <TipRow label={t("trend.tip.cost")} value={formatEvalCost(activeRun.cost_usd, activeRun.cost_complete)} />
          <TipRow label={t("trend.tip.trials")} value="1" />
          {TREND_METRICS.map((m) => (
            <TipRow key={m} label={label(m)} value={formatMetric(activeRun.metrics?.[m])} />
          ))}
        </AnchoredPopover>
      )}
    </div>
  );
}

function TipRow({ label, value }: { label: string; value: string }) {
  return (
    <span style={s.tipRow}>
      <span style={s.tipLabel}>{label}</span>
      <span style={s.tipValue}>{value}</span>
    </span>
  );
}
