import type { DocumentSource as SourceLabel } from '../domain/document-path.js';

export interface RepoCheckout {
  owner: string;
  name: string;
  fullName: string;
  /** null until the repo is cloned. */
  clonePath: string | null;
}

export interface RepoLookup {
  /** null when the repo is not in this workspace. */
  getCheckout(workspaceId: string, repoId: string): Promise<RepoCheckout | null>;
}

export interface CloneLocator {
  /** `<cloneDir>/<owner>/<name>`; never a path taken from a payload. */
  clonePathFor(repo: { owner: string; name: string }): string;
}

export interface AgentLookup {
  /** undefined when the agent is not in this workspace. */
  getById(workspaceId: string, id: string): Promise<{ id: string } | undefined>;
  /** Enabled agents of the workspace (any order). */
  listEnabled(workspaceId: string): Promise<{ id: string; name: string }[]>;
  /** Linked AND enabled skills of the agent, in prompt order. */
  promptSkillsFor(workspaceId: string, agentId: string): Promise<{ id: string; name: string }[]>;
}

export interface SkillOwnership {
  /** Throws `skill_not_found` unless every id is a skill of this workspace. */
  assertOwned(workspaceId: string, skillIds: string[]): Promise<void>;
}

/** A document found in a clone; `real` is the contained real file path. */
export interface ScannedDocument {
  path: string;
  source: SourceLabel;
  sizeBytes: number;
  real: string;
  mtimeMs: number;
}

export type ScanResult =
  | { ok: true; documents: ScannedDocument[] }
  | { ok: false; reason: 'missing' | 'unreadable' };

/** Why a document could not be read at run time (trace `specs_skipped` reasons). */
export type ReadFailure = 'missing' | 'unreadable' | 'too large' | 'refused';

export type ReadResult = { ok: true; text: string } | { ok: false; reason: ReadFailure };

export interface DocumentSource {
  /** Every project document of the clone, unsorted and uncapped. */
  scan(root: string): Promise<ScanResult>;
  /** Contained, strict UTF-8 read; applies the same rules as `scan`. */
  read(root: string, path: string): Promise<ReadResult>;
  /** Whether the clone directory exists and can be read. */
  checkRoot(root: string): Promise<'ok' | 'missing' | 'unreadable'>;
}

export interface DocumentTokens {
  /** Cached token count of a listed document. */
  count(root: string, entry: ScannedDocument): Promise<number>;
  /** Drop the cache of one clone (rescan). */
  forget(root: string): void;
}

/** Counts tokens of text that is about to be injected (never cached). */
export interface TokenCounter {
  count(text: string): number;
}

/** Ordered attachments; every method is scoped by workspace and repository. */
export interface ContextAttachmentRepository {
  listForAgent(workspaceId: string, agentId: string, repoId: string): Promise<string[]>;
  listForSkill(workspaceId: string, skillId: string, repoId: string): Promise<string[]>;
  listForSkills(
    workspaceId: string,
    skillIds: string[],
    repoId: string,
  ): Promise<Map<string, string[]>>;
  /** false when the agent is not in the workspace (nothing written). */
  replaceForAgent(
    workspaceId: string,
    agentId: string,
    repoId: string,
    paths: readonly string[],
  ): Promise<boolean>;
  /** false when the skill is not in the workspace (nothing written). */
  replaceForSkill(
    workspaceId: string,
    skillId: string,
    repoId: string,
    paths: readonly string[],
  ): Promise<boolean>;
}

export interface DocumentUsage {
  agents: number;
  skills: number;
}

export interface ContextUsageReader {
  /** Usage per path; absent paths are unused. */
  usage(workspaceId: string, repoId: string): Promise<Map<string, DocumentUsage>>;
}

export interface ContextSerializer {
  /** The exact run-time section for these documents. */
  serialize(docs: { path: string; text: string }[]): string;
}
