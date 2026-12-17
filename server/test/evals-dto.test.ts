import { describe, it, expect } from 'vitest';
import {
  AgentEvalCase,
  AgentEvalCaseList,
  AgentEvalCasePreview,
  AgentEvalComparison,
  AgentEvalDashboard,
  AgentEvalPrCases,
  AgentEvalRunDetail,
  AgentEvalRunList,
  AgentEvalRunSummary,
} from '@devdigest/shared';
import type { RunComparison } from '../src/modules/evals/application/compare-runs.js';
import type { RunDetail, RunSummary } from '../src/modules/evals/application/ports.js';
import type { EvalCase } from '../src/modules/evals/domain/case.js';
import {
  toCaseDto,
  toCaseListDto,
  toCasePreviewDto,
  toComparisonDto,
  toDashboardDto,
  toExpectation,
  toPrCasesDto,
  toRunDetailDto,
  toRunListDto,
  toRunSummaryDto,
} from '../src/modules/evals/http/dto.js';

/**
 * Each DTO is built from a domain object with EVERY optional and nullable field filled, with distinct
 * values, and must equal its own schema parse: zod strips unknown keys and rejects a missing one, so a
 * dropped, renamed or extra field fails here. No clock is read: all dates are literals.
 */
const T1 = new Date('2026-03-01T10:00:00.000Z');
const T2 = new Date('2026-03-02T11:30:00.000Z');
const T3 = new Date('2026-03-02T11:45:00.000Z');

const expectation = { file: 'src/a.ts', startLine: 11, endLine: 22, severity: 'high', category: 'bug', title: 'Null deref' };
const expectationDto = { file: 'src/a.ts', start_line: 11, end_line: 22, severity: 'high', category: 'bug', title: 'Null deref' };

const evalCase: EvalCase = {
  id: 'case-1',
  agentId: 'agent-1',
  name: 'Null deref in a',
  kind: 'must_find',
  state: 'confirmed',
  note: 'a note',
  prNumber: 7,
  prTitle: 'Fix a',
  prAuthor: 'ann',
  prBody: 'the body',
  diff: 'diff --git a/src/a.ts b/src/a.ts',
  expectations: [expectation],
  provenance: { findingId: 'f-1', repo: 'o/r', prNumber: 7, headSha: 'abc123', decision: 'accepted', diffSource: 'stored_patches' },
  contentHash: 'hash-1',
  createdAt: T1,
  updatedAt: T2,
};

const metrics = {
  recall: 0.5, precision: 0.25, grounding: 0.75, tp: 1, mustFindTotal: 2, fp: 3, kept: 4, dropped: 5,
  duplicates: 6, unlabelled: 7, passed: 8, scored: 9, errors: 10, total: 11,
};

const summary = (over: Partial<RunSummary> = {}): RunSummary => ({
  id: 'run-1', agentId: 'agent-1', agentName: 'Agent One', agentDeleted: true, agentVersion: 3, fingerprint: 'fp-1',
  scope: 'full', status: 'failed', failReason: 'interrupted', provider: 'openai', model: 'gpt-x', strategy: 'auto',
  datasetVersion: 'ds-1', caseCount: 11, metrics, done: 4, tokensIn: 100, tokensOut: 50, costUsd: 0.125,
  costComplete: false, durationMs: 1234, startedAt: T1, finishedAt: T2, ...over,
});

const labelled = {
  file: 'src/a.ts', startLine: 12, endLine: 14, severity: 'high', category: 'bug', title: 'T', rationale: 'R',
  suggestion: 'S', confidence: 0.9, label: 'matched' as const, expectationIndex: 0,
};

describe('evals DTOs equal their own schema parse', () => {
  it('AC-17: a saved case with PR meta, provenance and note keeps every field', () => {
    const dto = toCaseDto(evalCase);
    // nothing is dropped or added: the contract parse returns the same object
    expect(AgentEvalCase.parse(dto)).toEqual(dto);
    // camelCase fields are renamed, dates are ISO strings and the provenance is mapped field by field
    expect(dto).toMatchObject({
      agent_id: 'agent-1',
      pr: { number: 7, title: 'Fix a', author: 'ann', body: 'the body' },
      provenance: { finding_id: 'f-1', pr_number: 7, head_sha: 'abc123', diff_source: 'stored_patches' },
      content_hash: 'hash-1',
      created_at: '2026-03-01T10:00:00.000Z',
      updated_at: '2026-03-02T11:30:00.000Z',
    });
  });

  it('AC-17: a case without provenance and with absent optional expectation fields maps them to null', () => {
    const dto = toCaseDto({ ...evalCase, provenance: null, note: null, expectations: [{ file: 'x', startLine: null, endLine: null }] });
    // the contract parse accepts it unchanged
    expect(AgentEvalCase.parse(dto)).toEqual(dto);
    // an expectation without descriptive fields has explicit nulls, not missing keys
    expect(dto.expectations[0]).toEqual({ file: 'x', start_line: null, end_line: null, severity: null, category: null, title: null });
  });

  it('AC-03: the preview keeps agent, expectation, diff source and warnings', () => {
    const dto = toCasePreviewDto({
      findingId: 'f-1', agent: { id: 'agent-1', name: 'Agent One' }, name: 'n', kind: 'must_not_flag', state: 'draft',
      expectation, pr: { number: 7, title: 'Fix a', author: 'ann', body: 'b' }, diff: 'd', diffSource: 'stored_patches',
      warnings: ['stored_patches', 'head_changed'],
    });
    // nothing is dropped or added
    expect(AgentEvalCasePreview.parse(dto)).toEqual(dto);
    // the warnings arrive in order
    expect(dto.warnings).toEqual(['stored_patches', 'head_changed']);
  });

  it('AC-13: the PR card links map finding, case and agent ids', () => {
    const dto = toPrCasesDto({ cases: [{ findingId: 'f-1', caseId: 'c-1', agentId: 'a-1' }] });
    // nothing is dropped or added
    expect(AgentEvalPrCases.parse(dto)).toEqual(dto);
    // the three ids keep their meaning
    expect(dto.cases[0]).toEqual({ finding_id: 'f-1', case_id: 'c-1', agent_id: 'a-1' });
  });

  it('AC-66: the case list rows carry no diff and no PR body, and keep the latest result', () => {
    const { diff: _d, prBody: _b, ...item } = evalCase;
    const dto = toCaseListDto({
      cases: [{ ...item, latest: { runId: 'run-1', status: 'scored', errorReason: 'timeout', passed: false, expected: 2, got: 1, startedAt: T3, editedSince: true } }],
      confirmed: 5,
      passing: 3,
    });
    // nothing is dropped or added
    expect(AgentEvalCaseList.parse(dto)).toEqual(dto);
    // the list never exposes the diff or the PR body
    expect(Object.keys(dto.cases[0]!)).not.toContain('diff');
    // the latest result keeps every field and the edit flag
    expect(dto.cases[0]!.latest).toEqual({
      run_id: 'run-1', status: 'scored', error_reason: 'timeout', passed: false, expected: 2, got: 1, edited_since: true,
      started_at: '2026-03-02T11:45:00.000Z',
    });
  });

  it('AC-54: the run summary maps every metric, including must_find_total and cost_usd', () => {
    const dto = toRunSummaryDto(summary());
    // nothing is dropped or added
    expect(AgentEvalRunSummary.parse(dto)).toEqual(dto);
    // camelCase metric and cost names become the contract's snake_case ones
    expect(dto).toMatchObject({ cost_usd: 0.125, cost_complete: false, agent_deleted: true, dataset_version: 'ds-1', metrics: { must_find_total: 2, tp: 1, fp: 3 } });
  });

  it('AC-54: a running run has null metrics, duration and finish time', () => {
    const dto = toRunSummaryDto(summary({ status: 'running', failReason: null, metrics: null, durationMs: null, finishedAt: null, costUsd: null }));
    // the nullable fields stay null and the parse accepts them
    expect(AgentEvalRunSummary.parse(dto)).toEqual(dto);
  });

  it('AC-65: the run list keeps runs, usable runs and the newer full run', () => {
    const dto = toRunListDto({ runs: [summary()], usable: [summary({ id: 'run-2' })], newerFull: { id: 'run-3', status: 'running' } });
    // nothing is dropped or added
    expect(AgentEvalRunList.parse(dto)).toEqual(dto);
    // the newer full run is renamed to newer_full
    expect(dto.newer_full).toEqual({ id: 'run-3', status: 'running' });
  });

  const detail = (): RunDetail => ({
    run: summary(),
    snapshot: { systemPrompt: 'be strict', skills: [{ id: 's-1', name: 'Skill', version: 2, order: 1, text: 'skill text' }] },
    cases: [
      {
        caseId: 'c-1', name: 'n', kind: 'must_find', position: 0, contentHash: 'h',
        pr: { number: 7, title: 'Fix a', author: 'ann', body: 'b' }, diff: 'the diff',
        expectations: [{ ...expectation, outcome: 'matched' }],
        status: 'scored', errorReason: 'timeout', passed: true, expected: 1, got: 2,
        kept: [labelled],
        dropped: [{ file: 'src/b.ts', startLine: 3, endLine: 4, severity: 'low', category: 'style', title: 'D', rationale: 'DR', suggestion: null, confidence: 0.4, reason: 'not in diff' }],
        durationMs: 99, tokensIn: 10, tokensOut: 20, costUsd: 0.5,
      },
    ],
  });

  it('AC-28: the full run detail keeps snapshot, kept and dropped findings and every case field', () => {
    const dto = toRunDetailDto(detail());
    // nothing is dropped or added
    expect(AgentEvalRunDetail.parse(dto)).toEqual(dto);
    // findings keep their line numbers apart, the label and the grounding reason
    expect(dto.cases[0]).toMatchObject({
      kept: [{ start_line: 12, end_line: 14, label: 'matched', expectation_index: 0, confidence: 0.9 }],
      dropped: [{ start_line: 3, end_line: 4, reason: 'not in diff', suggestion: null }],
      content_hash: 'h',
      duration_ms: 99,
    });
  });

  it('AC-54: the progress view keeps snapshot, diff and PR null', () => {
    const d = detail();
    d.snapshot = null;
    d.cases[0]!.pr = null;
    d.cases[0]!.diff = null;
    const dto = toRunDetailDto(d);
    // nothing is dropped or added
    expect(AgentEvalRunDetail.parse(dto)).toEqual(dto);
    // the heavy parts are null, not missing
    expect([dto.snapshot, dto.cases[0]!.pr, dto.cases[0]!.diff]).toEqual([null, null, null]);
  });

  it('AC-61: the comparison maps shared deltas, config changes and the prompt diff to top level', () => {
    const delta = (o: number | null, n: number | null) => ({ old: o, new: n, delta: o !== null && n !== null ? n - o : null, reason: null });
    const comparison: RunComparison = {
      oldId: 'run-1', newId: 'run-2', sharedCases: 4,
      shared: { recall: delta(0.5, 0.75), precision: delta(0.25, 0.5), grounding: delta(1, 1), passed: delta(2, 3), costUsd: { old: 1, new: null, delta: null, reason: 'cost_unknown' } },
      warnings: ['dataset_differs', 'old_has_errors'],
      sameConfiguration: false,
      config: {
        provider: { old: 'openai', new: 'anthropic', changed: true },
        model: { old: 'a', new: 'b', changed: true },
        strategy: { old: 'auto', new: 'auto', changed: false },
        skills: [{ id: 's-1', name: 'Skill', change: 'reordered_and_changed' }],
        promptDiff: [{ kind: 'same', text: 'x' }, { kind: 'added', text: 'y' }, { kind: 'removed', text: 'z' }],
      },
      old: summary(),
      new: summary({ id: 'run-2', startedAt: T2 }),
      promote: {
        old: { available: true, reason: null, skillsNotRestored: ['Skill'] },
        new: { available: false, reason: 'already_current', skillsNotRestored: [] },
      },
      agentVersion: 7,
    };
    const dto = toComparisonDto(comparison);
    // nothing is dropped or added
    expect(AgentEvalComparison.parse(dto)).toEqual(dto);
    // the shared counts, the unknown cost with its reason and the prompt diff sit where the contract puts them
    expect(dto).toMatchObject({
      shared_cases: 4,
      shared: { cost_usd: { old: 1, new: null, delta: null, reason: 'cost_unknown' } },
      prompt_diff: [{ kind: 'same', text: 'x' }, { kind: 'added', text: 'y' }, { kind: 'removed', text: 'z' }],
      config: { skills: [{ change: 'reordered_and_changed' }] },
      same_configuration: false,
      // AC-88: the promote data keeps its names and snake_case keys
      promote: {
        old: { available: true, reason: null, agent_version: 7, skills_not_restored: ['Skill'] },
        new: { available: false, reason: 'already_current', agent_version: 7, skills_not_restored: [] },
      },
    });
  });

  it('AC-71: the dashboard keeps agents with their latest run and the recent runs', () => {
    const dto = toDashboardDto({
      agents: [
        { id: 'a-1', name: 'A', provider: 'openai', model: 'm', latest: summary(), newerFull: { id: 'run-9', status: 'failed' } },
        { id: 'a-2', name: 'B', provider: 'anthropic', model: 'n', latest: null, newerFull: null },
      ],
      runs: [summary({ agentDeleted: true })],
    });
    // nothing is dropped or added
    expect(AgentEvalDashboard.parse(dto)).toEqual(dto);
    // an agent that never ran has null latest and null newer_full
    expect(dto.agents[1]).toEqual({ id: 'a-2', name: 'B', provider: 'anthropic', model: 'n', latest: null, newer_full: null });
  });

  it('AC-18: an expectation from a request body maps back to the domain names', () => {
    // snake_case lines come back as startLine and endLine, in the same order
    expect(toExpectation(expectationDto)).toEqual(expectation);
  });
});
