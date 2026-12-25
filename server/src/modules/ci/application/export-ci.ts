// New for this repo: installs the CI files into a repository (PR) or returns them as a zip.
import { ValidationError } from '../../../kernel/errors.js';
import { CI_BRANCH, parseRepoSlug } from '../domain/helpers.js';
import {
  conflictingInstallations,
  manifestPathsToDelete,
  type Installation,
  type InstallationPostAs,
  type InstallationTrigger,
} from '../domain/installation.js';
import type { GeneratedFile } from '../domain/types.js';
import { GenerateCiFiles } from './generate-files.js';
import type { ArchiveWriter, GitHubExport, InstallationRepository, Logger } from './ports.js';

export interface ExportInput {
  /** "owner/name" */
  repo: string;
  action: 'open_pr' | 'zip';
  postAs: InstallationPostAs;
  triggers: InstallationTrigger[];
  /** Must be the repository default branch when given; the server resolves it from GitHub. */
  base?: string | undefined;
  workflowOverride?: string | undefined;
  confirmReplace?: boolean | undefined;
}

export type ExportResult =
  | { kind: 'zip'; filename: string; bytes: Uint8Array }
  | { kind: 'pr'; installation: Installation; files: GeneratedFile[]; prUrl: string };

export const COMMIT_MESSAGE = 'Add DevDigest CI review';
export const PR_TITLE = 'Add DevDigest CI review';
const MAX_ERROR_LENGTH = 500;

/** GitHub tokens never belong in a stored error text. */
const TOKEN_PATTERN = /(github_pat_\w+|gh[pousr]_[A-Za-z0-9]{20,})/g;

export function storableError(err: unknown): string {
  const text = err instanceof Error ? err.message : String(err);
  return text.replace(TOKEN_PATTERN, '***').slice(0, MAX_ERROR_LENGTH);
}

/** `devdigest-ci-<repo name>.zip`, with only characters that are safe in a header and a file name. */
export function zipFilename(repo: string): string {
  const { name } = parseRepoSlug(repo);
  return `devdigest-ci-${name.replace(/[^A-Za-z0-9._-]/g, '-')}.zip`;
}

export class ExportCi {
  constructor(
    private readonly deps: {
      generate: GenerateCiFiles;
      zip: ArchiveWriter;
      github: GitHubExport;
      installations: InstallationRepository;
      logger: Logger;
    },
  ) {}

  async execute(workspaceId: string, agentId: string, input: ExportInput): Promise<ExportResult> {
    const { generate, zip, github, installations, logger } = this.deps;
    // The same generation and the same validation for preview, zip and PR (AC-17, AC-24).
    const generated = await generate.execute(workspaceId, agentId, {
      repo: input.repo,
      triggers: input.triggers,
      postAs: input.postAs,
      workflowOverride: input.workflowOverride,
    });
    const all = [...generated.files, ...generated.runnerFiles].map((f) => ({ path: f.path, contents: f.contents }));

    if (input.action === 'zip') {
      // AC-24: no repository, no GitHub write.
      return { kind: 'zip', filename: zipFilename(input.repo), bytes: zip.zip(all) };
    }

    const repo = parseRepoSlug(input.repo);
    // AC-15: replacing another agent needs the user's confirmation; checked before any GitHub call.
    const existing = await installations.listByRepo(workspaceId, input.repo);
    if (conflictingInstallations(existing, agentId).length > 0 && input.confirmReplace !== true) {
      throw new ValidationError('confirm_replace required');
    }

    // Errors up to and including the commit store nothing (AC-26).
    const info = await github.repoInfo(repo);
    if (input.base !== undefined && input.base !== info.defaultBranch) {
      throw new ValidationError(`base must be the repository default branch "${info.defaultBranch}"`);
    }
    const openPr = await github.findOpenPr(repo);
    await github.commit({
      repo,
      defaultBranch: info.defaultBranch,
      message: COMMIT_MESSAGE,
      files: all,
      deletePaths: manifestPathsToDelete(existing, generated.slug),
      // AC-96: a branch without an open PR restarts from the base; with one (AC-21) it only gets a new commit.
      resetToBase: openPr === null,
    });

    const draft = {
      agentId,
      repo: input.repo,
      repoGithubId: info.githubId,
      agentSlug: generated.slug,
      branch: CI_BRANCH,
      postAs: input.postAs,
      triggers: input.triggers,
      failOn: generated.agent.ci_fail_on,
      agentVersion: generated.agent.version,
    };

    let pr: { url: string; number: number };
    try {
      pr =
        openPr ??
        (await github.openPr({
          repo,
          defaultBranch: info.defaultBranch,
          title: PR_TITLE,
          body: 'Adds the DevDigest review agent: its manifest, skills and the bundled runner, and a GitHub Actions workflow.',
        }));
    } catch (err) {
      // AC-97: the commit is on GitHub, so the attempt is recorded and can be retried.
      try {
        await installations.create(workspaceId, {
          ...draft,
          status: 'failed',
          prUrl: null,
          prNumber: null,
          error: storableError(err),
        });
      } catch (storeErr) {
        logger.error({ repo: input.repo, err: storableError(storeErr) }, 'ci export: could not record the failed installation');
      }
      throw err;
    }

    const installation = await installations.create(workspaceId, {
      ...draft,
      status: 'pr_open',
      prUrl: pr.url,
      prNumber: pr.number,
      error: null,
    });
    // NFR-08: ids and the PR URL only; no token, no file text.
    logger.info(
      { agentId, repo: input.repo, prUrl: pr.url, workflowVersion: installation.workflowVersion },
      'ci export',
    );
    return { kind: 'pr', installation, files: generated.files, prUrl: pr.url };
  }
}
