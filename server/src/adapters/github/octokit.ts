import { Octokit } from 'octokit';
import type {
  GitHubClient,
  RepoRef,
  PrMeta,
  PrDetail,
  PrStatus,
  GitHubReviewPayload,
  CreateReviewCommentInput,
  PrReviewComment,
  OpenPrPayload,
  CommitFilesPayload,
  IssueMeta,
  FilePullHistory,
  RepoInfo,
  WorkflowRun,
  WorkflowArtifact,
  PullRequestState,
} from '@devdigest/shared';
import { withRetry, withTimeout } from '../../platform/resilience.js';
import { buildPathHistoryQuery, parsePathHistory } from './path-history-query.js';
import { GitHubFileError, MAX_FILE_BYTES } from './file-error.js';
import { GitHubArtifactError } from './artifact-error.js';
import { assertResetBranchAllowed } from './commit-guard.js';

const TIMEOUT = 30_000;
const API_BASE = 'https://api.github.com';
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

function mapStatus(state: string, merged: boolean | undefined): PrStatus {
  if (merged) return 'merged';
  if (state === 'closed') return 'closed';
  return 'open';
}

/**
 * GitHubClient over Octokit REST — thin. PAT auth (fine-grained).
 * Reads PR list/detail/files/commits/issue; posts reviews; opens PRs.
 */
export class OctokitGitHubClient implements GitHubClient {
  private octokit: Octokit;
  /** Same auth, but no retry and no throttle plugin: one request per call (see fetchIssueOnce). */
  private onceOctokit: Octokit;

  private token: string;
  private fetchImpl: typeof fetch | undefined;

  constructor(token: string, opts: { fetch?: typeof fetch } = {}) {
    this.token = token;
    this.fetchImpl = opts.fetch;
    this.octokit = new Octokit({
      auth: token,
      ...(opts.fetch ? { request: { fetch: opts.fetch } } : {}),
    });
    this.onceOctokit = new Octokit({
      auth: token,
      retry: { enabled: false },
      throttle: { enabled: false },
      ...(opts.fetch ? { request: { fetch: opts.fetch } } : {}),
    });
  }

  async listPullRequests(repo: RepoRef): Promise<PrMeta[]> {
    return withRetry(() =>
      withTimeout(
        (async () => {
          // Fetch open + recently merged/closed (most-recently-updated first) so
          // the list shows which PRs are merged vs still open — not just open.
          const res = await this.octokit.rest.pulls.list({
            owner: repo.owner,
            repo: repo.name,
            state: 'all',
            sort: 'updated',
            direction: 'desc',
            per_page: 50,
          });
          return res.data.map((pr) => ({
            number: pr.number,
            title: pr.title,
            author: pr.user?.login ?? 'unknown',
            branch: pr.head.ref,
            base: pr.base.ref,
            head_sha: pr.head.sha,
            additions: 0,
            deletions: 0,
            files_count: 0, // not present on the list payload; populated by getPullRequest
            status: mapStatus(pr.state, Boolean(pr.merged_at)) as PrStatus,
            opened_at: pr.created_at,
            updated_at: pr.updated_at,
          }));
        })(),
        TIMEOUT,
      ),
    );
  }

  async getPullRequest(repo: RepoRef, n: number): Promise<PrDetail> {
    return withRetry(() =>
      withTimeout(
        (async () => {
          const { data: pr } = await this.octokit.rest.pulls.get({
            owner: repo.owner,
            repo: repo.name,
            pull_number: n,
          });
          const { data: files } = await this.octokit.rest.pulls.listFiles({
            owner: repo.owner,
            repo: repo.name,
            pull_number: n,
            per_page: 100,
          });
          const { data: commits } = await this.octokit.rest.pulls.listCommits({
            owner: repo.owner,
            repo: repo.name,
            pull_number: n,
            per_page: 100,
          });
          const linkedIssue = await this.resolveLinkedIssue(repo, pr.body ?? '');
          return {
            number: pr.number,
            title: pr.title,
            author: pr.user?.login ?? 'unknown',
            branch: pr.head.ref,
            base: pr.base.ref,
            head_sha: pr.head.sha,
            additions: pr.additions,
            deletions: pr.deletions,
            files_count: pr.changed_files,
            status: mapStatus(pr.state, Boolean(pr.merged_at)) as PrStatus,
            opened_at: pr.created_at,
            updated_at: pr.updated_at,
            body: pr.body,
            files: files.map((f) => ({
              path: f.filename,
              additions: f.additions,
              deletions: f.deletions,
              patch: f.patch,
            })),
            commits: commits.map((c) => ({
              sha: c.sha,
              message: c.commit.message,
              author: c.commit.author?.name ?? c.author?.login ?? 'unknown',
              committed_at: c.commit.author?.date,
            })),
            linked_issue: linkedIssue,
          };
        })(),
        TIMEOUT,
      ),
    );
  }

  /** linked issue via regex on PR body (#123 / closes #123). */
  private async resolveLinkedIssue(repo: RepoRef, body: string): Promise<IssueMeta | undefined> {
    const m = body.match(/(?:closes|fixes|resolves)?\s*#(\d+)/i);
    if (!m?.[1]) return undefined;
    try {
      return await this.getIssue(repo, Number(m[1]));
    } catch {
      return undefined;
    }
  }

  async postReview(
    repo: RepoRef,
    n: number,
    review: GitHubReviewPayload,
  ): Promise<{ id: string }> {
    return withRetry(() =>
      withTimeout(
        (async () => {
          const res = await this.octokit.rest.pulls.createReview({
            owner: repo.owner,
            repo: repo.name,
            pull_number: n,
            body: review.body,
            event: review.event,
            comments: review.comments?.map((c) => ({
              path: c.path,
              line: c.line,
              body: c.body,
            })),
          });
          return { id: String(res.data.id) };
        })(),
        TIMEOUT,
      ),
    );
  }

  /** Shape an Octokit review-comment payload into our DTO. */
  private mapReviewComment(c: {
    id: number;
    path: string;
    line?: number | null;
    original_line?: number | null;
    side?: string | null;
    body: string;
    user: { login: string } | null;
    created_at: string;
    html_url: string;
    in_reply_to_id?: number;
  }): PrReviewComment {
    return {
      id: c.id,
      path: c.path,
      line: c.line ?? null,
      original_line: c.original_line ?? null,
      side: c.side === 'LEFT' ? 'LEFT' : 'RIGHT',
      body: c.body,
      user: c.user?.login ?? 'unknown',
      created_at: c.created_at,
      html_url: c.html_url,
      in_reply_to_id: c.in_reply_to_id ?? null,
      // GitHub drops `line` when the comment can no longer be placed on the diff.
      is_outdated: c.line == null,
    };
  }

  async listReviewComments(repo: RepoRef, n: number): Promise<PrReviewComment[]> {
    return withRetry(() =>
      withTimeout(
        (async () => {
          const res = await this.octokit.rest.pulls.listReviewComments({
            owner: repo.owner,
            repo: repo.name,
            pull_number: n,
            per_page: 100,
          });
          return res.data.map((c) => this.mapReviewComment(c));
        })(),
        TIMEOUT,
      ),
    );
  }

  async createReviewComment(
    repo: RepoRef,
    n: number,
    input: CreateReviewCommentInput,
  ): Promise<PrReviewComment> {
    return withRetry(() =>
      withTimeout(
        (async () => {
          if (input.inReplyTo != null) {
            const res = await this.octokit.rest.pulls.createReplyForReviewComment({
              owner: repo.owner,
              repo: repo.name,
              pull_number: n,
              comment_id: input.inReplyTo,
              body: input.body,
            });
            return this.mapReviewComment(res.data);
          }
          const res = await this.octokit.rest.pulls.createReviewComment({
            owner: repo.owner,
            repo: repo.name,
            pull_number: n,
            commit_id: input.commitId,
            path: input.path,
            line: input.line,
            side: input.side ?? 'RIGHT',
            body: input.body,
          });
          return this.mapReviewComment(res.data);
        })(),
        TIMEOUT,
      ),
    );
  }

  async openPullRequest(repo: RepoRef, payload: OpenPrPayload): Promise<{ url: string; number: number }> {
    return withRetry(() =>
      withTimeout(
        (async () => {
          const res = await this.octokit.rest.pulls.create({
            owner: repo.owner,
            repo: repo.name,
            title: payload.title,
            head: payload.head,
            base: payload.base,
            body: payload.body,
          });
          return { url: res.data.html_url, number: res.data.number };
        })(),
        TIMEOUT,
      ),
    );
  }

  async commitFiles(
    repo: RepoRef,
    payload: CommitFilesPayload,
  ): Promise<{ branch: string }> {
    assertResetBranchAllowed(payload);
    return withRetry(() =>
      withTimeout(
        (async () => {
          const owner = repo.owner;
          const name = repo.name;
          const g = this.octokit.rest.git;

          // Parent commit: the target branch if it already exists, else the base.
          // `resetToBase` always starts from the base head (the branch is then force-updated).
          let branchExists = false;
          let branchSha = '';
          try {
            const ref = await g.getRef({ owner, repo: name, ref: `heads/${payload.branch}` });
            branchSha = ref.data.object.sha;
            branchExists = true;
          } catch {
            branchExists = false;
          }
          let parentSha: string;
          if (branchExists && !payload.resetToBase) {
            parentSha = branchSha;
          } else {
            const baseRef = await g.getRef({ owner, repo: name, ref: `heads/${payload.base}` });
            parentSha = baseRef.data.object.sha;
          }

          // New tree layered on the parent's tree (so unrelated files are kept).
          const parentCommit = await g.getCommit({ owner, repo: name, commit_sha: parentSha });
          const tree = await g.createTree({
            owner,
            repo: name,
            base_tree: parentCommit.data.tree.sha,
            tree: [
              ...payload.files.map((f) => ({
                path: f.path,
                mode: '100644' as const,
                type: 'blob' as const,
                content: f.contents,
              })),
              // sha: null removes the path from the tree.
              ...(payload.deletePaths ?? []).map((path) => ({
                path,
                mode: '100644' as const,
                type: 'blob' as const,
                sha: null,
              })),
            ],
          });

          const commit = await g.createCommit({
            owner,
            repo: name,
            message: payload.message,
            tree: tree.data.sha,
            parents: [parentSha],
          });

          if (branchExists) {
            await g.updateRef({
              owner,
              repo: name,
              ref: `heads/${payload.branch}`,
              sha: commit.data.sha,
              force: true,
            });
          } else {
            await g.createRef({
              owner,
              repo: name,
              ref: `refs/heads/${payload.branch}`,
              sha: commit.data.sha,
            });
          }
          return { branch: payload.branch };
        })(),
        TIMEOUT,
      ),
    );
  }

  async findOpenPr(repo: RepoRef, branch: string): Promise<{ url: string; number: number } | null> {
    return withRetry(() =>
      withTimeout(
        (async () => {
          const res = await this.octokit.rest.pulls.list({
            owner: repo.owner,
            repo: repo.name,
            state: 'open',
            head: `${repo.owner}:${branch}`,
            per_page: 1,
          });
          const pr = res.data[0];
          return pr ? { url: pr.html_url, number: pr.number } : null;
        })(),
        TIMEOUT,
      ),
    );
  }

  async getIssue(repo: RepoRef, n: number): Promise<IssueMeta> {
    const res = await withRetry(() =>
      withTimeout(
        this.octokit.rest.issues.get({ owner: repo.owner, repo: repo.name, issue_number: n }),
        TIMEOUT,
      ),
    );
    return {
      number: res.data.number,
      title: res.data.title,
      body: res.data.body,
      state: res.data.state,
    };
  }

  async fetchIssueOnce(repo: RepoRef, n: number, opts: { signal: AbortSignal }): Promise<IssueMeta> {
    const res = await this.onceOctokit.rest.issues.get({
      owner: repo.owner,
      repo: repo.name,
      issue_number: n,
      request: { signal: opts.signal },
    });
    return {
      number: res.data.number,
      title: res.data.title,
      body: res.data.body,
      state: res.data.state,
    };
  }

  async listPullsTouchingFiles(
    repo: RepoRef,
    ref: string,
    paths: string[],
    perFile: number,
  ): Promise<FilePullHistory[]> {
    if (paths.length === 0) return [];
    const { query, variables } = buildPathHistoryQuery(paths, perFile);
    const data = await withRetry(() =>
      withTimeout(
        this.octokit.graphql(query, {
          ...variables,
          owner: repo.owner,
          name: repo.name,
          ref: `refs/heads/${ref}`,
        }),
        TIMEOUT,
      ),
    );
    return parsePathHistory(data, paths);
  }

  async getFileAtRef(
    repo: RepoRef,
    path: string,
    ref: string,
  ): Promise<{ content: string; size: number } | null> {
    let data;
    try {
      const res = await withRetry(() =>
        withTimeout(
          this.octokit.rest.repos.getContent({ owner: repo.owner, repo: repo.name, path, ref }),
          TIMEOUT,
        ),
      );
      data = res.data;
    } catch (err) {
      if ((err as { status?: number }).status === 404) return null;
      throw err;
    }
    // A directory comes back as an array; symlinks and submodules have their own type.
    if (Array.isArray(data) || data.type !== 'file') throw new GitHubFileError('unsupported');
    if (data.size > MAX_FILE_BYTES) throw new GitHubFileError('too_large');
    const content = Buffer.from(data.content, 'base64').toString('utf8');
    if (content.includes('\0')) throw new GitHubFileError('unsupported');
    return { content, size: data.size };
  }

  async getRepository(repo: RepoRef): Promise<RepoInfo> {
    const res = await withTimeout(
      this.onceOctokit.rest.repos.get({ owner: repo.owner, repo: repo.name }),
      TIMEOUT,
    );
    return { githubId: res.data.id, defaultBranch: res.data.default_branch };
  }

  async listCompletedWorkflowRuns(
    repo: RepoRef,
    workflowFile: string,
    opts: { perPage: number },
  ): Promise<{ found: false } | { found: true; runs: WorkflowRun[] }> {
    let data;
    try {
      const res = await withTimeout(
        this.onceOctokit.rest.actions.listWorkflowRuns({
          owner: repo.owner,
          repo: repo.name,
          workflow_id: workflowFile,
          status: 'completed',
          per_page: opts.perPage,
        }),
        TIMEOUT,
      );
      data = res.data;
    } catch (err) {
      if ((err as { status?: number }).status === 404) return { found: false };
      throw err;
    }
    return {
      found: true,
      runs: data.workflow_runs.map((r) => ({
        id: r.id,
        attempt: r.run_attempt ?? 1,
        event: r.event,
        path: r.path,
        headSha: r.head_sha,
        conclusion: r.conclusion ?? null,
        startedAt: r.run_started_at ?? r.created_at,
        htmlUrl: r.html_url,
        repositoryId: r.repository.id,
        headRepositoryId: r.head_repository?.id ?? null,
        pullNumbers: (r.pull_requests ?? []).map((p) => p.number),
      })),
    };
  }

  async listRunArtifacts(repo: RepoRef, runId: number): Promise<WorkflowArtifact[]> {
    const res = await withTimeout(
      this.onceOctokit.rest.actions.listWorkflowRunArtifacts({
        owner: repo.owner,
        repo: repo.name,
        run_id: runId,
        per_page: 100,
      }),
      TIMEOUT,
    );
    return res.data.artifacts.map((a) => ({
      id: a.id,
      name: a.name,
      sizeBytes: a.size_in_bytes,
      digest: a.digest ?? null,
      expired: a.expired,
    }));
  }

  /**
   * Two hops by hand: GitHub answers the zip URL with a redirect to a signed blob URL. The
   * token goes only on the first hop; the second carries none. The body is read as a stream
   * and stops past `maxBytes`.
   */
  async downloadArtifactZip(
    repo: RepoRef,
    artifactId: number,
    opts: { maxBytes: number },
  ): Promise<Uint8Array> {
    const doFetch = this.fetchImpl ?? fetch;
    const controller = new AbortController();
    const run = async (): Promise<Uint8Array> => {
      const first = await doFetch(
        `${API_BASE}/repos/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.name)}/actions/artifacts/${artifactId}/zip`,
        {
          method: 'GET',
          redirect: 'manual',
          signal: controller.signal,
          headers: {
            authorization: `Bearer ${this.token}`,
            accept: 'application/vnd.github+json',
            'user-agent': 'devdigest',
          },
        },
      );
      let res = first;
      if (REDIRECT_STATUSES.has(first.status)) {
        const location = first.headers.get('location');
        let target: URL | null = null;
        try {
          target = location ? new URL(location) : null;
        } catch {
          target = null;
        }
        // Never follow a redirect to plain http or to something that is not a URL.
        if (!target || target.protocol !== 'https:') throw new GitHubArtifactError('not_found');
        res = await doFetch(target.toString(), {
          method: 'GET',
          redirect: 'error',
          signal: controller.signal,
        });
      }
      if (res.status === 410) throw new GitHubArtifactError('expired');
      if (res.status === 404) throw new GitHubArtifactError('not_found');
      if (!res.ok) throw new Error(`GitHub artifact download failed with status ${res.status}`);
      const declared = Number(res.headers.get('content-length'));
      if (Number.isFinite(declared) && declared > opts.maxBytes) {
        await res.body?.cancel().catch(() => undefined);
        throw new GitHubArtifactError('too_large');
      }
      if (!res.body) return new Uint8Array(0);
      const reader = res.body.getReader();
      const chunks: Uint8Array[] = [];
      let total = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > opts.maxBytes) {
          await reader.cancel().catch(() => undefined);
          throw new GitHubArtifactError('too_large');
        }
        chunks.push(value);
      }
      const out = new Uint8Array(total);
      let offset = 0;
      for (const c of chunks) {
        out.set(c, offset);
        offset += c.byteLength;
      }
      return out;
    };
    try {
      return await withTimeout(run(), TIMEOUT);
    } finally {
      controller.abort();
    }
  }

  async getPullRequestState(repo: RepoRef, n: number): Promise<PullRequestState> {
    const res = await withTimeout(
      this.onceOctokit.rest.pulls.get({ owner: repo.owner, repo: repo.name, pull_number: n }),
      TIMEOUT,
    );
    return {
      state: res.data.state === 'closed' ? 'closed' : 'open',
      merged: Boolean(res.data.merged),
      mergedAt: res.data.merged_at ?? null,
    };
  }

  async isRepoPublic(repo: RepoRef): Promise<boolean> {
    const res = await withRetry(() =>
      withTimeout(
        this.octokit.rest.repos.get({ owner: repo.owner, repo: repo.name }),
        TIMEOUT,
      ),
    );
    return res.data.private === false;
  }

  async currentLogin(): Promise<string> {
    const res = await withRetry(() =>
      withTimeout(this.octokit.rest.users.getAuthenticated(), TIMEOUT),
    );
    return res.data.login;
  }
}
