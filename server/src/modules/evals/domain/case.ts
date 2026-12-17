import type { CaseKind, Expectation } from './types.js';

export type CaseState = 'draft' | 'confirmed';
/** The user's decision on a finding at the moment of conversion. */
export type FindingDecision = 'accepted' | 'dismissed';

export type DiffSource = 'clone' | 'stored_patches';

export interface CaseProvenance {
  findingId: string;
  repo: string;
  prNumber: number;
  headSha: string;
  decision: FindingDecision;
  diffSource: DiffSource;
}

export interface EvalCase {
  id: string;
  agentId: string;
  name: string;
  kind: CaseKind;
  state: CaseState;
  note: string | null;
  prNumber: number | null;
  prTitle: string;
  prAuthor: string | null;
  prBody: string | null;
  /** The frozen diff text. */
  diff: string;
  expectations: Expectation[];
  provenance: CaseProvenance | null;
  contentHash: string;
  createdAt: Date;
  updatedAt: Date;
}

/** Accepted: the agent was right, so it should find it again. Dismissed: it should stay silent. */
export function kindOf(decision: FindingDecision): CaseKind {
  return decision === 'accepted' ? 'must_find' : 'must_not_flag';
}

/** `must_find` is created confirmed; `must_not_flag` waits for an explicit confirmation. */
export function initialState(kind: CaseKind): CaseState {
  return kind === 'must_find' ? 'confirmed' : 'draft';
}
