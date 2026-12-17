/**
 * Eval case rules (domain ring): kind and state from the decision, expectation validation,
 * the proposal from a finding, and the canonical texts behind the content hash, the dataset
 * version and the configuration fingerprint. Pure: the hash is injected.
 */
import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import { FindingKind, type Finding, type UnifiedDiff } from '@devdigest/shared';
import { groundFindings } from '@devdigest/reviewer-core';
import { kindOf, initialState } from '../src/modules/evals/domain/case.js';
import { validateExpectations } from '../src/modules/evals/domain/expectations.js';
import {
  FULL_FILE_KINDS,
  isFullFileKind,
  proposeExpectation,
  proposeName,
} from '../src/modules/evals/domain/proposal.js';
import {
  caseContentHash,
  configurationFingerprint,
  datasetVersion,
  shortHash,
  type FrozenInput,
} from '../src/modules/evals/domain/versions.js';
import { ValidationError } from '../src/kernel/errors.js';
import type { Expectation } from '../src/modules/evals/domain/types.js';

const sha256 = (text: string): string => createHash('sha256').update(text, 'utf8').digest('hex');

const exp = (file: string, startLine: number | null, endLine: number | null): Expectation => ({
  file,
  startLine,
  endLine,
});
const FILES = [{ path: 'src/a.ts', lines: new Set([10, 11, 12, 13, 14, 30]) }];

/** Run `validateExpectations` and return the details of the ValidationError it throws. */
function rejection(expectations: Expectation[]): { expectation: number; reason: string } {
  try {
    validateExpectations(expectations, FILES);
  } catch (e) {
    expect(e).toBeInstanceOf(ValidationError);
    expect((e as ValidationError).code).toBe('validation_error');
    return (e as ValidationError).details as { expectation: number; reason: string };
  }
  throw new Error('expected a ValidationError');
}

describe('kind and state', () => {
  it('AC-04: an accepted finding gives a confirmed must_find case', () => {
    // Accepted means the agent was right: the case asks the agent to find it again.
    expect(kindOf('accepted')).toBe('must_find');
    expect(initialState('must_find')).toBe('confirmed');
  });

  it('AC-05: a dismissed finding gives a draft must_not_flag case', () => {
    // Dismissed means a false positive: the case asks for silence, and waits for confirmation.
    expect(kindOf('dismissed')).toBe('must_not_flag');
    expect(initialState('must_not_flag')).toBe('draft');
  });
});

describe('validateExpectations', () => {
  it('AC-19: a valid range, a whole-file expectation and two distinct ranges are accepted', () => {
    // Whole file = both lines null; the range touches the hunk lines 10-14.
    expect(() =>
      validateExpectations([exp('src/a.ts', 12, 20), exp('src/a.ts', null, null), exp('src/a.ts', 30, 30)], FILES),
    ).not.toThrow();
  });

  it('AC-19: a file outside the frozen diff names the expectation', () => {
    // Index 1 is the bad one; the index is the 0-based position in the sent list.
    expect(rejection([exp('src/a.ts', 10, 11), exp('src/other.ts', 1, 2)])).toEqual({
      expectation: 1,
      reason: 'unknown_file',
    });
  });

  it('AC-19: path normalisation applies to the file name', () => {
    // `./src/a.ts` and `src\a.ts` name the same file as `src/a.ts`.
    expect(() => validateExpectations([exp('./src/a.ts', 10, 11)], FILES)).not.toThrow();
    expect(() => validateExpectations([exp('src\\a.ts', 10, 11)], FILES)).not.toThrow();
  });

  it('AC-19: exactly one null line is rejected', () => {
    expect(rejection([exp('src/a.ts', 10, null)])).toEqual({ expectation: 0, reason: 'one_null_line' });
    expect(rejection([exp('src/a.ts', null, 10)])).toEqual({ expectation: 0, reason: 'one_null_line' });
  });

  it('AC-19: a line below 1 is rejected', () => {
    expect(rejection([exp('src/a.ts', 0, 12)])).toEqual({ expectation: 0, reason: 'line_below_1' });
    expect(rejection([exp('src/a.ts', 10, -3)])).toEqual({ expectation: 0, reason: 'line_below_1' });
  });

  it('AC-19: a start after the end is rejected', () => {
    expect(rejection([exp('src/a.ts', 14, 10)])).toEqual({ expectation: 0, reason: 'start_after_end' });
  });

  it('AC-19: a non-integer line is rejected', () => {
    expect(rejection([exp('src/a.ts', 10.5, 12)])).toEqual({ expectation: 0, reason: 'line_not_integer' });
  });

  it('AC-19: a range that touches no hunk line is rejected', () => {
    // Lines 15-29 sit between two hunk lines and cover none of them.
    expect(rejection([exp('src/a.ts', 15, 29)])).toEqual({ expectation: 0, reason: 'no_hunk_line' });
  });

  it('AC-19: the same normalised file and range as an earlier expectation is rejected at the later index', () => {
    expect(rejection([exp('src/a.ts', 10, 12), exp('./src/a.ts', 10, 12)])).toEqual({
      expectation: 1,
      reason: 'duplicate',
    });
    expect(rejection([exp('src/a.ts', null, null), exp('src/a.ts', null, null)])).toEqual({
      expectation: 1,
      reason: 'duplicate',
    });
  });

  it('AC-19: an end line of 2 000 000 000 is checked at once, not walked', () => {
    // The end is user input: a loop from start to end would run for minutes. A scan of the hunk lines is instant.
    const started = Date.now();
    expect(rejection([exp('src/a.ts', 100, 2_000_000_000)])).toEqual({ expectation: 0, reason: 'no_hunk_line' });
    expect(() => validateExpectations([exp('src/a.ts', 1, 2_000_000_000)], FILES)).not.toThrow();
    expect(Date.now() - started).toBeLessThan(1000);
  });

  it('AC-19: the error carries only the index and the reason, no file text', () => {
    // Details are safe to show and to log.
    const details = rejection([exp('src/secret-name.ts', 1, 2)]);
    expect(Object.keys(details).sort()).toEqual(['expectation', 'reason']);
  });
});

describe('proposal from a finding (AC-91)', () => {
  const lines = new Set([10, 11, 12]);
  const finding = (kind: string | null, startLine: number, endLine: number) => ({
    title: 'Leaked token',
    file: 'src/a.ts',
    startLine,
    endLine,
    kind,
    severity: 'high',
    category: 'security',
  });

  it('AC-91: a normal finding inside a hunk proposes its own range with its descriptive fields', () => {
    expect(proposeExpectation(finding('finding', 11, 12), lines)).toEqual({
      file: 'src/a.ts',
      startLine: 11,
      endLine: 12,
      severity: 'high',
      category: 'security',
      title: 'Leaked token',
    });
  });

  it('AC-91: secret_leak outside every hunk is not refused and proposes the whole file', () => {
    const e = proposeExpectation(finding('secret_leak', 90, 91), lines);
    expect(e.startLine).toBeNull();
    expect(e.endLine).toBeNull();
    expect(e.file).toBe('src/a.ts');
  });

  it('AC-91: a full-file kind inside a hunk keeps its lines', () => {
    expect(proposeExpectation(finding('hook', 10, 10), lines).startLine).toBe(10);
  });

  it('AC-10: a normal finding outside every hunk is refused with eval_finding_not_in_diff', () => {
    // The pull request moved after the review: the finding no longer lies in the diff.
    try {
      proposeExpectation(finding('finding', 90, 91), lines);
      throw new Error('expected a refusal');
    } catch (e) {
      expect((e as { code?: string }).code).toBe('eval_finding_not_in_diff');
    }
    // A finding without a kind is a normal one.
    expect(() => proposeExpectation(finding(null, 90, 91), lines)).toThrow();
  });

  it('AC-10: a reversed or huge finding range is checked against the hunk lines, not walked', () => {
    expect(proposeExpectation(finding('finding', 12, 10), lines).startLine).toBe(12);
    expect(() => proposeExpectation(finding('finding', 50, 2_000_000_000), lines)).toThrow();
  });

  it('AC-91: FULL_FILE_KINDS agrees with groundFindings for every FindingKind', () => {
    // The grounding gate keeps these kinds without a hunk; the proposal must treat the same kinds alike.
    const diff: UnifiedDiff = {
      raw: '',
      files: [
        {
          path: 'src/a.ts',
          additions: 1,
          deletions: 0,
          hunks: [{ file: 'src/a.ts', oldStart: 1, oldLines: 1, newStart: 1, newLines: 1, newLineNumbers: [1] }],
        },
      ],
    };
    for (const kind of FindingKind.options) {
      const f = {
        id: 'f',
        severity: 'low',
        category: 'bug',
        title: 't',
        file: 'src/a.ts',
        start_line: 500,
        end_line: 501,
        rationale: 'r',
        confidence: 0.5,
        kind,
      } as unknown as Finding;
      const keptWithoutHunk = groundFindings([f], diff).kept.length === 1;
      expect(isFullFileKind(kind), kind).toBe(keptWithoutHunk);
    }
    expect([...FULL_FILE_KINDS].sort()).toEqual(['hook', 'lethal_trifecta', 'phantom', 'secret_leak']);
  });

  it('AC-06: the proposed name is the finding title, cut to 200 characters, or the file when empty', () => {
    expect(proposeName({ title: '  Leaked token  ', file: 'src/a.ts' })).toBe('Leaked token');
    expect(proposeName({ title: 'x'.repeat(500), file: 'src/a.ts' })).toHaveLength(200);
    expect(proposeName({ title: '   ', file: 'src/a.ts' })).toBe('src/a.ts');
  });
});

describe('content hash, dataset version, fingerprint', () => {
  const input: FrozenInput = { diff: 'diff --git a/x b/x\n+one\n', prNumber: 7, prTitle: 'T', prAuthor: 'ann', prBody: 'B' };
  const base = { kind: 'must_find' as const, input, expectations: [exp('src/a.ts', 10, 12), exp('src/b.ts', null, null)] };

  it('AC-23: the content hash ignores the order and the form of expectations and their descriptive fields', () => {
    const h = caseContentHash(base, sha256);
    const reordered = { ...base, expectations: [base.expectations[1]!, base.expectations[0]!] };
    expect(caseContentHash(reordered, sha256)).toBe(h);
    const described = {
      ...base,
      expectations: [
        { ...exp('./src/a.ts', 12, 10), severity: 'high', category: 'bug', title: 'Anything' },
        exp('src\\b.ts', null, null),
      ],
    };
    expect(caseContentHash(described, sha256)).toBe(h);
  });

  it('AC-23: the content hash changes with the kind, the frozen input and the file or lines', () => {
    const h = caseContentHash(base, sha256);
    expect(caseContentHash({ ...base, kind: 'must_not_flag' }, sha256)).not.toBe(h);
    for (const patch of [
      { diff: input.diff + '+two\n' },
      { prNumber: 8 },
      { prNumber: null },
      { prTitle: 'T2' },
      { prAuthor: null },
      { prBody: null },
      { prBody: '' },
    ]) {
      expect(caseContentHash({ ...base, input: { ...input, ...patch } }, sha256), JSON.stringify(patch)).not.toBe(h);
    }
    expect(caseContentHash({ ...base, expectations: [exp('src/a.ts', 10, 13), base.expectations[1]!] }, sha256)).not.toBe(h);
    expect(caseContentHash({ ...base, expectations: [exp('src/c.ts', 10, 12), base.expectations[1]!] }, sha256)).not.toBe(h);
    expect(caseContentHash({ ...base, expectations: [base.expectations[0]!] }, sha256)).not.toBe(h);
  });

  it('AC-23: two different inputs never share a canonical text, also with separators inside a value', () => {
    // A value that holds what another encoding would use as a separator must not blur two fields.
    const a = caseContentHash({ ...base, input: { ...input, prTitle: 'a', prAuthor: 'b' } }, sha256);
    const b = caseContentHash({ ...base, input: { ...input, prTitle: 'a","b', prAuthor: null } }, sha256);
    const c = caseContentHash({ ...base, input: { ...input, prTitle: 'a\nb', prAuthor: null } }, sha256);
    const d = caseContentHash({ ...base, input: { ...input, diff: 'x', prTitle: 'yz' } }, sha256);
    const e = caseContentHash({ ...base, input: { ...input, diff: 'xy', prTitle: 'z' } }, sha256);
    expect(new Set([a, b, c, d, e]).size).toBe(5);
    const f = caseContentHash({ ...base, expectations: [exp('a:1', 2, 3)] }, sha256);
    const g = caseContentHash({ ...base, expectations: [exp('a', 1, 2)] }, sha256);
    expect(f).not.toBe(g);
  });

  const cases = [
    { id: 'c1', state: 'confirmed' as const, contentHash: 'h1' },
    { id: 'c2', state: 'confirmed' as const, contentHash: 'h2' },
  ];

  it('AC-23: the dataset version ignores order and drafts, and changes with a content change, add or delete', () => {
    const v = datasetVersion(cases, sha256);
    expect(datasetVersion([cases[1]!, cases[0]!], sha256)).toBe(v);
    expect(datasetVersion([...cases, { id: 'c3', state: 'draft', contentHash: 'h3' }], sha256)).toBe(v);
    expect(datasetVersion([cases[0]!, { ...cases[1]!, contentHash: 'h2b' }], sha256)).not.toBe(v);
    expect(datasetVersion([...cases, { id: 'c3', state: 'confirmed', contentHash: 'h3' }], sha256)).not.toBe(v);
    expect(datasetVersion([cases[0]!], sha256)).not.toBe(v);
  });

  it('AC-23: returning to the old content returns the old dataset version', () => {
    const v = datasetVersion(cases, sha256);
    const edited = datasetVersion([cases[0]!, { ...cases[1]!, contentHash: 'other' }], sha256);
    expect(edited).not.toBe(v);
    expect(datasetVersion([cases[0]!, { ...cases[1]!, contentHash: 'h2' }], sha256)).toBe(v);
  });

  it('AC-23: a rename or a note cannot change the dataset version, since neither is an input', () => {
    // The version takes only id, state and content hash; the content hash takes no name and no note.
    const renamed = { ...cases[0]!, name: 'new name', note: 'a note' };
    expect(datasetVersion([renamed, cases[1]!], sha256)).toBe(datasetVersion(cases, sha256));
  });

  it('AC-23: an id and a hash that move a separator between them give different versions', () => {
    const one = datasetVersion([{ id: 'a:b', state: 'confirmed', contentHash: 'c' }], sha256);
    const two = datasetVersion([{ id: 'a', state: 'confirmed', contentHash: 'b:c' }], sha256);
    const three = datasetVersion([{ id: 'a', state: 'confirmed', contentHash: 'b' }, { id: 'c', state: 'confirmed', contentHash: 'd' }], sha256);
    const four = datasetVersion([{ id: 'a', state: 'confirmed', contentHash: 'b\nc:d' }], sha256);
    expect(new Set([one, two, three, four]).size).toBe(4);
  });

  it('AC-23: the short form is the first 8 hex characters', () => {
    expect(shortHash('3fa9c1d2e5f60718')).toBe('3fa9c1d2');
    expect(shortHash(datasetVersion(cases, sha256))).toMatch(/^[0-9a-f]{8}$/);
  });

  const cfg = {
    provider: 'openai',
    model: 'gpt-x',
    systemPrompt: 'You review code.',
    strategy: 'single-pass',
    skillTexts: ['## Skill: a\nbody a', '## Skill: b\nbody b'],
  };

  it('AC-29: another skill body, order, name, link or enabled state changes the fingerprint', () => {
    const f = configurationFingerprint(cfg, sha256);
    expect(configurationFingerprint({ ...cfg, skillTexts: ['## Skill: a\nbody a2', cfg.skillTexts[1]!] }, sha256)).not.toBe(f);
    expect(configurationFingerprint({ ...cfg, skillTexts: [cfg.skillTexts[1]!, cfg.skillTexts[0]!] }, sha256)).not.toBe(f);
    expect(configurationFingerprint({ ...cfg, skillTexts: ['## Skill: z\nbody a', cfg.skillTexts[1]!] }, sha256)).not.toBe(f);
    expect(configurationFingerprint({ ...cfg, skillTexts: [cfg.skillTexts[0]!] }, sha256)).not.toBe(f);
    expect(configurationFingerprint({ ...cfg, skillTexts: [] }, sha256)).not.toBe(f);
    expect(configurationFingerprint({ ...cfg, provider: 'anthropic' }, sha256)).not.toBe(f);
    expect(configurationFingerprint({ ...cfg, model: 'gpt-y' }, sha256)).not.toBe(f);
    expect(configurationFingerprint({ ...cfg, systemPrompt: 'You review.' }, sha256)).not.toBe(f);
    expect(configurationFingerprint({ ...cfg, strategy: 'map-reduce' }, sha256)).not.toBe(f);
  });

  it('AC-29: an agent rename is not an input, so the fingerprint is the same', () => {
    // The input type has no agent name; extra properties are not read.
    const f = configurationFingerprint(cfg, sha256);
    expect(configurationFingerprint({ ...cfg, agentName: 'Renamed' } as typeof cfg, sha256)).toBe(f);
  });

  it('AC-29: skill texts that move a boundary between them give different fingerprints', () => {
    const a = configurationFingerprint({ ...cfg, skillTexts: ['ab', 'c'] }, sha256);
    const b = configurationFingerprint({ ...cfg, skillTexts: ['a', 'bc'] }, sha256);
    const c = configurationFingerprint({ ...cfg, skillTexts: ['ab\nc'] }, sha256);
    const d = configurationFingerprint({ ...cfg, systemPrompt: 'x', strategy: 'yz' }, sha256);
    const e = configurationFingerprint({ ...cfg, systemPrompt: 'xy', strategy: 'z' }, sha256);
    expect(new Set([a, b, c, d, e]).size).toBe(5);
  });
});
