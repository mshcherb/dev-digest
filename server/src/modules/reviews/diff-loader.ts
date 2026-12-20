import type { ReviewsRuntime } from './runtime.js';
import type { UnifiedDiff } from '@devdigest/shared';
import { parseUnifiedDiff } from '../../adapters/git/diff-parser.js';
import * as schema from '../../db/schema.js';
import type { ReviewRepository, PullRow } from './repository.js';

/** Where a loaded diff came from: the clone's `git diff`, or the stored PR file patches. */
export type DiffSource = 'clone' | 'stored_patches';

/**
 * Load the unified diff for a PR and say where it came from. Prefers a real `git diff
 * base...head`; falls back to assembling a synthetic unified diff from the persisted pr_files
 * patches (so the reviewer works even before a clone completes / in tests). A throwing or empty
 * clone diff counts as "no clone diff".
 */
export async function loadDiffWithSource(
  container: Pick<ReviewsRuntime, 'git'>,
  repo: Pick<ReviewRepository, 'getPrFiles'>,
  workspaceId: string,
  pull: PullRow,
  repoRow: Pick<typeof schema.repos.$inferSelect, 'owner' | 'name'>,
): Promise<{ diff: UnifiedDiff; source: DiffSource }> {
  try {
    const diff = await container.git.diff(
      { owner: repoRow.owner, name: repoRow.name },
      pull.base,
      pull.headSha,
    );
    if (diff.files.length > 0) return { diff, source: 'clone' };
  } catch {
    /* fall through to pr_files reconstruction */
  }
  return { diff: await diffFromPrFiles(repo, pull.id), source: 'stored_patches' };
}

/** The diff a review of this PR sees. Same loader as evals use (`loadDiffWithSource`). */
export async function loadDiff(
  container: Pick<ReviewsRuntime, 'git'>,
  repo: Pick<ReviewRepository, 'getPrFiles'>,
  workspaceId: string,
  pull: PullRow,
  repoRow: Pick<typeof schema.repos.$inferSelect, 'owner' | 'name'>,
): Promise<UnifiedDiff> {
  return (await loadDiffWithSource(container, repo, workspaceId, pull, repoRow)).diff;
}

/** Reconstruct a UnifiedDiff from persisted pr_files patches. */
export async function diffFromPrFiles(repo: Pick<ReviewRepository, 'getPrFiles'>, prId: string): Promise<UnifiedDiff> {
  const files = await repo.getPrFiles(prId);
  const parts: string[] = [];
  for (const f of files) {
    if (!f.patch) continue;
    parts.push(`diff --git a/${f.path} b/${f.path}`);
    parts.push(`--- a/${f.path}`);
    parts.push(`+++ b/${f.path}`);
    parts.push(f.patch);
  }
  return parseUnifiedDiff(parts.join('\n'));
}
