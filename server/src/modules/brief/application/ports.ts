import type {
  BriefAnswer,
  PullFile,
  PullSnapshot,
  SectionCut,
  StoredBrief,
} from '../domain/brief.js';
import type { BriefFailureCause } from '../domain/errors.js';

export type { Clock, Logger } from '../../../kernel/ports.js';

export type Provider = 'openai' | 'anthropic' | 'openrouter';

export interface ModelChoice {
  provider: Provider;
  model: string;
}

/** The PR as the staleness check needs it: head SHA and files read together. */
export interface CurrentPullState {
  headSha: string;
  files: PullFile[];
}

export interface PullSnapshotReader {
  /** One consistent snapshot; null when the PR is not in this workspace. */
  load(workspaceId: string, prId: string): Promise<PullSnapshot | null>;
  /** Head SHA and files from one consistent read; null when the PR is not in this workspace. */
  currentState(workspaceId: string, prId: string): Promise<CurrentPullState | null>;
}

export interface Hasher {
  sha256(text: string): string;
}

/** The intent facade's `readStored`: never computes, null = none or unreadable. */
export interface StoredIntentReader {
  readStored(
    workspaceId: string,
    prId: string,
  ): Promise<{ intent: string; inScope: string[]; outOfScope: string[]; stale: boolean } | null>;
}

/** The blast facade's `radiusFor`, as far as the brief reads it. */
export interface BlastView {
  changedSymbols: { file: string; name: string; kind: string }[];
  downstream: { callers: { name: string; file: string; line: number }[]; rank: number }[];
  summary: string;
  degraded: boolean;
  reason?: string;
}

export interface BlastReader {
  radiusFor(workspaceId: string, prId: string): Promise<BlastView>;
}

/** The reviews facade's `classifyPaths` (Smart Diff role of a path). */
export interface PathRoles {
  classifyPaths(paths: readonly string[]): { path: string; role: string }[];
}

export interface WorkspaceDocumentsView {
  clone: 'ok' | 'not_cloned';
  documents: { path: string; text: string }[];
  skipped: { path: string; reason: 'missing' | 'unreadable' | 'too_large' | 'refused' }[];
}

/** The project-context facade's `collectForWorkspace` (raw text, no budget). */
export interface WorkspaceSpecs {
  collectForWorkspace(workspaceId: string, repoId: string): Promise<WorkspaceDocumentsView>;
}

export type LinkedIssueResult = { ok: true; title: string; body: string } | { ok: false };

/** Never throws; at most one request and a hard deadline. */
export interface LinkedIssueSource {
  fetch(repo: { owner: string; name: string }, number: number): Promise<LinkedIssueResult>;
}

export interface FeatureModels {
  resolveFeatureModel(workspaceId: string, feature: 'risk_brief'): Promise<ModelChoice>;
}

export interface GenerateRequest extends ModelChoice {
  system: string;
  user: string;
  maxTokens: number;
  deadlineMs: number;
}

export interface CallFailureDetail {
  /** HTTP status of the provider's answer, when there was one. */
  status?: number;
  /** The model's stop reason on an unusable answer. */
  finishReason?: string;
}

export type GenerateResult =
  | {
      ok: true;
      answer: BriefAnswer;
      tokensIn: number;
      tokensOut: number;
      costUsd: number | null;
      attempts: number;
    }
  | {
      ok: false;
      cause: BriefFailureCause;
      tokensIn: number;
      tokensOut: number;
      costUsd: number | null;
      attempts: number;
      detail?: CallFailureDetail;
    };

export interface BriefModel {
  /** Throws `config_error` naming the provider when its API key is missing. */
  ensureConfigured(provider: Provider): Promise<void>;
  /** One bounded model call. Never throws for a provider failure; `attempts` counts HTTP requests. */
  generate(request: GenerateRequest): Promise<GenerateResult>;
}

export type StoredBriefLookup =
  | { kind: 'none' }
  | { kind: 'corrupt'; issues: string[] }
  | { kind: 'ok'; record: StoredBrief };

export interface BriefRepository {
  get(workspaceId: string, prId: string): Promise<StoredBriefLookup>;
  upsert(workspaceId: string, prId: string, record: StoredBrief): Promise<void>;
}

export interface GenerationLocks {
  /** A release function, or null while another generation of this PR holds the lock. */
  tryAcquire(prId: string): (() => void) | null;
}

export interface UntrustedWrapper {
  wrap(label: string, text: string): string;
}

export interface TokenCounter {
  count(text: string): number;
}

/**
 * `after` resolves true once `ms` elapsed and false when `signal` aborted first
 * (the timer is then cleared). It never rejects.
 */
export interface Timer {
  after(ms: number, signal?: AbortSignal): Promise<boolean>;
}

export type { SectionCut };
