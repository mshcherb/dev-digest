import { cloneUnreadable, repoNotCloned } from '../domain/errors.js';
import { NotFoundError } from '../../../kernel/errors.js';
import { comparePaths } from '../domain/listing.js';
import type { CloneLocator, DocumentSource, RepoLookup, ScannedDocument } from './ports.js';

export interface Discovery {
  root: string;
  /** Every discoverable document, in code-point path order, uncapped. */
  entries: ScannedDocument[];
}

/**
 * Shared step of every use case that reads the clone: repo of the workspace
 * (else `not_found`), clone state (`repo_not_cloned` / `repo_clone_unreadable`),
 * scan, path order. The root is always `clonePathFor(owner/name)` of the
 * workspace's repo row.
 */
export async function discoverDocuments(
  deps: { repos: RepoLookup; clones: CloneLocator; source: DocumentSource },
  workspaceId: string,
  repoId: string,
): Promise<Discovery> {
  const checkout = await deps.repos.getCheckout(workspaceId, repoId);
  if (!checkout) throw new NotFoundError('Repository not found');
  if (checkout.clonePath === null) throw repoNotCloned();
  const root = deps.clones.clonePathFor({ owner: checkout.owner, name: checkout.name });
  const scan = await deps.source.scan(root);
  if (!scan.ok) throw scan.reason === 'missing' ? repoNotCloned() : cloneUnreadable();
  const entries = [...scan.documents].sort((a, b) => comparePaths(a.path, b.path));
  return { root, entries };
}
