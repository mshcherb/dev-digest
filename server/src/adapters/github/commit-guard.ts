/**
 * Guard for `commitFiles` with `resetToBase`: the branch is force-updated, so it must be a
 * `devdigest/` branch and never the base. Kept free of the Octokit import so the mocks
 * (also used by reviewer-core tests) can share it.
 */
export const RESET_BRANCH_PREFIX = 'devdigest/';

export class GitHubResetBranchError extends Error {
  constructor(public readonly branch: string) {
    super(`resetToBase is only allowed on a ${RESET_BRANCH_PREFIX} branch other than the base, got "${branch}"`);
    this.name = 'GitHubResetBranchError';
  }
}

export function assertResetBranchAllowed(payload: {
  branch: string;
  base: string;
  resetToBase?: boolean;
}): void {
  if (payload.resetToBase !== true) return;
  if (!payload.branch.startsWith(RESET_BRANCH_PREFIX) || payload.branch === payload.base) {
    throw new GitHubResetBranchError(payload.branch);
  }
}
