// Ports the CI export use cases need. Implementations live in infrastructure/ or are adapted in index.ts.
import type { ManifestFields, RepoRef } from '../domain/types.js';
import type { CiRunStatus } from '../domain/ci-run-status.js';
import type { CiRunCursor } from '../domain/ci-run-cursor.js';
import type { DigestStatus } from '../domain/ci-trace-log.js';
import type { IngestArtifact, IngestArtifactRef, IngestRun } from '../domain/ingest-rules.js';
import type {
  Installation,
  InstallationPostAs,
  InstallationStatus,
  InstallationTrigger,
} from '../domain/installation.js';

export type { Clock, Logger } from '../../../kernel/ports.js';

/** What the export reads from an agent. */
export interface AgentForCi {
  id: string;
  name: string;
  version: number;
  provider: string;
  model: string;
  system_prompt: string;
  strategy: string;
  ci_fail_on: string;
}

export interface AgentSource {
  /** Null when the agent does not exist in the workspace. */
  get(workspaceId: string, agentId: string): Promise<AgentForCi | null>;
}

/** A linked, enabled skill as the review prompt uses it. */
export interface SkillForCi {
  name: string;
  body: string;
}

export interface SkillSource {
  /** Linked AND enabled skills, in prompt order. */
  promptSkills(workspaceId: string, agentId: string): Promise<SkillForCi[]>;
}

export interface RepoLookup {
  /** The repository of the workspace by `owner/name`; null when it is not imported there. */
  byFullName(workspaceId: string, fullName: string): Promise<{ id: string; fullName: string } | null>;
}

/** One file of the bundled runner (`.devdigest/runner/<path>`). */
export interface RunnerFile {
  path: string;
  sizeBytes: number;
  contents: string;
}

export interface RunnerBundle {
  /** Throws `ci_runner_bundle_missing` when the build output is absent. */
  list(): Promise<RunnerFile[]>;
}

export interface ArchiveWriter {
  /** Deterministic zip: same files in the same order give the same bytes. */
  zip(files: readonly { path: string; contents: string }[]): Uint8Array;
}

export interface RepoInfo {
  githubId: number;
  defaultBranch: string;
}

/**
 * GitHub calls of the export. The branch is not a parameter: the gateway always uses `devdigest/ci`,
 * and the base is the default branch the caller got from `repoInfo`.
 */
export interface GitHubExport {
  repoInfo(repo: RepoRef): Promise<RepoInfo>;
  findOpenPr(repo: RepoRef): Promise<{ url: string; number: number } | null>;
  commit(input: {
    repo: RepoRef;
    defaultBranch: string;
    message: string;
    files: readonly { path: string; contents: string }[];
    deletePaths: readonly string[];
    /** Only when no open PR exists for the export branch (AC-96). */
    resetToBase: boolean;
  }): Promise<void>;
  openPr(input: { repo: RepoRef; defaultBranch: string; title: string; body: string }): Promise<{ url: string; number: number }>;
}

export interface NewInstallation {
  agentId: string;
  repo: string;
  repoGithubId: number;
  agentSlug: string;
  status: Extract<InstallationStatus, 'pr_open' | 'failed'>;
  prUrl: string | null;
  prNumber: number | null;
  branch: string;
  postAs: InstallationPostAs;
  triggers: InstallationTrigger[];
  failOn: string;
  agentVersion: number;
  error: string | null;
}

/** Every method is scoped to the workspace through the owning agent. */
export interface InstallationRepository {
  /** Stores the row with the next workflow version of its repository (serialized per repository). */
  create(workspaceId: string, draft: NewInstallation): Promise<Installation>;
  /** Newest first; empty for an agent of another workspace. */
  listByAgent(workspaceId: string, agentId: string): Promise<Installation[]>;
  /** All agents' installations of one `owner/name`, newest first. */
  listByRepo(workspaceId: string, repo: string): Promise<Installation[]>;
  getById(workspaceId: string, id: string): Promise<Installation | null>;
  markFailed(workspaceId: string, id: string, error: string): Promise<void>;
  /** Installations a refresh polls: status `pr_open` or `merged`, newest first. */
  listPolled(workspaceId: string): Promise<Installation[]>;
  /** `pr_open` → `merged` with GitHub's merge time. No effect on any other status. */
  markMerged(workspaceId: string, id: string, mergedAt: Date): Promise<void>;
  /** `pr_open` → `closed` (closed without merge). No effect on any other status. */
  markClosed(workspaceId: string, id: string): Promise<void>;
  /** `merged` → `replaced`. No effect on any other status. */
  markReplaced(workspaceId: string, ids: readonly string[]): Promise<void>;
  /** Installations of one repository with a merge time, in any status (a replaced one still owns older runs). */
  listLinkable(workspaceId: string, repoGithubId: number): Promise<Installation[]>;
  touchSynced(workspaceId: string, id: string, at: Date): Promise<void>;
}

/** Emits the manifest YAML; validates the fields with the shared `AgentManifest` schema. */
export interface ManifestSerializer {
  yaml(fields: ManifestFields): string;
}

/** Server-side workflow rules (AC-17). Throws `ci_workflow_invalid` with every broken rule. */
export interface WorkflowValidator {
  assertValid(text: string): void;
}

/** What reading one downloaded artifact zip gave: the verified result, or the first broken rule (AC-37). */
export type ArtifactReadOutcome =
  | { ok: true; artifact: IngestArtifact; digest: 'matched' | 'unavailable' }
  | { ok: false; rule: string };

export interface ArtifactReader {
  /** `githubDigest` is the digest GitHub reports for the artifact (null when it reports none). */
  read(zip: Uint8Array, githubDigest: string | null): ArtifactReadOutcome;
}

/** A run whose result passed every rule: stored as a done CI run (AC-40). */
export interface AcceptedRun {
  installation: Installation;
  run: IngestRun;
  artifact: IngestArtifact;
  digest: 'matched' | 'unavailable';
  prNumber: number | null;
}

/** A run stored as failed: rejected by a rule, no artifact, or a failure the runner reported (AC-37, AC-45). */
export interface FailedRun {
  /** `owner/name` of the repository the refresh polled. */
  repo: string;
  repoGithubId: number;
  /** Null when no installation was linked (the run failed "no matching installation"). */
  installation: Installation | null;
  run: IngestRun;
  error: string;
  prNumber: number | null;
  /** The accepted artifact of a failure the runner reported; null otherwise. */
  artifact: IngestArtifact | null;
}

/** A run looked at and not stored (AC-86). */
export interface SeenRun {
  repoGithubId: number;
  run: IngestRun;
  reason: string;
}

/** Every method is scoped to the workspace. Writes answer false when the attempt was already stored (AC-44). */
export interface CiRunStore {
  /** Keys (`runKey`) of the given attempts that are stored as a CI run or as a seen record. */
  knownKeys(
    workspaceId: string,
    repoGithubId: number,
    attempts: readonly { runId: number; attempt: number }[],
  ): Promise<Set<string>>;
  saveAccepted(workspaceId: string, record: AcceptedRun): Promise<boolean>;
  saveFailed(workspaceId: string, record: FailedRun): Promise<boolean>;
  saveSeen(workspaceId: string, record: SeenRun): Promise<boolean>;
}

/** An artifact download that did not give bytes. 410 is `expired` (AC-49). */
export type ArtifactDownload =
  | { ok: true; bytes: Uint8Array }
  | { ok: false; problem: 'too_large' | 'expired' | 'not_found' };

export interface PullState {
  state: 'open' | 'closed';
  merged: boolean;
  mergedAt: Date | null;
}

/** GitHub reads of the pull ingest. One request each, no retry; any other failure is thrown. */
export interface GitHubIngest {
  prState(repo: RepoRef, number: number): Promise<PullState>;
  /** The newest completed runs of the DevDigest workflow; `{found:false}` when the file is unknown (AC-84). */
  listRuns(repo: RepoRef, perPage: number): Promise<{ found: false } | { found: true; runs: IngestRun[] }>;
  listArtifacts(repo: RepoRef, runId: number): Promise<IngestArtifactRef[]>;
  download(repo: RepoRef, artifactId: number, maxBytes: number): Promise<ArtifactDownload>;
}

/** Result of one refresh (the shape of the shared `CiRefreshResult`). */
export interface RefreshResult {
  repos_checked: number;
  stored: number;
  skipped: number;
  rejected: number;
  rejects: { repo: string; actions_run_id: number; reason: string }[];
  errors: { repo: string; message: string }[];
}

/** One row of the CI Runs list (a CI-sourced `agent_runs` row with its PR title and severity counts). */
export interface CiRunRow {
  id: string;
  ciInstallationId: string | null;
  agentId: string | null;
  /** Stored snapshot, else the current agent name, else "Deleted agent". */
  agentName: string;
  agentVersion: number | null;
  repo: string;
  prNumber: number | null;
  prId: string | null;
  prTitle: string | null;
  commitSha: string;
  status: CiRunStatus;
  verdict: string | null;
  score: number | null;
  blockers: number | null;
  critical: number;
  warning: number;
  suggestion: number;
  findingsCount: number | null;
  tokensIn: number | null;
  tokensOut: number | null;
  costUsd: number | null;
  durationMs: number | null;
  ranAt: Date;
  actionsRunId: number;
  actionsRunAttempt: number;
  jobUrl: string | null;
  runnerVersion: string;
  model: string;
}

export interface CiRunFindingRow {
  id: string;
  severity: string;
  category: string;
  title: string;
  file: string;
  startLine: number;
  endLine: number;
  confidence: number;
  rationale: string;
  suggestion: string | null;
}

export interface CiRunDetailRow extends CiRunRow {
  dependencies: Record<string, string> | null;
  digestStatus: DigestStatus;
  error: string | null;
  /** Empty when the PR is not imported (AC-94) or the run failed. */
  findings: CiRunFindingRow[];
}

export interface CiRunsQuery {
  since?: Date;
  agentId?: string;
  repo?: string;
  status?: CiRunStatus;
  cursor?: CiRunCursor;
}

/** Read side of the CI runs. Every method is scoped to the workspace. */
export interface CiRunsReadModel {
  /** Newest first, at most 50 rows; `next` is the cursor of the last row when older rows exist. */
  list(workspaceId: string, query: CiRunsQuery): Promise<{ rows: CiRunRow[]; next: CiRunCursor | null }>;
  /** Null for an unknown id, a local run or a run of another workspace. */
  detail(workspaceId: string, id: string): Promise<CiRunDetailRow | null>;
}
