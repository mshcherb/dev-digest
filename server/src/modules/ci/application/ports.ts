// Ports the CI export use cases need. Implementations live in infrastructure/ or are adapted in index.ts.
import type { ManifestFields, RepoRef } from '../domain/types.js';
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
}

/** Emits the manifest YAML; validates the fields with the shared `AgentManifest` schema. */
export interface ManifestSerializer {
  yaml(fields: ManifestFields): string;
}

/** Server-side workflow rules (AC-17). Throws `ci_workflow_invalid` with every broken rule. */
export interface WorkflowValidator {
  assertValid(text: string): void;
}
