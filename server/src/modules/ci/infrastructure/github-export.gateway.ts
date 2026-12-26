// New for this repo: the GitHub calls of the export, pinned to the install branch and the default branch.
import type { GitHubClient } from '@devdigest/shared';
import { AppError } from '../../../kernel/errors.js';
import { CI_BRANCH } from '../domain/helpers.js';
import type { RepoRef } from '../domain/types.js';
import type { GitHubExport, RepoInfo } from '../application/ports.js';

export const GITHUB_PERMISSION_MESSAGE =
  'GitHub refused the export. The fine-grained PAT needs: Contents read and write, Pull requests read and write, Workflows read and write, Metadata read';

/** GitHub answers "not available" with 403, 404 or 422 when the token lacks a permission (AC-25). */
function mapError(err: unknown): never {
  const status = (err as { status?: unknown } | null)?.status;
  if (status === 403 || status === 404 || status === 422) {
    throw new AppError('github_permission_missing', GITHUB_PERMISSION_MESSAGE);
  }
  // A missing token (`config_error`, 500, thrown by `container.github()`), a network error or any other failure keeps its own code.
  throw err;
}

export class GitHubExportGateway implements GitHubExport {
  constructor(private readonly clientFor: () => Promise<GitHubClient>) {}

  private async call<T>(work: (client: GitHubClient) => Promise<T>): Promise<T> {
    const client = await this.clientFor();
    try {
      return await work(client);
    } catch (err) {
      return mapError(err);
    }
  }

  repoInfo(repo: RepoRef): Promise<RepoInfo> {
    return this.call((client) => client.getRepository(repo));
  }

  findOpenPr(repo: RepoRef): Promise<{ url: string; number: number } | null> {
    return this.call((client) => client.findOpenPr(repo, CI_BRANCH));
  }

  async commit(input: Parameters<GitHubExport['commit']>[0]): Promise<void> {
    await this.call((client) =>
      client.commitFiles(input.repo, {
        // Never from the caller: the install branch is a constant and the base is the repository default branch.
        branch: CI_BRANCH,
        base: input.defaultBranch,
        message: input.message,
        files: input.files.map((f) => ({ path: f.path, contents: f.contents })),
        deletePaths: [...input.deletePaths],
        // The adapter guard (devdigest/ prefix, not the base) still applies on top of this.
        ...(input.resetToBase ? { resetToBase: true } : {}),
      }),
    );
  }

  openPr(input: Parameters<GitHubExport['openPr']>[0]): Promise<{ url: string; number: number }> {
    return this.call((client) =>
      client.openPullRequest(input.repo, {
        title: input.title,
        head: CI_BRANCH,
        base: input.defaultBranch,
        body: input.body,
      }),
    );
  }
}
