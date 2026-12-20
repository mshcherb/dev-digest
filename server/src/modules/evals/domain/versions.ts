import { normalizePath, normalizeRange } from './overlap.js';
import type { CaseKind, Expectation } from './types.js';

/** Injected hash: hex digest of the UTF-8 text. */
export type Sha256 = (text: string) => string;

export interface FrozenInput {
  diff: string;
  prNumber: number | null;
  prTitle: string;
  prAuthor: string | null;
  prBody: string | null;
}

export interface HashableCase {
  kind: CaseKind;
  input: FrozenInput;
  expectations: readonly Expectation[];
}

/** First 8 hex characters, the form shown to the user. */
export function shortHash(hex: string): string {
  return hex.slice(0, 8);
}

/*
 * Every canonical text is `JSON.stringify` of nested arrays of strings, numbers and null, with a
 * tag as the first item. JSON quotes and escapes each value, so no value, whatever it holds, can
 * move a boundary between fields: two different inputs never give the same text.
 */

type Row = readonly [string, number | null, number | null];

function expectationRows(expectations: readonly Expectation[]): Row[] {
  const rows = expectations.map((e): Row => {
    const range = normalizeRange(e.startLine, e.endLine);
    return [normalizePath(e.file), range?.start ?? null, range?.end ?? null];
  });
  const cmpNum = (a: number | null, b: number | null) => (a ?? -1) - (b ?? -1);
  return rows.sort(
    (a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0) || cmpNum(a[1], b[1]) || cmpNum(a[2], b[2]),
  );
}

/** Kind, frozen input, and the normalised, sorted file and lines of the expectations. No name, note or descriptive field. */
export function caseContentHash(c: HashableCase, sha256: Sha256): string {
  const i = c.input;
  return sha256(
    JSON.stringify(['eval-case-v1', c.kind, [i.diff, i.prNumber, i.prTitle, i.prAuthor, i.prBody], expectationRows(c.expectations)]),
  );
}

/** Ids and content hashes of the confirmed cases, in any order. Drafts are not part of a dataset. */
export function datasetVersion(
  cases: readonly { id: string; state: 'draft' | 'confirmed'; contentHash: string }[],
  sha256: Sha256,
): string {
  const pairs = cases
    .filter((c) => c.state === 'confirmed')
    .map((c): [string, string] => [c.id, c.contentHash])
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0));
  return sha256(JSON.stringify(['eval-dataset-v1', pairs]));
}

export interface FingerprintInput {
  provider: string;
  model: string;
  systemPrompt: string;
  strategy: string;
  /** Rendered text of each enabled linked skill, in prompt order (name, type, description, body). */
  skillTexts: readonly string[];
}

/** What reaches the model request. The agent's name and version are not part of it. */
export function configurationFingerprint(f: FingerprintInput, sha256: Sha256): string {
  return sha256(
    JSON.stringify(['eval-config-v1', f.provider, f.model, f.systemPrompt, f.strategy, [...f.skillTexts]]),
  );
}
