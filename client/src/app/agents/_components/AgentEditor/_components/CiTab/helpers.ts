import type { CiFailOn, CiInstallation, CiRun } from "@devdigest/shared";

/** Newest first: install time, then workflow version. */
export function newestFirst(installations: readonly CiInstallation[]): CiInstallation[] {
  return [...installations].sort(
    (a, b) => Date.parse(b.installed_at) - Date.parse(a.installed_at) || b.workflow_version - a.workflow_version,
  );
}

/** The latest installation of each repository (the one the row shows). */
export function latestPerRepo(installations: readonly CiInstallation[]): CiInstallation[] {
  const seen = new Set<string>();
  return newestFirst(installations).filter((i) => {
    if (seen.has(i.repo)) return false;
    seen.add(i.repo);
    return true;
  });
}

/** Repositories where the agent's latest installation is merged ("Active in N repos", AC-65). */
export function activeRepoCount(installations: readonly CiInstallation[]): number {
  return latestPerRepo(installations).filter((i) => i.status === "merged").length;
}

/** The exported fail-on value when it differs from the agent's current one (AC-68), else null. */
export function failOnDrift(installation: CiInstallation, current: CiFailOn): CiFailOn | null {
  return installation.fail_on !== current ? installation.fail_on : null;
}

/** How many CI runs the CI tab lists (AC-69). */
export const RECENT_RUNS = 10;

/** The newest run per repository of a page; rows arrive newest first (AC-65). */
export function lastRunByRepo(rows: readonly CiRun[]): Map<string, CiRun> {
  const out = new Map<string, CiRun>();
  for (const r of rows) if (!out.has(r.repo)) out.set(r.repo, r);
  return out;
}
