/* Pure rules of Configure run: estimate captions, the total estimate with at most 4 agents at once,
   the run button label and the PR choice. No React. */
import type { AgentRunEstimate, PrMeta } from "@devdigest/shared";
import { isOverLimit } from "@/lib/agent-selection";

/** The server runs at most this many agents of one request at the same time. */
export const PARALLEL_CAP = 4;

export type Caption =
  | { kind: "estimate"; seconds: number; costUsd: number | null }
  | { kind: "noHistory" }
  | { kind: "unavailable" };

/** What an agent card says about its estimate. `unavailable` = the estimates request failed (AC-58). */
export function captionFor(estimate: AgentRunEstimate | undefined, unavailable: boolean): Caption {
  if (unavailable) return { kind: "unavailable" };
  if (!estimate) return { kind: "noHistory" };
  return { kind: "estimate", seconds: toSeconds(estimate.est_duration_ms), costUsd: estimate.est_cost_usd };
}

export function toSeconds(ms: number): number {
  return Math.max(0, Math.round(ms / 1000));
}

export interface TotalEstimate {
  durationMs: number;
  /** Sum of the known costs; null when no selected agent has a known cost. */
  costUsd: number | null;
  /** Selected agents without any counted run: not part of the time or cost. */
  withoutHistory: number;
  /** Agents with history whose cost is unknown: not part of the cost. */
  costUnknown: number;
}

/**
 * Wall time of the selected agents in list order with at most `cap` at once: each agent starts on the
 * worker that frees up first, the total is the moment the last one ends. Agents without an estimate
 * are counted in `withoutHistory` and left out.
 */
export function totalEstimate(
  estimates: ReadonlyArray<AgentRunEstimate | undefined>,
  cap: number = PARALLEL_CAP,
): TotalEstimate {
  const workers: number[] = Array.from({ length: Math.max(1, cap) }, () => 0);
  let costUsd: number | null = null;
  let withoutHistory = 0;
  let costUnknown = 0;
  for (const est of estimates) {
    if (!est) {
      withoutHistory += 1;
      continue;
    }
    // The worker that is free earliest takes the next agent.
    let first = 0;
    for (let i = 1; i < workers.length; i++) if (workers[i]! < workers[first]!) first = i;
    workers[first] = workers[first]! + est.est_duration_ms;
    if (est.est_cost_usd == null) costUnknown += 1;
    else costUsd = (costUsd ?? 0) + est.est_cost_usd;
  }
  return { durationMs: Math.max(...workers), costUsd, withoutHistory, costUnknown };
}

export type RunLabel = { kind: "select" } | { kind: "one" } | { kind: "many"; count: number };

/** The run button always starts a multi-agent run; only its label depends on the count. */
export function runLabel(count: number): RunLabel {
  if (count <= 0) return { kind: "select" };
  if (count === 1) return { kind: "one" };
  return { kind: "many", count };
}

/** Whether the run can start: a PR, 1 to 8 agents, and no request already running. */
export function canRun(prId: string | null, count: number, pending: boolean): boolean {
  return !!prId && count >= 1 && !isOverLimit(count) && !pending;
}

/** PRs that can be picked: known id, not stale (AC-31). */
export function pickablePulls(pulls: readonly PrMeta[] | undefined): Array<PrMeta & { id: string }> {
  return (pulls ?? []).filter((p): p is PrMeta & { id: string } => !!p.id && p.status !== "stale");
}
