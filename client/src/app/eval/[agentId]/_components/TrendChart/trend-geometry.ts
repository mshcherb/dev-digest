/* trend-geometry.ts — the pure layout of the metric trend (AC-84, AC-86): time order, positions on a
   fixed 0–100 % axis, line segments that break at an unknown value, and the places where the dataset
   version changes. Positions are in the units of the chart's SVG viewBox. */
import type { AgentEvalRunSummary } from "@devdigest/shared";

export const TREND_METRICS = ["recall", "precision", "grounding"] as const;
export type TrendMetric = (typeof TREND_METRICS)[number];

/** The charted slice of a run summary. */
export type TrendRun = Pick<AgentEvalRunSummary, "id" | "started_at" | "dataset_version" | "metrics">;

export const CHART = { width: 900, height: 260, left: 52, right: 20, top: 16, bottom: 16, inset: 14 } as const;
/** Ticks of the percentage axis; 0 and 100 are always among them (AC-84). */
export const AXIS_TICKS = [0, 25, 50, 75, 100] as const;

export interface XY {
  x: number;
  y: number;
}
export interface TrendPoint extends XY {
  metric: TrendMetric;
  /** Index into `runs` (time order, oldest first). */
  index: number;
  ratio: number;
}
export interface TrendSegment {
  metric: TrendMetric;
  points: XY[];
}
export interface DatasetChange {
  /** Between the run at `index - 1` and the run at `index`. */
  index: number;
  x: number;
  from: string;
  to: string;
}
export interface Column {
  /** Contiguous hit area of one run, in viewBox units: no gap and no overlap with its neighbours. */
  from: number;
  to: number;
}
export interface Trend<R extends TrendRun = TrendRun> {
  runs: R[];
  columns: number[];
  hitAreas: Column[];
  points: TrendPoint[];
  segments: TrendSegment[];
  datasetChanges: DatasetChange[];
}

/** y of a ratio on the axis: 0 is the bottom line, 1 the top line; never clamped to the data. */
export function yOfRatio(ratio: number): number {
  const plotHeight = CHART.height - CHART.top - CHART.bottom;
  return CHART.top + (1 - ratio) * plotHeight;
}

export function xOfIndex(index: number, count: number): number {
  const from = CHART.left + CHART.inset;
  const to = CHART.width - CHART.right - CHART.inset;
  return count <= 1 ? (from + to) / 2 : from + (index * (to - from)) / (count - 1);
}

const valueOf = (run: TrendRun, metric: TrendMetric): number | null => {
  const v = run.metrics?.[metric];
  return v == null || !Number.isFinite(v) ? null : v;
};

/** `usable` comes newest first and is capped at the 30 newest; the trend runs oldest to newest. */
export function buildTrend<R extends TrendRun>(usable: readonly R[], limit = 30): Trend<R> {
  const runs = usable
    .slice(0, limit)
    .map((run, order) => ({ run, order, time: Date.parse(run.started_at) }))
    // Same start time: the one that came first in the newest-first list is the newer one.
    .sort((a, b) => (a.time === b.time ? b.order - a.order : a.time - b.time))
    .map((e) => e.run);
  const columns = runs.map((_, i) => xOfIndex(i, runs.length));
  // Each run owns the strip from the middle of its left gap to the middle of its right gap; the first
  // and the last reach the edges of the plot, so every x of the plot belongs to exactly one run.
  const hitAreas = columns.map((x, i) => ({
    from: i === 0 ? CHART.left : (columns[i - 1]! + x) / 2,
    to: i === columns.length - 1 ? CHART.width - CHART.right : (x + columns[i + 1]!) / 2,
  }));

  const points: TrendPoint[] = [];
  const segments: TrendSegment[] = [];
  for (const metric of TREND_METRICS) {
    let current: XY[] = [];
    const close = () => {
      // A lone point has no line; it stays visible as a marker.
      if (current.length >= 2) segments.push({ metric, points: current });
      current = [];
    };
    runs.forEach((run, index) => {
      const ratio = valueOf(run, metric);
      if (ratio == null) return close();
      const p = { x: columns[index]!, y: yOfRatio(ratio) };
      points.push({ metric, index, ratio, ...p });
      current.push(p);
    });
    close();
  }

  const datasetChanges: DatasetChange[] = [];
  for (let i = 1; i < runs.length; i++) {
    const before = runs[i - 1]!.dataset_version;
    const after = runs[i]!.dataset_version;
    if (before !== after) datasetChanges.push({ index: i, x: (columns[i - 1]! + columns[i]!) / 2, from: before, to: after });
  }
  return { runs, columns, hitAreas, points, segments, datasetChanges };
}
