/* Pure rules of one agent column: live states, elapsed time and error text length. */
import type { AgentColumn } from "@devdigest/shared";

/** Longest error text shown in a failed column; the full text is in the trace. */
export const ERROR_MAX_CHARS = 160;

/** Queued or running: the column shows a ticking elapsed time instead of final numbers. */
export function isLive(status: AgentColumn["status"]): boolean {
  return status === "queued" || status === "running";
}

export function truncate(text: string, max: number = ERROR_MAX_CHARS): string {
  return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;
}

/**
 * Elapsed time of a live column.
 * - running: the server's `duration_ms` (time since the executor started it, C2) plus the time since
 *   that value was received (`sinceReadMs`);
 * - queued: the time since the multi-agent run started (`ran_at`), because it has no start of its own.
 * Null when neither is known.
 */
export function elapsedMs(
  column: Pick<AgentColumn, "status" | "duration_ms">,
  ranAt: string,
  sinceReadMs: number,
  nowMs: number,
): number | null {
  if (column.status === "running" && column.duration_ms != null) {
    return column.duration_ms + Math.max(0, sinceReadMs);
  }
  const start = Date.parse(ranAt);
  return Number.isNaN(start) ? null : Math.max(0, nowMs - start);
}
