/** Domain types of eval scoring. Own types: no shared contracts, no zod (onion `domain/` ring). */

export type CaseKind = 'must_find' | 'must_not_flag';

/** Lines are both set or both null (null = the whole file). Descriptive fields are shown, never scored. */
export interface Expectation {
  file: string;
  startLine: number | null;
  endLine: number | null;
  severity?: string | null;
  category?: string | null;
  title?: string | null;
}

/** A finding the engine kept after citation grounding. */
export interface KeptFinding {
  file: string;
  startLine: number;
  endLine: number;
}

/** A finding dropped by citation grounding, with the grounding reason. */
export interface DroppedFinding {
  file: string;
  startLine: number;
  endLine: number;
  reason: string;
}

export interface CaseAnswer {
  kept: readonly KeptFinding[];
  dropped: readonly DroppedFinding[];
}

export type FindingLabel = 'matched' | 'violation' | 'duplicate' | 'unlabelled';
export type ExpectationOutcome = 'matched' | 'missed' | 'clean' | 'violated';

export interface LabelledFinding {
  label: FindingLabel;
  /** Index of the expectation the label refers to; null for `unlabelled`. */
  expectationIndex: number | null;
}

export interface CaseScore {
  /** One outcome per expectation, in stored order. */
  outcomes: ExpectationOutcome[];
  /** One label per kept finding, in answer order. */
  labels: LabelledFinding[];
  expectedCount: number;
  /** Matched `must_find` expectations (0 for `must_not_flag`). */
  matched: number;
  /** Violated `must_not_flag` expectations (0 for `must_find`). */
  violated: number;
  duplicates: number;
  unlabelled: number;
  keptCount: number;
  droppedCount: number;
  passed: boolean;
}
