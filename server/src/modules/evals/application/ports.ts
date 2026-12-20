/** Ports of the evals module. Each step adds the ports it defines; implementations live in `infrastructure/`. */

import type { Clock, Logger } from '../../../kernel/ports.js';
import type { DiffSource, EvalCase, CaseState } from '../domain/case.js';
import type { LatestResult, ResultErrorReason } from '../domain/case-status.js';
import type { ComparedResult } from '../domain/comparison.js';
import type { RunConfig } from '../domain/config-diff.js';
import type { RunMetrics } from '../domain/metrics.js';
import type { FailReason, RunStatus } from '../domain/run-status.js';
import type { CaseKind, CaseScore, Expectation, ExpectationOutcome, FindingLabel } from '../domain/types.js';

/** Reads a unified diff as text. */
export interface DiffInspector {
  /**
   * The section of one file, matched by exact path, or null when the diff has no section with
   * hunks for that path. One trailing newline is dropped. Never falls back to the whole diff.
   */
  sectionFor(raw: string, path: string): string | null;
  /**
   * Files with hunks and the new-side lines their hunks cover (the lines the grounding gate accepts).
   * `malformed` is set when a hunk header announces new-side lines the hunk does not have, or a start no
   * real file reaches: a forged header, not a diff.
   */
  files(raw: string): { path: string; lines: Set<number>; malformed?: boolean }[];
  /**
   * A pasted diff as the parser reads it: LF line ends, no trailing newline, and a `diff --git` line before
   * each file of a diff that has none. A diff that already has `diff --git` lines is only cleaned of CRLF.
   */
  normalize(raw: string): string;
}

/** Hex SHA-256 of the UTF-8 text. */
export interface Hasher {
  sha256(text: string): string;
}

// ---- Case use cases (step 9) ----

/** A finding with its agent, PR and repository, as the reviews module shows it. Not a row. */
export interface FindingView {
  finding: {
    id: string;
    file: string;
    startLine: number;
    endLine: number;
    severity: string;
    category: string;
    title: string;
    kind: string;
    accepted: boolean;
    dismissed: boolean;
  };
  /** Null for a review without an agent; the agent itself may be gone. */
  agentId: string | null;
  pull: {
    id: string;
    number: number;
    title: string;
    author: string;
    body: string | null;
    headSha: string;
    lastReviewedSha: string | null;
  };
  /** `owner/name`. */
  repoFullName: string;
}

/** Read access to reviews (a facade in `composition.ts`). */
export interface FindingSource {
  /** Null when the finding is not in the workspace. */
  find(workspaceId: string, findingId: string): Promise<FindingView | null>;
  /** Repository and number of a PR; null when the PR is not in the workspace. */
  pullRef(workspaceId: string, prId: string): Promise<{ repoFullName: string; number: number } | null>;
}

/** The diff a review of the PR sees, as text. */
export interface ReviewDiffSource {
  /** Null when the PR is not in the workspace. An empty `diff` means the PR has no stored patch. */
  diffForPull(workspaceId: string, prId: string): Promise<{ diff: string; source: DiffSource } | null>;
}

export interface AgentReader {
  /** Null when the agent does not exist in the workspace. */
  find(workspaceId: string, agentId: string): Promise<{ id: string; name: string } | null>;
}

/** A case before it is stored: the repository gives it an id. */
export type NewEvalCase = Omit<EvalCase, 'id'>;

/** What an edit changes. `note` null clears it; the hash is recomputed by the use case. */
export interface EvalCaseChange {
  name: string;
  note: string | null;
  expectations: Expectation[];
  diff: string;
  prTitle: string;
  prBody: string | null;
  contentHash: string;
  updatedAt: Date;
}

export interface PrCaseLink {
  findingId: string;
  caseId: string;
  agentId: string;
}

/** Every method is scoped by workspace. */
export interface EvalCaseRepository {
  findBySourceFinding(workspaceId: string, findingId: string): Promise<EvalCase | null>;
  /** A second case for the same finding throws `eval_case_exists` with the existing id (AC-12). */
  insert(workspaceId: string, newCase: NewEvalCase): Promise<EvalCase>;
  get(workspaceId: string, caseId: string): Promise<EvalCase | null>;
  /**
   * Changes a case from its current state. The row is locked while `plan` runs and the change is written,
   * so two overlapping edits are applied one after the other, each from what the other left (AC-18).
   * `plan` is synchronous; what it throws leaves the case as it was. Null when there is no such case.
   */
  edit(workspaceId: string, caseId: string, plan: (current: EvalCase) => EvalCaseChange): Promise<EvalCase | null>;
  setState(workspaceId: string, caseId: string, state: CaseState, updatedAt: Date): Promise<EvalCase | null>;
  /** True when a case was removed. Runs and results stay. */
  delete(workspaceId: string, caseId: string): Promise<boolean>;
  /** Cases made from findings of one PR, found by the repository and number recorded in their provenance. */
  listByPull(workspaceId: string, repoFullName: string, prNumber: number): Promise<PrCaseLink[]>;
}

export type { Clock, Logger };

// ---- Model transport (step 10) ----

/** `setTimeout` behind a port. Resolves `true` when `ms` passed, `false` when `signal` aborted first. Never rejects. */
export interface Timer {
  after(ms: number, signal?: AbortSignal): Promise<boolean>;
}

export type ProviderName = 'openai' | 'anthropic' | 'openrouter';

/** Keys of the LLM providers. Neither method ever returns or logs provider text. */
export interface ModelKeys {
  /** Throws the existing `config_error` naming the provider when it has no key. */
  ensureConfigured(provider: ProviderName): Promise<void>;
  /** The key, or the same `config_error`. Only the runner holds it, one provider instance per case. */
  keyFor(provider: ProviderName): Promise<string>;
}

/** What a case's model calls used. `costUsd` is null when any part of it is unknown. */
export interface ModelUsage {
  tokensIn: number;
  tokensOut: number;
  costUsd: number | null;
}

/** Why a model call failed. `aborted` is the case signal firing: the caller knows whether that was its deadline. */
export type ModelFailureReason = 'provider_error' | 'invalid_answer' | 'input_too_large' | 'aborted';

// ---- Review engine (step 11) ----

/** The task framing of a review (the reviews facade `promptFormat`). The engine gets it injected. */
export interface PromptFormat {
  taskLine(pull: { number: number; title: string; author: string }): string;
}

/** What one case needs from the run snapshot to be reviewed. */
export interface EngineConfig {
  provider: ProviderName;
  model: string;
  systemPrompt: string;
  strategy: 'auto' | 'single-pass' | 'map-reduce';
  /** Rendered skill texts, in order, as the snapshot stores them. */
  skills: string[];
}

/** The frozen input of a case. */
export interface EngineCase {
  diff: string;
  prNumber: number | null;
  prTitle: string;
  prAuthor: string | null;
  prBody: string | null;
}

/** A finding as the run detail shows it. */
export interface ReviewedFinding {
  file: string;
  startLine: number;
  endLine: number;
  severity: string;
  category: string;
  title: string;
  rationale: string;
  suggestion: string | null;
  confidence: number;
}

export interface DroppedReviewedFinding extends ReviewedFinding {
  /** The grounding reason. */
  reason: string;
}

/**
 * `timeout`: the case deadline passed. `aborted`: the caller's signal fired (the run was stopped),
 * never a timeout. `internal`: the engine itself failed before or after the model call.
 */
export type EngineFailureReason = ModelFailureReason | 'timeout' | 'internal';

export type CaseReviewResult =
  | { ok: true; kept: ReviewedFinding[]; dropped: DroppedReviewedFinding[]; usage: ModelUsage }
  | { ok: false; reason: EngineFailureReason; usage: ModelUsage };

/** Reviews one frozen case. Never throws and never carries provider, diff, prompt or PR text. */
export interface CaseReviewEngine {
  review(config: EngineConfig, evalCase: EngineCase, sessionId: string, signal: AbortSignal): Promise<CaseReviewResult>;
}

// ---- Runs (step 12) ----

export type RunScope = 'full' | 'single';

/** One enabled linked skill as a review sends it: `text` is the rendered block (`formatSkillBlock`). */
export interface RunSkill {
  id: string;
  name: string;
  version: number;
  order: number;
  text: string;
}

/** A case frozen into a run: a full copy of what the case was when the run started. */
export interface RunCaseSnapshot {
  caseId: string;
  /** 0-based, the order the run reports the cases in. */
  position: number;
  name: string;
  kind: EvalCase['kind'];
  contentHash: string;
  prNumber: number | null;
  prTitle: string;
  prAuthor: string | null;
  prBody: string | null;
  diff: string;
  expectations: Expectation[];
}

/** The agent as it was read for the run. */
export interface RunAgent {
  id: string;
  name: string;
  version: number;
  provider: ProviderName;
  model: string;
  systemPrompt: string;
  strategy: EngineConfig['strategy'];
}

/** What one consistent read gives: the agent, its enabled skills in prompt order, and the cases of the request. */
export interface RunSnapshotRead {
  agent: RunAgent;
  skills: RunSkill[];
  /** The named case in any state, or every confirmed case of the agent, in stable order. */
  cases: EvalCase[];
}

/** One read model over agents, skills and cases in one transaction (AC-26). Every part comes from the same moment. */
export interface RunSnapshotReader {
  /** Null when the agent is not in the workspace, or the named case is not one of the agent's cases. */
  read(workspaceId: string, agentId: string, caseId?: string): Promise<RunSnapshotRead | null>;
}

/** The run row to store, before it has an id. It starts `running`. */
export interface NewEvalRun {
  agentId: string;
  agentName: string;
  agentVersion: number;
  scope: RunScope;
  provider: ProviderName;
  model: string;
  strategy: EngineConfig['strategy'];
  systemPrompt: string;
  skills: RunSkill[];
  fingerprint: string;
  datasetVersion: string;
  caseCount: number;
  startedAt: Date;
}

/** The stored snapshot, as the runner gets it. The run's own counters are not part of it. */
export interface EvalRunSnapshot {
  runId: string;
  workspaceId: string;
  agentId: string;
  scope: RunScope;
  startedAt: Date;
  config: EngineConfig;
  /** The skills with their ids, names and versions, as stored. */
  skills: RunSkill[];
  cases: RunCaseSnapshot[];
}

/** Thrown by `EvalRunRepository.create` when the agent already has a `running` run (the partial unique index). */
export class RunningRunConflict extends Error {
  constructor() {
    super('A run of this agent is already running');
    this.name = 'RunningRunConflict';
  }
}

/** Why a case ended in `error`. `interrupted` is written by the recovery only. */
export type CaseErrorReason = 'provider_error' | 'invalid_answer' | 'input_too_large' | 'timeout' | 'internal' | 'interrupted';

/** A kept finding with the label the scoring gave it. */
export interface LabelledReviewedFinding extends ReviewedFinding {
  label: FindingLabel;
  expectationIndex: number | null;
}

/** The end of one case, as the runner hands it to the repository. An `error` case has no score and no findings. */
export interface CaseResultWrite {
  caseId: string;
  status: 'scored' | 'error';
  errorReason: CaseErrorReason | null;
  score: CaseScore | null;
  kept: LabelledReviewedFinding[];
  dropped: DroppedReviewedFinding[];
  durationMs: number;
  tokensIn: number;
  tokensOut: number;
  /** Null = unknown. */
  costUsd: number | null;
}

/** The end of a run. Metrics are `nullMetrics` for a failed run. */
export interface RunFinish {
  status: Exclude<RunStatus, 'running'>;
  failReason: FailReason | null;
  metrics: RunMetrics;
  tokensIn: number;
  tokensOut: number;
  costUsd: number | null;
  costComplete: boolean;
  durationMs: number;
  finishedAt: Date;
}

/**
 * `applied`: the write was made. `run_closed`: the parent run is no longer `running` (somebody else
 * closed it), nothing was changed. A real store failure throws instead.
 */
export type WriteOutcome = 'applied' | 'run_closed';

/** A run the recovery closed, with what its log line needs. Counts only, no text. */
export interface ClosedRun {
  runId: string;
  workspaceId: string;
  agentId: string;
  scope: RunScope;
  caseCount: number;
  scored: number;
  errors: number;
  tokensIn: number;
  tokensOut: number;
  costUsd: number | null;
  costComplete: boolean;
  durationMs: number;
}

/** What the recovery did: the runs it closed and the runs whose own transaction failed. */
export interface CloseInterruptedResult {
  closed: ClosedRun[];
  failedRunIds: string[];
}

/** Every method is scoped by workspace, except `closeInterrupted`, which is the boot-time recovery over all workspaces. */
export interface EvalRunRepository {
  /** Stores the run (`running`) and one `pending` result per case in one transaction; returns the run id. Throws `RunningRunConflict`. */
  create(workspaceId: string, run: NewEvalRun, results: RunCaseSnapshot[]): Promise<string>;
  /** The `running` run of the agent, or null. */
  findRunning(workspaceId: string, agentId: string): Promise<{ id: string } | null>;
  /**
   * Stores the end of one case. One transaction that locks the run row and changes nothing unless the
   * run is `running` (then `run_closed`). Throws on a store failure.
   */
  saveResult(workspaceId: string, runId: string, result: CaseResultWrite): Promise<WriteOutcome>;
  /**
   * Ends the run: status, fail reason, metrics, tokens, cost, duration; every result still `pending`
   * becomes `error` / `internal` in the same transaction. Changes nothing unless the run is `running`.
   */
  finish(workspaceId: string, runId: string, end: RunFinish): Promise<WriteOutcome>;
  /**
   * Recovery: each `running` run of any workspace, in its own locked transaction, becomes `failed` /
   * `interrupted` with null metrics (counts real), its `pending` results `error` / `interrupted`, its
   * scored results kept. Returns the runs it closed; a run whose own transaction failed stays `running`
   * and is listed in `failedRunIds` (the others are still closed). Throws only when the runs cannot be listed.
   * With `startedBefore` only runs that started before it are closed: a run of the process that is recovering
   * (started after it was built) is never taken for an orphan.
   */
  closeInterrupted(finishedAt: Date, startedBefore?: Date): Promise<CloseInterruptedResult>;
}

/** Starts the stored snapshot in the background. The returned promise is never awaited by the start use case. */
export interface RunLauncher {
  launch(snapshot: EvalRunSnapshot): Promise<void>;
}

// ---- Reads (step 16) ----

/** A case as the list shows it: no frozen diff and no PR body. */
export type CaseListItem = Omit<EvalCase, 'diff' | 'prBody'>;

/**
 * A run without its configuration texts. `metrics` is null only while the run is `running`; a failed
 * run has null ratios. `done` = results that are no longer `pending`.
 */
export interface RunSummary {
  id: string;
  agentId: string;
  agentName: string;
  /** The agent row is gone (runs outlive their agent). */
  agentDeleted: boolean;
  agentVersion: number;
  fingerprint: string;
  scope: RunScope;
  status: RunStatus;
  failReason: FailReason | null;
  provider: string;
  model: string;
  strategy: string;
  datasetVersion: string;
  caseCount: number;
  metrics: RunMetrics | null;
  done: number;
  tokensIn: number;
  tokensOut: number;
  costUsd: number | null;
  costComplete: boolean;
  durationMs: number | null;
  startedAt: Date;
  finishedAt: Date | null;
}

/** `progress` leaves out the diffs, PR texts and the snapshot; `full` reads everything. */
export type RunView = 'progress' | 'full';

/** One case of a run. `pr` and `diff` are null in the `progress` view. */
export interface RunCaseView {
  caseId: string;
  name: string;
  kind: CaseKind;
  position: number;
  contentHash: string;
  pr: { number: number | null; title: string; author: string | null; body: string | null } | null;
  diff: string | null;
  /** In stored order; `outcome` is null until the case is scored. */
  expectations: (Expectation & { outcome: ExpectationOutcome | null })[];
  status: 'pending' | 'scored' | 'error';
  errorReason: ResultErrorReason | null;
  passed: boolean | null;
  expected: number | null;
  got: number | null;
  kept: LabelledReviewedFinding[];
  dropped: DroppedReviewedFinding[];
  durationMs: number | null;
  tokensIn: number;
  tokensOut: number;
  costUsd: number | null;
}

export interface RunDetail {
  run: RunSummary;
  /** Null in the `progress` view. */
  snapshot: { systemPrompt: string; skills: RunSkill[] } | null;
  /** By position. */
  cases: RunCaseView[];
}

/** What the comparison needs of one run: the run, its stored configuration and its results without any text. */
export interface ComparisonSide {
  run: RunSummary;
  config: RunConfig;
  results: ComparedResult[];
}

export interface DashboardAgent {
  id: string;
  name: string;
  provider: string;
  model: string;
}

/**
 * Read side of runs and cases (step 16). Every method is scoped by workspace. Lists never select a
 * diff, a system prompt or skill texts; only `runDetail('full')` and `comparisonSide` read those.
 */
export interface EvalReadModel {
  /** The agent's cases, oldest first, without diff and PR body. */
  caseList(workspaceId: string, agentId: string): Promise<CaseListItem[]>;
  /** Per case of the agent the newest result of a run that is not `running` (any scope, interrupted runs included). */
  latestResults(workspaceId: string, agentId: string): Promise<Map<string, LatestResult>>;
  /** Newest first. Works for an agent that no longer exists. */
  runs(workspaceId: string, agentId: string, limit: number): Promise<RunSummary[]>;
  /** The newest usable runs (full, completed or completed with errors), newest first. */
  usableRuns(workspaceId: string, agentId: string, limit: number): Promise<RunSummary[]>;
  /** The agent's newest full run, whatever its status. */
  newestFullRun(workspaceId: string, agentId: string): Promise<{ id: string; status: RunStatus } | null>;
  run(workspaceId: string, runId: string): Promise<RunSummary | null>;
  runDetail(workspaceId: string, runId: string, view: RunView): Promise<RunDetail | null>;
  comparisonSide(workspaceId: string, runId: string): Promise<ComparisonSide | null>;
  /** Agents of the workspace by name. */
  dashboardAgents(workspaceId: string): Promise<DashboardAgent[]>;
  /** Each agent's latest usable run, keyed by agent id. */
  latestUsableByAgent(workspaceId: string): Promise<Map<string, RunSummary>>;
  /** Each agent's newest full run, keyed by agent id. */
  newestFullByAgent(workspaceId: string): Promise<Map<string, { id: string; status: RunStatus }>>;
  /** The newest runs of every agent, deleted ones included. */
  recentRuns(workspaceId: string, limit: number): Promise<RunSummary[]>;
}
