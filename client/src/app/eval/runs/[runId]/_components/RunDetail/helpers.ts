/* Pure helpers of the run page. */
import { EMPTY } from "@/lib/format";

/** Run duration: `30 ms`, `1.2 s`, `2m 05s`; null (a running run) → "—". */
export function formatRunDuration(ms: number | null | undefined): string {
  if (ms == null || !Number.isFinite(ms) || ms < 0) return EMPTY;
  if (ms < 1000) return `${Math.round(ms)} ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1).replace(/\.0$/, "")} s`;
  const total = Math.round(ms / 1000);
  return `${Math.floor(total / 60)}m ${String(total % 60).padStart(2, "0")}s`;
}

/** "N of M cases scored" is shown only when some cases are missing from the scores (AC-48). */
export function hasPartialCoverage(scored: number, total: number): boolean {
  return scored < total;
}
