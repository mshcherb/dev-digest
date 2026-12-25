import type { z } from 'zod';
import type {
  LLMProvider,
  ModelInfo,
  CompletionRequest,
  CompletionResult,
  StructuredRequest,
  StructuredResult,
  Embedder,
  GitHubClient,
  RepoRef,
  PrMeta,
  PrDetail,
  GitHubReviewPayload,
  CreateReviewCommentInput,
  PrReviewComment,
  OpenPrPayload,
  CommitFilesPayload,
  IssueMeta,
  FilePullHistory,
  GitClient,
  CloneOptions,
  UnifiedDiff,
  BlameLine,
  GitCommit,
  CodeIndex,
  CodeMatch,
  CodeSymbol,
  CodeReference,
  AuthProvider,
  AuthUser,
  AuthWorkspace,
  SecretsProvider,
  SecretKey,
  RepoInfo,
  WorkflowRun,
  WorkflowArtifact,
  PullRequestState,
} from '@devdigest/shared';
import { parseUnifiedDiff } from './git/diff-parser.js';
import { GitHubFileError, MAX_FILE_BYTES } from './github/file-error.js';
import { GitHubArtifactError } from './github/artifact-error.js';
import { assertResetBranchAllowed } from './github/commit-guard.js';

/**
 * Deterministic MOCK adapters for tests/dev — NO real network. Each mirrors the
 * adapter interface. The mock LLM returns a caller-supplied fixture (or a default)
 * for completeStructured, so review/grounding flows can be tested end-to-end.
 */

// ---------- Mock LLM ----------
export interface MockLLMOptions {
  models?: ModelInfo[];
  /** Fixture returned by completeStructured (validated against the schema). */
  structured?: unknown;
  /**
   * Per-schemaName fixtures for multi-call flows (e.g. the conventions 2-step
   * dialogue: 'ConventionFileSelection' then 'ConventionExtraction'). Looked up
   * by req.schemaName; falls back to `structured` when no entry matches.
   */
  structuredBySchema?: Record<string, unknown>;
  completionText?: string;
  embedding?: number[];
}

export class MockLLMProvider implements LLMProvider {
  readonly id: 'openai' | 'anthropic';
  public calls: { method: string; req: unknown }[] = [];

  constructor(
    id: 'openai' | 'anthropic' = 'openai',
    private opts: MockLLMOptions = {},
  ) {
    this.id = id;
  }

  async listModels(): Promise<ModelInfo[]> {
    this.calls.push({ method: 'listModels', req: null });
    return (
      this.opts.models ?? [
        { id: 'gpt-4.1', provider: this.id === 'anthropic' ? 'anthropic' : 'openai' },
      ]
    );
  }

  async complete(req: CompletionRequest): Promise<CompletionResult> {
    this.calls.push({ method: 'complete', req });
    return {
      text: this.opts.completionText ?? 'mock completion',
      model: req.model,
      tokensIn: 100,
      tokensOut: 50,
      costUsd: 0.001,
    };
  }

  async completeStructured<T>(req: StructuredRequest<T>): Promise<StructuredResult<T>> {
    this.calls.push({ method: 'completeStructured', req });
    const fixture = this.opts.structuredBySchema?.[req.schemaName] ?? this.opts.structured ?? {};
    const parsed = (req.schema as z.ZodType<T>).safeParse(fixture);
    if (!parsed.success) {
      throw new Error(`MockLLMProvider fixture failed schema: ${parsed.error.message}`);
    }
    return {
      data: parsed.data,
      model: req.model,
      tokensIn: 100,
      tokensOut: 50,
      costUsd: 0.001,
      raw: JSON.stringify(fixture),
      attempts: 1,
    };
  }

  async embed(texts: string[]): Promise<number[][]> {
    this.calls.push({ method: 'embed', req: texts });
    return texts.map(() => this.opts.embedding ?? new Array(1536).fill(0));
  }
}

// ---------- Mock Embedder ----------
export class MockEmbedder implements Embedder {
  readonly dims = 1536;
  async embed(texts: string[]): Promise<number[][]> {
    return texts.map((_, i) => new Array(1536).fill(0).map((_, j) => (i + j) % 2));
  }
}

// ---------- Mock GitHub ----------
export interface MockGitHubOptions {
  pulls?: PrMeta[];
  detail?: Partial<PrDetail>;
  login?: string;
  /** Existing inline review comments returned by listReviewComments. */
  comments?: PrReviewComment[];
  /**
   * File contents for getFileAtRef, keyed `owner/name@ref:path` (one ref) or
   * `owner/name:path` (any ref). A missing key is a 404 (`null`).
   */
  files?: Record<string, string>;
  /**
   * Issues keyed `owner/name#N`. When given, a missing key is a 404; when
   * omitted, getIssue answers every number with a stub issue.
   */
  issues?: Record<string, IssueMeta>;
  /** Replaces fetchIssueOnce (default: the same answer as getIssue). */
  issueOnce?: (repo: RepoRef, n: number, signal: AbortSignal) => Promise<IssueMeta>;
  /** Repositories (`owner/name`) that are public; all others are private. */
  publicRepos?: string[];
  /** PR history per path for listPullsTouchingFiles; a path without a key has none. */
  history?: Record<string, FilePullHistory['pulls']>;
  /** Answer of getRepository (default: id 1, branch `main`). */
  repository?: RepoInfo;
  /** Completed runs per workflow file name; an unknown file is `{found:false}`. */
  workflowRuns?: Record<string, WorkflowRun[]>;
  /** Artifacts per run id. */
  artifacts?: Record<number, WorkflowArtifact[]>;
  /** Zip bytes per artifact id; a missing id is `not_found`. */
  zips?: Record<number, Uint8Array>;
  /** PR state keyed `owner/name#N`; a missing key is open, unmerged, `mergedAt` null. */
  prStates?: Record<string, PullRequestState>;
  /**
   * Failure injection per method: the function gets `owner/name` and returns an error to throw
   * (or undefined to let the call succeed). Only the CI export and ingest calls honour it.
   */
  failures?: Partial<Record<MockGitHubFailureMethod, (repo: string) => Error | undefined>>;
  /** Pre-existing open PRs keyed by head branch, answered by findOpenPr. */
  openPrs?: Record<string, { url: string; number: number }>;
  /** getRepository answers keyed `owner/name`; an unknown repo falls back to `repository`. */
  repositories?: Record<string, RepoInfo>;
  /** Completed runs per `owner/name`, then per workflow file; an unknown repo falls back to `workflowRuns`. */
  workflowRunsByRepo?: Record<string, Record<string, WorkflowRun[]>>;
}

/** Methods of the CI export and ingest path that accept an injected failure. */
export type MockGitHubFailureMethod =
  | 'getRepository'
  | 'commitFiles'
  | 'openPullRequest'
  | 'findOpenPr'
  | 'listCompletedWorkflowRuns'
  | 'listRunArtifacts'
  | 'downloadArtifactZip'
  | 'getPullRequestState';

/** One recorded write call. */
export interface MockGitHubWrite {
  method: 'commitFiles' | 'openPullRequest' | 'postReview' | 'createReviewComment';
  repo: string;
}

/** One recorded read of linked content. */
export type MockGitHubRead =
  | { method: 'getIssue'; repo: string; number: number }
  | { method: 'fetchIssueOnce'; repo: string; number: number }
  | { method: 'getFileAtRef'; repo: string; path: string; ref: string }
  | { method: 'isRepoPublic'; repo: string }
  | { method: 'listPullsTouchingFiles'; repo: string; ref: string; paths: string[] }
  | { method: 'getRepository'; repo: string }
  | { method: 'listCompletedWorkflowRuns'; repo: string; workflowFile: string; perPage: number }
  | { method: 'listRunArtifacts'; repo: string; runId: number }
  | { method: 'downloadArtifactZip'; repo: string; artifactId: number; maxBytes: number }
  | { method: 'getPullRequestState'; repo: string; number: number };

export class MockGitHubClient implements GitHubClient {
  public posted: { n: number; review: GitHubReviewPayload }[] = [];
  public openedPrs: OpenPrPayload[] = [];
  public committed: CommitFilesPayload[] = [];
  public createdComments: CreateReviewCommentInput[] = [];
  public reads: MockGitHubRead[] = [];
  /** Every write method call, in order (also the ones that were made to fail). */
  public writes: MockGitHubWrite[] = [];

  constructor(private opts: MockGitHubOptions = {}) {}

  private failIf(method: MockGitHubFailureMethod, repo: RepoRef): void {
    const err = this.opts.failures?.[method]?.(`${repo.owner}/${repo.name}`);
    if (err) throw err;
  }

  async listPullRequests(_repo: RepoRef): Promise<PrMeta[]> {
    return (
      this.opts.pulls ?? [
        {
          number: 482,
          title: 'Add rate limiting to public API endpoints',
          author: 'marisa.koch',
          branch: 'feat/rate-limit-public',
          base: 'main',
          head_sha: 'a1b2c3d4',
          additions: 247,
          deletions: 38,
          files_count: 9,
          status: 'open',
          opened_at: '2026-06-01T00:00:00Z',
          updated_at: '2026-06-01T03:00:00Z',
        },
      ]
    );
  }

  async getPullRequest(_repo: RepoRef, n: number): Promise<PrDetail> {
    const base: PrDetail = {
      number: n,
      title: 'Add rate limiting to public API endpoints',
      author: 'marisa.koch',
      branch: 'feat/rate-limit-public',
      base: 'main',
      head_sha: 'a1b2c3d4',
      additions: 247,
      deletions: 38,
      files_count: 9,
      status: 'open',
      body: 'Add rate limiting. Closes #471.',
      files: [
        {
          path: 'src/config.ts',
          additions: 4,
          deletions: 0,
          patch: '@@ -10,3 +10,4 @@\n   port: 3000,\n+  stripeKey: "sk_live_xxx",\n   redisUrl: x,',
        },
      ],
      commits: [
        { sha: 'a1b2c3d4', message: 'Add limiter', author: 'marisa.koch', committed_at: null },
      ],
      linked_issue: null,
    };
    return { ...base, ...this.opts.detail };
  }

  async postReview(repo: RepoRef, n: number, review: GitHubReviewPayload): Promise<{ id: string }> {
    this.writes.push({ method: 'postReview', repo: `${repo.owner}/${repo.name}` });
    this.posted.push({ n, review });
    return { id: `mock-review-${n}` };
  }

  async listReviewComments(_repo: RepoRef, _n: number): Promise<PrReviewComment[]> {
    return this.opts.comments ?? [];
  }

  async createReviewComment(
    repo: RepoRef,
    _n: number,
    input: CreateReviewCommentInput,
  ): Promise<PrReviewComment> {
    this.writes.push({ method: 'createReviewComment', repo: `${repo.owner}/${repo.name}` });
    this.createdComments.push(input);
    return {
      id: this.createdComments.length,
      path: input.path,
      line: input.line,
      original_line: input.line,
      side: input.side ?? 'RIGHT',
      body: input.body,
      user: this.opts.login ?? 'mock-user',
      created_at: '2026-06-01T00:00:00Z',
      html_url: `https://github.com/mock/mock/pull/1#discussion_r${this.createdComments.length}`,
      in_reply_to_id: input.inReplyTo ?? null,
      is_outdated: false,
    };
  }

  async openPullRequest(
    repo: RepoRef,
    payload: OpenPrPayload,
  ): Promise<{ url: string; number: number }> {
    this.writes.push({ method: 'openPullRequest', repo: `${repo.owner}/${repo.name}` });
    this.failIf('openPullRequest', repo);
    this.openedPrs.push(payload);
    return { url: 'https://github.com/mock/mock/pull/1', number: 1 };
  }

  async commitFiles(repo: RepoRef, payload: CommitFilesPayload): Promise<{ branch: string }> {
    this.writes.push({ method: 'commitFiles', repo: `${repo.owner}/${repo.name}` });
    this.failIf('commitFiles', repo);
    assertResetBranchAllowed(payload);
    this.committed.push(payload);
    return { branch: payload.branch };
  }

  async findOpenPr(repo: RepoRef, branch: string): Promise<{ url: string; number: number } | null> {
    this.failIf('findOpenPr', repo);
    const preset = this.opts.openPrs?.[branch];
    if (preset) return preset;
    const pr = this.openedPrs.find((p) => p.head === branch);
    return pr ? { url: 'https://github.com/mock/mock/pull/1', number: 1 } : null;
  }

  async getIssue(repo: RepoRef, n: number): Promise<IssueMeta> {
    const name = `${repo.owner}/${repo.name}`;
    this.reads.push({ method: 'getIssue', repo: name, number: n });
    if (!this.opts.issues) {
      return { number: n, title: `Issue #${n}`, body: 'mock issue', state: 'open' };
    }
    const issue = this.opts.issues[`${name}#${n}`];
    if (!issue) throw Object.assign(new Error('Not Found'), { status: 404 });
    return issue;
  }

  async fetchIssueOnce(repo: RepoRef, n: number, opts: { signal: AbortSignal }): Promise<IssueMeta> {
    const name = `${repo.owner}/${repo.name}`;
    this.reads.push({ method: 'fetchIssueOnce', repo: name, number: n });
    if (this.opts.issueOnce) return this.opts.issueOnce(repo, n, opts.signal);
    if (!this.opts.issues) {
      return { number: n, title: `Issue #${n}`, body: 'mock issue', state: 'open' };
    }
    const issue = this.opts.issues[`${name}#${n}`];
    if (!issue) throw Object.assign(new Error('Not Found'), { status: 404 });
    return issue;
  }

  async listPullsTouchingFiles(
    repo: RepoRef,
    ref: string,
    paths: string[],
    _perFile: number,
  ): Promise<FilePullHistory[]> {
    this.reads.push({ method: 'listPullsTouchingFiles', repo: `${repo.owner}/${repo.name}`, ref, paths });
    return paths.map((path) => ({ path, pulls: this.opts.history?.[path] ?? [] }));
  }

  async getFileAtRef(
    repo: RepoRef,
    path: string,
    ref: string,
  ): Promise<{ content: string; size: number } | null> {
    const name = `${repo.owner}/${repo.name}`;
    this.reads.push({ method: 'getFileAtRef', repo: name, path, ref });
    const content =
      this.opts.files?.[`${name}@${ref}:${path}`] ?? this.opts.files?.[`${name}:${path}`];
    if (content === undefined) return null;
    const size = Buffer.byteLength(content, 'utf8');
    if (size > MAX_FILE_BYTES) throw new GitHubFileError('too_large');
    if (content.includes('\0')) throw new GitHubFileError('unsupported');
    return { content, size };
  }

  async isRepoPublic(repo: RepoRef): Promise<boolean> {
    const name = `${repo.owner}/${repo.name}`;
    this.reads.push({ method: 'isRepoPublic', repo: name });
    return this.opts.publicRepos?.includes(name) ?? false;
  }

  async getRepository(repo: RepoRef): Promise<RepoInfo> {
    const name = `${repo.owner}/${repo.name}`;
    this.reads.push({ method: 'getRepository', repo: name });
    this.failIf('getRepository', repo);
    return this.opts.repositories?.[name] ?? this.opts.repository ?? { githubId: 1, defaultBranch: 'main' };
  }

  async listCompletedWorkflowRuns(
    repo: RepoRef,
    workflowFile: string,
    opts: { perPage: number },
  ): Promise<{ found: false } | { found: true; runs: WorkflowRun[] }> {
    this.reads.push({
      method: 'listCompletedWorkflowRuns',
      repo: `${repo.owner}/${repo.name}`,
      workflowFile,
      perPage: opts.perPage,
    });
    this.failIf('listCompletedWorkflowRuns', repo);
    const perRepo = this.opts.workflowRunsByRepo?.[`${repo.owner}/${repo.name}`];
    const runs = (perRepo ?? this.opts.workflowRuns)?.[workflowFile];
    return runs ? { found: true, runs } : { found: false };
  }

  async listRunArtifacts(repo: RepoRef, runId: number): Promise<WorkflowArtifact[]> {
    this.reads.push({ method: 'listRunArtifacts', repo: `${repo.owner}/${repo.name}`, runId });
    this.failIf('listRunArtifacts', repo);
    return this.opts.artifacts?.[runId] ?? [];
  }

  async downloadArtifactZip(
    repo: RepoRef,
    artifactId: number,
    opts: { maxBytes: number },
  ): Promise<Uint8Array> {
    this.reads.push({
      method: 'downloadArtifactZip',
      repo: `${repo.owner}/${repo.name}`,
      artifactId,
      maxBytes: opts.maxBytes,
    });
    this.failIf('downloadArtifactZip', repo);
    const zip = this.opts.zips?.[artifactId];
    if (!zip) throw new GitHubArtifactError('not_found');
    if (zip.byteLength > opts.maxBytes) throw new GitHubArtifactError('too_large');
    return zip;
  }

  async getPullRequestState(repo: RepoRef, n: number): Promise<PullRequestState> {
    const name = `${repo.owner}/${repo.name}`;
    this.reads.push({ method: 'getPullRequestState', repo: name, number: n });
    this.failIf('getPullRequestState', repo);
    return this.opts.prStates?.[`${name}#${n}`] ?? { state: 'open', merged: false, mergedAt: null };
  }

  async currentLogin(): Promise<string> {
    return this.opts.login ?? 'mock-user';
  }
}

// ---------- Mock Git ----------
export interface MockGitOptions {
  diff?: string;
  files?: Record<string, string>;
  /** Name-only diff result (drives the incremental indexer's "changed files since X" path). */
  diffNameOnly?: string[];
  /** Override `currentHead()` so tests can simulate "sha unchanged since last index". */
  head?: string;
  /** Head `currentHead()` returns AFTER `sync()` runs — simulates fetch+reset advancing HEAD. */
  syncedHead?: string;
  /** Directory `clonePathFor` points at (a temp fixture clone); default `/mock/clones`. */
  cloneRoot?: string;
}

export class MockGitClient implements GitClient {
  public cloned: { repo: RepoRef; url: string }[] = [];
  public syncs: { repo: RepoRef; branch: string }[] = [];
  private syncedHead?: string;

  constructor(private opts: MockGitOptions = {}) {}

  clonePathFor(repo: RepoRef): string {
    return `${this.opts.cloneRoot ?? '/mock/clones'}/${repo.owner}/${repo.name}`;
  }
  async clone(repo: RepoRef, url: string, _opts?: CloneOptions): Promise<{ path: string }> {
    this.cloned.push({ repo, url });
    return { path: this.clonePathFor(repo) };
  }
  async fetchPullHead(): Promise<void> {}
  async sync(repo: RepoRef, branch: string): Promise<{ head: string }> {
    this.syncs.push({ repo, branch });
    // After a sync, HEAD advances to syncedHead (or stays at head if unset).
    this.syncedHead = this.opts.syncedHead ?? this.opts.head ?? 'a1b2c3d4';
    return { head: this.syncedHead };
  }
  async currentHead(): Promise<string> {
    return this.syncedHead ?? this.opts.head ?? 'a1b2c3d4';
  }
  async diffNameOnly(): Promise<string[]> {
    return this.opts.diffNameOnly ?? [];
  }
  async diff(): Promise<UnifiedDiff> {
    const raw =
      this.opts.diff ??
      'diff --git a/src/config.ts b/src/config.ts\n--- a/src/config.ts\n+++ b/src/config.ts\n@@ -10,3 +10,4 @@\n   port: 3000,\n+  stripeKey: "sk_live_xxx",\n   redisUrl: x,';
    return parseUnifiedDiff(raw);
  }
  async blame(): Promise<BlameLine[]> {
    return [{ line: 1, sha: 'a1b2c3d4', author: 'marisa.koch', date: '2026-06-01', summary: 'init' }];
  }
  async log(): Promise<GitCommit[]> {
    return [{ sha: 'a1b2c3d4', message: 'init', author: 'marisa.koch', date: '2026-06-01' }];
  }
  async readFile(_repo: RepoRef, path: string): Promise<string> {
    return this.opts.files?.[path] ?? '';
  }
}

// ---------- Mock CodeIndex ----------
export class MockCodeIndex implements CodeIndex {
  async grep(_repo: RepoRef, pattern: string): Promise<CodeMatch[]> {
    return [{ path: 'src/config.ts', line: 12, text: `match for ${pattern}` }];
  }
  async symbols(): Promise<CodeSymbol[]> {
    return [{ path: 'src/middleware/ratelimit.ts', name: 'rateLimit', kind: 'function', line: 25 }];
  }
  async references(_repo: RepoRef, symbol: string): Promise<CodeReference[]> {
    return [{ fromPath: 'src/api/public/index.ts', toSymbol: symbol, line: 23 }];
  }
}

// ---------- Mock Auth / Secrets ----------
export class MockAuthProvider implements AuthProvider {
  constructor(
    private user: AuthUser = { id: 'u1', email: 'you@local', name: 'You' },
    private workspace: AuthWorkspace = { id: 'w1', name: 'default' },
  ) {}
  async currentUser(): Promise<AuthUser> {
    return this.user;
  }
  async currentWorkspace(): Promise<AuthWorkspace> {
    return this.workspace;
  }
}

export class MockSecretsProvider implements SecretsProvider {
  constructor(private secrets: Partial<Record<string, string>> = {}) {}
  async get(key: SecretKey): Promise<string | undefined> {
    return this.secrets[key as string];
  }
}
