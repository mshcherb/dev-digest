/**
 * An Actions artifact that cannot be returned. Kept free of the Octokit import so
 * the mocks (also used by reviewer-core tests) can throw it.
 */
export type GitHubArtifactProblem = 'too_large' | 'expired' | 'not_found';

export class GitHubArtifactError extends Error {
  constructor(public readonly problem: GitHubArtifactProblem) {
    super(`GitHub artifact is ${problem}`);
    this.name = 'GitHubArtifactError';
  }
}
