/** Ports of the evals module. Each step adds the ports it defines; implementations live in `infrastructure/`. */

import type { Clock } from '../../../kernel/ports.js';
import type { DiffSource, EvalCase, CaseState } from '../domain/case.js';
import type { Expectation } from '../domain/types.js';

/** Reads a unified diff as text. */
export interface DiffInspector {
  /**
   * The section of one file, matched by exact path, or null when the diff has no section with
   * hunks for that path. One trailing newline is dropped. Never falls back to the whole diff.
   */
  sectionFor(raw: string, path: string): string | null;
  /** Files with hunks and the new-side lines their hunks cover (the lines the grounding gate accepts). */
  files(raw: string): { path: string; lines: Set<number> }[];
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
  update(workspaceId: string, caseId: string, change: EvalCaseChange): Promise<EvalCase | null>;
  setState(workspaceId: string, caseId: string, state: CaseState, updatedAt: Date): Promise<EvalCase | null>;
  /** True when a case was removed. Runs and results stay. */
  delete(workspaceId: string, caseId: string): Promise<boolean>;
  /** Cases made from findings of one PR, found by the repository and number recorded in their provenance. */
  listByPull(workspaceId: string, repoFullName: string, prNumber: number): Promise<PrCaseLink[]>;
}

export type { Clock };
