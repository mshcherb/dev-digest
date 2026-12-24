/* Pure rules of the results header: the wall time shown and the whole seconds. */
import type { MultiAgentRun } from "@devdigest/shared";

/** The run is still in progress (the header counts the time since the start). */
export function isRunning(run: Pick<MultiAgentRun, "status">): boolean {
  return run.status === "running";
}

/**
 * Wall time of the run: the time since `ran_at` while it runs, else the stored total.
 * Null when the server has no total yet (for example, every column ended but `finished_at` is unset).
 */
export function headerDurationMs(
  run: Pick<MultiAgentRun, "status" | "ran_at" | "total_duration_ms">,
  nowMs: number,
): number | null {
  if (isRunning(run)) {
    const start = Date.parse(run.ran_at);
    return Number.isNaN(start) ? null : Math.max(0, nowMs - start);
  }
  return run.total_duration_ms;
}

/** Whole seconds for "<s>s" in the header; null stays null. */
export function wholeSeconds(ms: number | null): number | null {
  return ms == null ? null : Math.max(0, Math.round(ms / 1000));
}
