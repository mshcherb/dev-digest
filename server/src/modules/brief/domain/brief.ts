/**
 * Domain types of the PR brief. Own types on purpose: the wire contract
 * (`PrBrief` in `@devdigest/shared`) is mapped in `http/` and `infrastructure/`.
 */
import type { SECTION_NAMES } from './constants.js';

export type SectionName = (typeof SECTION_NAMES)[number];
export type CutStage = 'cap' | 'budget';

export interface SectionCut {
  section: SectionName;
  stage: CutStage;
}

/** One missing, degraded or cut input (vocabulary: `domain/missing.ts`). */
export interface MissingInput {
  input: string;
  reason: string;
}

export type RiskSeverity = 'high' | 'medium' | 'low';

export interface AnswerRisk {
  kind: string;
  title: string;
  explanation: string;
  severity: RiskSeverity;
  /** `path`, `path:line` or `path:start-end`. */
  fileRefs: string[];
}

export interface FocusItem {
  file: string;
  line: number | null;
  reason: string;
}

/** What the model returns, validated by the gateway. */
export interface BriefAnswer {
  summary: string;
  risks: AnswerRisk[];
  reviewFocus: FocusItem[];
}

export interface RisksWrapper {
  risks: AnswerRisk[];
}

/** A brief after grounding and caps, without its meta. */
export interface GroundedBrief {
  summary: string;
  risks: RisksWrapper;
  reviewFocus: FocusItem[];
}

export interface DroppedCounts {
  risks: number;
  reviewFocus: number;
}

export interface BriefMeta {
  headSha: string;
  filesFingerprint: string;
  generatedAt: string;
  provider: string;
  model: string;
  tokensIn: number;
  tokensOut: number;
  costUsd: number | null;
  attempts: number;
  missingInputs: MissingInput[];
  dropped: DroppedCounts;
}

export interface StoredBrief extends GroundedBrief {
  meta: BriefMeta;
}

export interface PullFile {
  path: string;
  additions: number;
  deletions: number;
  /** Unified patch of the file; null or empty for a binary or too large file. */
  patch: string | null;
}

/** One consistent PR state: description, files and head SHA read together. */
export interface PullSnapshot {
  repoId: string;
  owner: string;
  name: string;
  title: string;
  body: string;
  headSha: string;
  files: PullFile[];
}
