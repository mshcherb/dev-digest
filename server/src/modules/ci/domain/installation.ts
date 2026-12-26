// New for this repo: pure rules about CI installations (replacement, versions, manifest cleanup).
// Domain types only: no shared contracts, no I/O.
import { agentManifestPath } from './constants.js';

export type InstallationStatus = 'pr_open' | 'merged' | 'closed' | 'failed' | 'replaced';
export type InstallationPostAs = 'github_review' | 'pr_comment' | 'none';
export type InstallationTrigger = 'opened' | 'synchronize' | 'reopened';

/** One stored export of an agent into a repository (mirror of `ci_installations`). */
export interface Installation {
  id: string;
  agentId: string;
  repo: string;
  repoGithubId: number;
  targetType: 'gha';
  status: InstallationStatus;
  workflowVersion: number;
  agentSlug: string;
  prUrl: string | null;
  prNumber: number | null;
  branch: string;
  postAs: InstallationPostAs;
  triggers: InstallationTrigger[];
  failOn: string;
  agentVersion: number;
  error: string | null;
  installedAt: Date;
  lastSyncedAt: Date | null;
  /** When the export PR merged (GitHub's `merged_at`); null until a refresh saw it merged, and for older rows. */
  mergedAt: Date | null;
}

/** Statuses whose manifest is (or is about to be) in the repository. */
const LIVE_STATUSES: readonly InstallationStatus[] = ['pr_open', 'merged'];

const isLive = (i: Pick<Installation, 'status'>): boolean => LIVE_STATUSES.includes(i.status);

/** AC-22: workflow version 1 for the first export to a repository, else the highest stored plus 1. */
export function nextWorkflowVersion(existingVersions: readonly number[]): number {
  return existingVersions.length === 0 ? 1 : Math.max(...existingVersions) + 1;
}

/** AC-15: installations of OTHER agents that are pending or merged; a new export would replace them. */
export function conflictingInstallations<T extends Pick<Installation, 'agentId' | 'status'>>(
  installs: readonly T[],
  agentId: string,
): T[] {
  return installs.filter((i) => i.agentId !== agentId && isLive(i));
}

/**
 * AC-27: manifest files the export commit removes, so `.devdigest/agents/` holds exactly one manifest.
 * Only pending or merged installations have a manifest in the repository; the new slug is never removed.
 */
export function manifestPathsToDelete(
  installs: readonly Pick<Installation, 'agentSlug' | 'status'>[],
  newSlug: string,
): string[] {
  const slugs = new Set<string>();
  for (const i of installs) {
    if (isLive(i) && i.agentSlug !== newSlug) slugs.add(i.agentSlug);
  }
  return [...slugs].sort().map(agentManifestPath);
}

/** Used by ingest later: other agents' merged installations become `replaced` once this agent's export merges. */
export function installationsToReplace<T extends Pick<Installation, 'agentId' | 'status'>>(
  installs: readonly T[],
  mergedAgentId: string,
): T[] {
  return installs.filter((i) => i.agentId !== mergedAgentId && i.status === 'merged');
}
