import type { CiRun, CiRunDetail, Repo } from "@devdigest/shared";
import type { CiRunRange } from "@/lib/hooks/ci";

export const RANGES = ["7d", "30d", "all"] as const satisfies readonly CiRunRange[];
export const DEFAULT_RANGE: CiRunRange = "7d";

/** The automatic refresh period (AC-95, NFR-05). */
export const AUTO_REFRESH_MS = 60_000;

export const SHORT_SHA_LENGTH = 7;

/** Where a PR cell links: the studio PR page, GitHub, or nowhere (AC-63). */
export type PrLink = { href: string; external: boolean };

export function prLink(run: Pick<CiRun, "repo" | "pr_number" | "pr_id">, repos: readonly Repo[] | undefined): PrLink | null {
  if (run.pr_number == null) return null;
  const repo = run.pr_id ? repos?.find((r) => r.full_name === run.repo) : undefined;
  if (repo) return { href: `/repos/${repo.id}/pulls/${run.pr_number}`, external: false };
  // The repository name comes from GitHub; encode each segment so it cannot leave the path.
  const path = run.repo.split("/").map(encodeURIComponent).join("/");
  return { href: `https://github.com/${path}/pull/${run.pr_number}`, external: true };
}

export function shortSha(sha: string): string {
  return sha.slice(0, SHORT_SHA_LENGTH);
}

/** "1.2 s", "3 m 05 s"; null is unknown. */
export function formatDuration(ms: number | null): string | null {
  if (ms == null || ms < 0) return null;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)} s`;
  const total = Math.round(ms / 1000);
  return `${Math.floor(total / 60)} m ${String(total % 60).padStart(2, "0")} s`;
}

/** The three severity counts of a run, or null when the run reports no findings at all (failed). */
export function severityCounts(run: Pick<CiRun, "critical" | "warning" | "suggestion" | "findings_count">) {
  if (run.findings_count == null) return null;
  return [
    { key: "critical", count: run.critical },
    { key: "warning", count: run.warning },
    { key: "suggestion", count: run.suggestion },
  ] as const;
}

/** "src/a.ts:12" or "src/a.ts:12-20". */
export function findingLocation(f: Pick<CiRunDetail["findings"][number], "file" | "start_line" | "end_line">): string {
  return f.end_line > f.start_line ? `${f.file}:${f.start_line}-${f.end_line}` : `${f.file}:${f.start_line}`;
}

export function dependencyEntries(deps: CiRunDetail["dependencies"]): [string, string][] {
  return deps ? Object.entries(deps).sort(([a], [b]) => a.localeCompare(b)) : [];
}
