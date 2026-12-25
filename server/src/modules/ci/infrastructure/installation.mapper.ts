// Row ↔ domain mapping of `ci_installations`. Rows made before the CI export lack required fields and map to null.
import type * as t from '../../../db/schema.js';
import {
  type Installation,
  type InstallationPostAs,
  type InstallationStatus,
  type InstallationTrigger,
} from '../domain/installation.js';
import type { NewInstallation } from '../application/ports.js';

type Row = typeof t.ciInstallations.$inferSelect;
type Insert = typeof t.ciInstallations.$inferInsert;

const STATUSES: readonly string[] = ['pr_open', 'merged', 'closed', 'failed', 'replaced'];
const POST_AS: readonly string[] = ['github_review', 'pr_comment', 'none'];
const TRIGGERS: readonly string[] = ['opened', 'synchronize', 'reopened'];

/** `triggers` is jsonb: only a list of known trigger names is accepted, anything else gives null. */
export function readTriggers(value: unknown): InstallationTrigger[] | null {
  if (!Array.isArray(value)) return null;
  if (!value.every((v) => typeof v === 'string' && TRIGGERS.includes(v))) return null;
  return value as InstallationTrigger[];
}

export function toInstallation(row: Row): Installation | null {
  const triggers = readTriggers(row.triggers);
  if (
    row.repoGithubId === null ||
    row.agentSlug === null ||
    row.status === null ||
    !STATUSES.includes(row.status) ||
    row.workflowVersion === null ||
    row.branch === null ||
    row.postAs === null ||
    !POST_AS.includes(row.postAs) ||
    triggers === null ||
    row.failOn === null ||
    row.agentVersion === null ||
    row.targetType !== 'gha'
  ) {
    return null;
  }
  return {
    id: row.id,
    agentId: row.agentId,
    repo: row.repo,
    repoGithubId: row.repoGithubId,
    targetType: 'gha',
    status: row.status as InstallationStatus,
    workflowVersion: row.workflowVersion,
    agentSlug: row.agentSlug,
    prUrl: row.prUrl,
    prNumber: row.prNumber,
    branch: row.branch,
    postAs: row.postAs as InstallationPostAs,
    triggers,
    failOn: row.failOn,
    agentVersion: row.agentVersion,
    error: row.error,
    installedAt: row.installedAt,
    lastSyncedAt: row.lastSyncedAt,
    mergedAt: row.mergedAt,
  };
}

export function toInsert(draft: NewInstallation, workflowVersion: number): Insert {
  return {
    agentId: draft.agentId,
    repo: draft.repo,
    targetType: 'gha',
    repoGithubId: draft.repoGithubId,
    agentSlug: draft.agentSlug,
    status: draft.status,
    workflowVersion,
    prUrl: draft.prUrl,
    prNumber: draft.prNumber,
    branch: draft.branch,
    postAs: draft.postAs,
    triggers: draft.triggers,
    failOn: draft.failOn,
    agentVersion: draft.agentVersion,
    error: draft.error,
  };
}
