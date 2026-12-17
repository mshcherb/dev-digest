/* eval-compare helpers — which selection of runs can be compared (AC-56). Pure. */
import type { AgentEvalRunSummary } from "@devdigest/shared";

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
