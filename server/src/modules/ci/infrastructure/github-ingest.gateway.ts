// GitHub reads of the pull ingest, over the shared `GitHubClient`. Maps GitHub's run metadata to domain runs and
// turns the adapter's artifact problems into a result the use case can branch on.
import type { GitHubClient } from '@devdigest/shared';
import { GitHubArtifactError } from '../../../adapters/github/artifact-error.js';
import type { ArtifactDownload, GitHubIngest, PullState } from '../application/ports.js';
import { GHA_WORKFLOW_PATH } from '../domain/constants.js';
import type { IngestArtifactRef, IngestRun } from '../domain/ingest-rules.js';
import type { RepoRef } from '../domain/types.js';

export class GitHubIngestGateway implements GitHubIngest {
  constructor(private readonly github: () => Promise<GitHubClient>) {}

  async prState(repo: RepoRef, number: number): Promise<PullState> {
    const s = await (await this.github()).getPullRequestState(repo, number);
    return { state: s.state, merged: s.merged, mergedAt: s.mergedAt === null ? null : new Date(s.mergedAt) };
  }

  async listRuns(
    repo: RepoRef,
    perPage: number,
  ): Promise<{ found: false } | { found: true; runs: IngestRun[] }> {
    const res = await (await this.github()).listCompletedWorkflowRuns(repo, GHA_WORKFLOW_PATH, { perPage });
    if (!res.found) return { found: false };
    return {
      found: true,
      runs: res.runs.map((r) => {
        const startedAt = new Date(r.startedAt);
        return { ...r, startedAt: Number.isNaN(startedAt.getTime()) ? new Date(0) : startedAt };
      }),
    };
  }

  async listArtifacts(repo: RepoRef, runId: number): Promise<IngestArtifactRef[]> {
    const list = await (await this.github()).listRunArtifacts(repo, runId);
    return list.map((a) => ({ id: a.id, name: a.name, digest: a.digest, expired: a.expired }));
  }

  async download(repo: RepoRef, artifactId: number, maxBytes: number): Promise<ArtifactDownload> {
    try {
      return { ok: true, bytes: await (await this.github()).downloadArtifactZip(repo, artifactId, { maxBytes }) };
    } catch (err) {
      if (err instanceof GitHubArtifactError) return { ok: false, problem: err.problem };
      throw err;
    }
  }
}
