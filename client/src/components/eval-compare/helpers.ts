/* eval-compare helpers — which selection of runs can be compared (AC-56). Pure. */
import type { AgentEvalDelta, AgentEvalRunSummary } from "@devdigest/shared";
import type { DeltaDirection, DeltaTone } from "@/components/eval-runs";
import { formatCostComparison, formatDeltaPoints, formatMetric, NOT_AVAILABLE, roundPoints } from "@/lib/eval-format";

/** Why Compare is off, or the ordered pair when it is on. The Evals tab shows `compare.selection.<state>`. */
export type ComparableSelection =
  | { state: "ready"; oldId: string; newId: string; agentId: string }
  | { state: "none" | "one" | "too_many" | "not_usable" | "different_agents" };

/** A run the comparison accepts: a full run that ended with at least one scored case (as the server decides). */
export function isUsableRun(run: Pick<AgentEvalRunSummary, "scope" | "status">): boolean {
  return run.scope === "full" && (run.status === "completed" || run.status === "completed_with_errors");
}

/**
 * Exactly two usable runs of one agent enable Compare. The run that started earlier is `oldId`,
 * whatever the order of selection; equal start times keep the selection order. An id that is not in
 * `runs` (the list was refreshed) counts as not usable. Fits `RunTable`'s `selection` props.
 */
export function selectComparable(selection: readonly string[], runs: readonly AgentEvalRunSummary[]): ComparableSelection {
  const ids = [...new Set(selection)];
  if (ids.length === 0) return { state: "none" };
  if (ids.length > 2) return { state: "too_many" };
  const picked = ids.map((id) => runs.find((r) => r.id === id));
  if (picked.some((r) => r === undefined || !isUsableRun(r))) return { state: "not_usable" };
  const chosen = picked as AgentEvalRunSummary[];
  if (chosen.length === 1) return { state: "one" };
  const [a, b] = chosen as [AgentEvalRunSummary, AgentEvalRunSummary];
  if (a.agent_id !== b.agent_id) return { state: "different_agents" };
  const [older, newer] = Date.parse(b.started_at) < Date.parse(a.started_at) ? [b, a] : [a, b];
  return { state: "ready", oldId: older.id, newId: newer.id, agentId: a.agent_id };
}

// ---- Compare dialog: tiles and header ----

export type TileMetric = "recall" | "precision" | "grounding" | "cost";

/** What one tile of the dialog shows. `delta` is already signed text; `direction` is set only for a real change. */
export interface CompareTileView {
  from: string;
  value: string;
  delta: string;
  direction: DeltaDirection | null;
  /** A cost rise is bad, a ratio rise is good. */
  tone: DeltaTone | null;
  /** Message key suffix (`eval.deltaReasons.<reason>`) when the delta is n/a. */
  reason: AgentEvalDelta["reason"];
}

/**
 * Tile of one shared-case metric: old → new, the signed change, its direction and tone. A null delta
 * keeps "n/a" and its reason (never 0); an unknown cost shows its known sums as lower bounds
 * (`formatCostComparison`). The direction is read from what the screen shows (whole points), so
 * "0 pts" is never an arrow up.
 */
export function compareTile(metric: TileMetric, d: AgentEvalDelta): CompareTileView {
  const cells = metric === "cost" ? formatCostComparison(d) : { old: formatMetric(d.old), new: formatMetric(d.new), delta: formatDeltaPoints(d.delta) };
  if (d.delta === null || !Number.isFinite(d.delta)) {
    return { from: cells.old, value: cells.new, delta: NOT_AVAILABLE, direction: null, tone: null, reason: d.reason };
  }
  const moved = metric === "cost" ? Math.sign(d.delta) : Math.sign(roundPoints(d.delta));
  const direction: DeltaDirection = moved > 0 ? "up" : moved < 0 ? "down" : "same";
  const tone: DeltaTone = direction === "same" ? "neutral" : (direction === "up") === (metric !== "cost") ? "good" : "bad";
  return { from: cells.old, value: cells.new, delta: cells.delta, direction, tone, reason: d.reason };
}

/** `ds 3fa9c1d2`, or `ds aaaa → ds bbbb` when the two runs were scored on different dataset versions. */
export function compareDatasetLabel(oldVersion: string, newVersion: string): string {
  const short = (v: string) => `ds ${v.slice(0, 8)}`;
  return oldVersion === newVersion ? short(newVersion) : `${short(oldVersion)} → ${short(newVersion)}`;
}
