/* eval-delta.ts — the change of a metric between the two latest usable runs of an agent (AC-73), or
   the reason why none is shown. Pure. The tiles of the agent's eval page use it, and so will the
   regression banner (`metricDrops`). The reason names are those of the shared contract (`metric_null`) and of the
   comparison warnings (`dataset_differs`, `old_has_errors`, `new_has_errors`); `no_previous_run` is
   the one case only a list of runs can have. An unknown value is never turned into 0: a real change
   of zero is a delta, a missing one is a reason. */
import type { AgentEvalMetrics, AgentEvalRunSummary } from "@devdigest/shared";
import { roundPoints } from "./eval-format";

export type DeltaMetric = "recall" | "precision" | "grounding";

export type NoDeltaReason = "no_previous_run" | "dataset_differs" | "old_has_errors" | "new_has_errors" | "metric_null";

export type MetricDelta =
  /** `value` = new − old as a ratio; `direction` is read from the whole percentage points the screen shows. */
  | { kind: "delta"; value: number; direction: "up" | "down" | "same" }
  | { kind: "none"; reason: NoDeltaReason };

type RunForDelta = Pick<AgentEvalRunSummary, "dataset_version" | "status" | "metrics">;

const hasErrors = (run: RunForDelta): boolean => (run.metrics?.errors ?? 0) > 0 || run.status === "completed_with_errors";

/**
 * Delta of `metric` from `usable[1]` (previous) to `usable[0]` (latest); `usable` is newest first, as
 * the server sends it. Reasons are checked in a fixed order: no previous run, dataset version,
 * errors (the latest run first), then a null value.
 */
export function metricDelta(metric: DeltaMetric, usable: readonly RunForDelta[]): MetricDelta {
  const latest = usable[0];
  const previous = usable[1];
  if (!latest || !previous) return { kind: "none", reason: "no_previous_run" };
  if (latest.dataset_version !== previous.dataset_version) return { kind: "none", reason: "dataset_differs" };
  if (hasErrors(latest)) return { kind: "none", reason: "new_has_errors" };
  if (hasErrors(previous)) return { kind: "none", reason: "old_has_errors" };
  const now = ratioOf(latest.metrics, metric);
  const before = ratioOf(previous.metrics, metric);
  if (now === null || before === null) return { kind: "none", reason: "metric_null" };
  // Same rounding as the server's comparison: no float noise like 0.20000000000000007.
  const value = Math.round((now - before) * 1e9) / 1e9;
  const points = roundPoints(value);
  return { kind: "delta", value, direction: points > 0 ? "up" : points < 0 ? "down" : "same" };
}

function ratioOf(metrics: AgentEvalMetrics | null, metric: DeltaMetric): number | null {
  const v = metrics?.[metric];
  return v == null || !Number.isFinite(v) ? null : v;
}

/** AC-87: the drop that raises the banner, in tenths of a percentage point (2.0 pts). */
export const DROP_THRESHOLD_TENTHS = 20;

export interface MetricDrop {
  metric: DeltaMetric;
  /** Whole tenths of a percentage point, rounded down: 1.96 pts is 19, never 20. */
  tenths: number;
  from: number;
  to: number;
}

/**
 * Metrics of the latest usable run that are at least 2 percentage points below the previous one
 * (AC-87). The conditions of `metricDelta` apply (same dataset version, no errors, no null). The
 * comparison is on integer tenths of a point, rounded down, so float noise (0.8 − 0.781) cannot
 * decide it and 1.96 points does not become 2.
 */
export function metricDrops(usable: readonly RunForDelta[]): MetricDrop[] {
  const drops: MetricDrop[] = [];
  for (const metric of ["recall", "precision", "grounding"] as const satisfies readonly DeltaMetric[]) {
    const d = metricDelta(metric, usable);
    if (d.kind !== "delta") continue;
    // `d.value` is already rounded to 1e-9, so this is an exact integer count of 1e-9 units.
    const tenths = Math.floor(Math.round(-d.value * 1e9) / 1e6);
    if (tenths < DROP_THRESHOLD_TENTHS) continue;
    const to = ratioOf(usable[0]!.metrics, metric)!;
    const from = ratioOf(usable[1]!.metrics, metric)!;
    drops.push({ metric, tenths, from, to });
  }
  return drops;
}

/** A line needs two points. */
export const MIN_SERIES_POINTS = 2;

/**
 * The known values of `metric` over the usable runs, oldest first (`usable` is newest first), for a
 * sparkline. A run without a value is left out: a gap is not 0. Fewer than two points → empty.
 */
export function metricSeries(metric: DeltaMetric, usable: readonly RunForDelta[]): number[] {
  const points: number[] = [];
  for (const run of usable) {
    const v = ratioOf(run.metrics, metric);
    if (v !== null) points.push(v);
  }
  return points.length >= MIN_SERIES_POINTS ? points.reverse() : [];
}
