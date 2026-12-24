/** Estimate of one agent from its last done local runs (pure). */

export interface EstimateRun {
  durationMs: number | null;
  costUsd: number | null;
}

export interface Estimate {
  estDurationMs: number;
  /** Null when none of the runs has a known cost. */
  estCostUsd: number | null;
  runsCounted: number;
}

/** Mean duration over all runs, mean cost over the runs with a known cost; null without runs. */
export function estimateFor(runs: readonly EstimateRun[]): Estimate | null {
  if (runs.length === 0) return null;
  const durations = runs.map((r) => r.durationMs ?? 0);
  const costs = runs.map((r) => r.costUsd).filter((c): c is number => c !== null);
  return {
    estDurationMs: Math.round(durations.reduce((a, b) => a + b, 0) / runs.length),
    estCostUsd: costs.length === 0 ? null : costs.reduce((a, b) => a + b, 0) / costs.length,
    runsCounted: runs.length,
  };
}
