/* helpers.ts — the recall trend of an agent card, read from the runs the dashboard already has. */
import type { AgentEvalRunSummary } from "@devdigest/shared";

/** A trend needs two points to be a line. */
export const MIN_TREND_POINTS = 2;

/**
 * Recall of the agent's finished runs with a known recall, oldest first. Running and failed runs and
 * runs with `recall: null` are left out: a gap is not 0. Fewer than `MIN_TREND_POINTS` → empty.
 */
export function recallTrend(runs: readonly AgentEvalRunSummary[], agentId: string): number[] {
  const points = runs
    .filter((r) => r.agent_id === agentId && r.status !== "running" && r.status !== "failed")
    .filter((r) => r.metrics?.recall != null)
    .sort((a, b) => Date.parse(a.started_at) - Date.parse(b.started_at))
    .map((r) => r.metrics!.recall as number);
  return points.length >= MIN_TREND_POINTS ? points : [];
}
