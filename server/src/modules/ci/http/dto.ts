import { Verdict, type CiFile, type CiFilesResponse, type CiInstallation, type CiRun, type CiRunDetail } from '@devdigest/shared';
import type { CiRunDetailRow, CiRunRow } from '../application/ports.js';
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

/** A stored verdict outside the contract is shown as none. */
const verdictOf = (v: string | null): CiRun['verdict'] => {
  const parsed = Verdict.safeParse(v);
  return parsed.success ? parsed.data : null;
};

export function toRunDto(r: CiRunRow): CiRun {
  return {
    id: r.id,
    ci_installation_id: r.ciInstallationId,
    agent_id: r.agentId,
    agent_name: r.agentName,
    agent_version: r.agentVersion,
    repo: r.repo,
    pr_number: r.prNumber,
    pr_id: r.prId,
    pr_title: r.prTitle,
    commit_sha: r.commitSha,
    status: r.status,
    verdict: verdictOf(r.verdict),
    score: r.score,
    blockers: r.blockers,
    critical: r.critical,
    warning: r.warning,
    suggestion: r.suggestion,
    findings_count: r.findingsCount,
    tokens_in: r.tokensIn,
    tokens_out: r.tokensOut,
    cost_usd: r.costUsd,
    duration_ms: r.durationMs,
    ran_at: r.ranAt.toISOString(),
    actions_run_id: r.actionsRunId,
    actions_run_attempt: r.actionsRunAttempt,
    job_url: r.jobUrl,
    runner_version: r.runnerVersion,
    model: r.model,
  };
}

export function toRunDetailDto(r: CiRunDetailRow): CiRunDetail {
  return {
    ...toRunDto(r),
    dependencies: r.dependencies,
    digest_status: r.digestStatus,
    error: r.error,
    findings: r.findings.map((f) => ({
      id: f.id,
      severity: f.severity as CiRunDetail['findings'][number]['severity'],
      category: f.category,
      title: f.title,
      file: f.file,
      start_line: f.startLine,
      end_line: f.endLine,
      confidence: f.confidence,
      rationale: f.rationale,
      suggestion: f.suggestion,
      attribution: {
        run_id: r.id,
        agent_id: r.agentId,
        agent_name: r.agentName,
        agent_version: r.agentVersion,
        source: 'ci',
        multi_run_id: null,
      },
    })),
  };
}
