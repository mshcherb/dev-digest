// Ported from upstream/lesson-7-lab/multiagents-finish:server/src/modules/ci/helpers.ts
// (only CI_BRANCH and parseRepoSlug; the error comes from kernel/, the DTO/hash helpers are not ported).
import { ValidationError } from '../../../kernel/errors.js';
import type { RepoRef } from './types.js';

/** The branch every export commits to and opens its PR from (AC-20); never configurable. */
export const CI_BRANCH = 'devdigest/ci';

/** Parse an "owner/name" repo string (the `CiExportInput.repo` shape) into a `RepoRef`. */
export function parseRepoSlug(repo: string): RepoRef {
  const parts = repo.split('/');
  const [owner, name] = parts;
  if (parts.length !== 2 || !owner || !name) {
    throw new ValidationError(`Invalid repo "${repo}": expected "owner/name"`);
  }
  return { owner, name };
}
