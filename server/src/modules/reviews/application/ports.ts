/**
 * Ports the (not yet migrated) reviews module needs from other modules.
 * `src/composition.ts` passes the agents, repo-intel and intent facades in; all
 * satisfy these shapes structurally, so this file imports only domain types.
 */
import type { ChangedFile, ReviewFindings } from '../domain/smart-diff.js';

/**
 * Agent lookup. Generic over the agent shape until migration step 4 gives
 * reviews its own agent type (legacy code uses `ReviewAgents<AgentRow>`).
 */
export interface ReviewAgents<A> {
  listEnabled(workspaceId: string): Promise<A[]>;
  getById(workspaceId: string, id: string): Promise<A | undefined>;
  /** Linked AND enabled skills of the agent, in prompt order. */
  promptSkillsFor(workspaceId: string, agentId: string): Promise<ReviewSkill[]>;
}

export type ReviewPromptSkills = Pick<ReviewAgents<unknown>, 'promptSkillsFor'>;

/** The fields reviews reads from a skill that goes into the prompt. */
export interface ReviewSkill {
  id: string;
  version: number;
  name: string;
  type: string;
  description: string;
  body: string;
}

/** One skill that was in a run's prompt. */
export interface UsedSkill {
  skillId: string;
  version: number;
  order: number;
}

export interface RunSkillsRepository {
  /** Snapshot the skills of a completed run; skills deleted meanwhile are skipped. */
  record(workspaceId: string, runId: string, used: UsedSkill[]): Promise<void>;
}

export interface TokenCounter {
  count(text: string): number;
}

/** Repo-intel reads used for prompt enrichment (only the fields reviews reads). */
export interface ReviewRepoIntel {
  getCallerSignatures(
    repoId: string,
    changedFiles: string[],
    limit?: number,
  ): Promise<{ file: string; symbol: string; signature: string }[]>;
  getRepoMap(repoId: string): Promise<{ text: string; tokens: number; cached: boolean; degraded?: boolean }>;
  getFileRank(repoId: string, paths: string[]): Promise<{ path: string; percentile: number }[]>;
}

export interface SmartDiffReader {
  pullExists(workspaceId: string, prId: string): Promise<boolean>;
  listFiles(workspaceId: string, prId: string): Promise<ChangedFile[]>;
  /** Newest review first. */
  listReviewFindings(workspaceId: string, prId: string): Promise<ReviewFindings[]>;
}

/** A file of the run's diff, with its hunks as patch text. */
export interface ReviewChangedFile {
  path: string;
  additions: number;
  deletions: number;
  patch: string | null;
}

/** The derived intent of a PR as one review run sees it. */
export interface ReviewIntentContext {
  /** Body of the prompt's `## Stated intent` slot. */
  slot: string;
  outcome: 'computed' | 'reused';
  confidence: string;
  sourcesUsed: string[];
  missing: string[];
  provider: string;
  model: string;
  tokensIn: number;
  tokensOut: number;
  /** Null = unknown cost. */
  costUsd: number | null;
}

export interface ReviewIntent {
  /** Null = skipped; `onSkip` gets the reason. */
  forReview(
    workspaceId: string,
    prId: string,
    opts: { changedFiles: ReviewChangedFile[]; onSkip?: (reason: string) => void },
  ): Promise<ReviewIntentContext | null>;
}

/** Why a project document did not reach the prompt (structural copy of project-context). */
export type ProjectContextSkipReason = 'missing' | 'unreadable' | 'too large' | 'refused' | 'over budget';

/** The documents of one run, as project-context hands them over. */
export interface ReviewProjectContextResult {
  /** In injection order. */
  documents: { path: string; text: string; tokens: number }[];
  skipped: { path: string; reason: ProjectContextSkipReason }[];
  /** Over the injected documents. */
  tokens: number;
  /** Effective documents before reading. */
  effectiveCount: number;
}

export interface ReviewProjectContext {
  collectForRun(
    workspaceId: string,
    input: { agentId: string; repoId: string },
  ): Promise<ReviewProjectContextResult>;
}

/** The agent fields a run snapshots when it is created. */
export interface RunAgentSnapshot {
  id: string;
  name: string;
  version: number;
  provider: string;
  model: string;
}

/**
 * In-process record of when the executor started each run. A stored `running`
 * run with no start time is still queued behind the pool of 4 (derived state).
 */
export interface RunStartTracker {
  markStarted(runId: string, atMs: number): void;
  startedAt(runId: string): number | undefined;
  forget(runId: string): void;
}

/** Writes of a multi-agent run: the parent row and its linked agent runs. */
export interface MultiAgentRunWriter {
  /** One transaction; the runs are created in the order of `agents`, status `running`. */
  createWithRuns(
    workspaceId: string,
    prId: string,
    agents: readonly RunAgentSnapshot[],
  ): Promise<{ multiRunId: string; runIds: string[] }>;
  /** Sets `finished_at` once, when no linked run is `running` any more. */
  markFinishedIfSettled(workspaceId: string, multiRunId: string): Promise<void>;
  /** After the boot reaper: sets `finished_at` on every settled multi-agent run still open. */
  markReapedFinished(): Promise<number>;
}

/** One finding of a linked run, as the multi-agent read needs it. */
export interface MultiAgentFindingRecord {
  id: string;
  severity: 'CRITICAL' | 'WARNING' | 'SUGGESTION';
  category: string;
  title: string;
  file: string;
  startLine: number;
  endLine: number;
  confidence: number;
  rationale: string;
  suggestion: string | null;
  kind: string | null;
  acceptedAt: Date | null;
  dismissedAt: Date | null;
}

/** One linked agent run with its review fields and findings. */
export interface MultiAgentRunRecord {
  runId: string;
  /** Null when the agent was deleted after the run. */
  agentId: string | null;
  /** Name stored with the run; null for runs created before snapshots. */
  snapshotName: string | null;
  /** Current name of the agent; null when it is deleted. */
  currentName: string | null;
  agentVersion: number | null;
  /** Stored status, never `queued`. */
  status: string | null;
  error: string | null;
  durationMs: number | null;
  tokensIn: number | null;
  tokensOut: number | null;
  costUsd: number | null;
  provider: string | null;
  model: string | null;
  source: 'local' | 'ci';
  /** From the run's `kind='review'` review, else from the run row. */
  verdict: string | null;
  score: number | null;
  summary: string | null;
  findings: MultiAgentFindingRecord[];
}

export interface MultiAgentRunHeader {
  id: string;
  prId: string;
  prNumber: number;
  prTitle: string;
  ranAt: Date;
  finishedAt: Date | null;
  /** In `ran_at, id` order. */
  runs: MultiAgentRunRecord[];
}

export interface MultiAgentRunReader {
  /** Null outside the workspace. */
  get(workspaceId: string, id: string): Promise<MultiAgentRunHeader | null>;
  /** The most recently started multi-agent run of the workspace. */
  latest(workspaceId: string): Promise<{ id: string; prId: string; prNumber: number } | null>;
}

/** A done local run counted in an agent estimate. */
export interface EstimateRunRecord {
  agentId: string;
  durationMs: number | null;
  costUsd: number | null;
}

export interface RunEstimateReader {
  /** The last `limit` done local runs of each workspace agent (newest first per agent). */
  lastDoneLocalRuns(workspaceId: string, limit: number): Promise<EstimateRunRecord[]>;
}
