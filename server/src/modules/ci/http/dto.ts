import type { CiFile, CiFilesResponse, CiInstallation } from '@devdigest/shared';
import type { GeneratedCiFiles } from '../application/generate-files.js';
import type { Installation } from '../domain/installation.js';
import type { GeneratedFile } from '../domain/types.js';

export function toInstallationDto(i: Installation): CiInstallation {
  return {
    id: i.id,
    agent_id: i.agentId,
    repo: i.repo,
    target_type: i.targetType,
    installed_at: i.installedAt.toISOString(),
    status: i.status,
    workflow_version: i.workflowVersion,
    repo_github_id: i.repoGithubId,
    agent_slug: i.agentSlug,
    pr_url: i.prUrl,
    pr_number: i.prNumber,
    branch: i.branch,
    post_as: i.postAs,
    triggers: i.triggers,
    fail_on: i.failOn as CiInstallation['fail_on'],
    agent_version: i.agentVersion,
    error: i.error,
    last_synced_at: i.lastSyncedAt ? i.lastSyncedAt.toISOString() : null,
  };
}

export const toFileDto = (f: GeneratedFile): CiFile => ({ path: f.path, contents: f.contents, editable: f.editable });

/** The preview shows the runner by size only. */
export function toFilesDto(generated: GeneratedCiFiles): CiFilesResponse {
  return {
    files: generated.files.map(toFileDto),
    runner_files: generated.runnerFiles.map((f) => ({ path: f.path, size_bytes: f.sizeBytes })),
  };
}
