// Covers:
// - AC-76 / Shared agreements item 2: every contract file in COPIES is byte-identical in the server and client vendor copies
// - AC-76: both barrels export the agent-evals contract, and no AgentEval name collides with an old Eval name
// - AC-76, AC-88, AC-28: samples of each agent-evals response shape parse, input limits hold, run summaries carry their configuration
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as shared from '../src/vendor/shared/index.js';
import {
  AgentEvalCase,
  AgentEvalCaseFromFinding,
  AgentEvalCaseList,
  AgentEvalCasePreview,
  AgentEvalCaseRow,
  AgentEvalCaseUpdate,
  AgentEvalComparison,
  AgentEvalDashboard,
  AgentEvalExpectation,
  AgentEvalPrCases,
  AgentEvalRunDetail,
  AgentEvalRunList,
  AgentEvalRunStart,
  AgentEvalRunStarted,
  AgentEvalRunSummary,
} from '../src/vendor/shared/contracts/agent-evals.js';

const read = (rel: string) => readFileSync(resolve(__dirname, rel));
const UUID = '33333333-3333-4333-8333-333333333333';
const NOW = '2026-12-17T10:00:00.000Z';

const metrics = {
  recall: 0.5, precision: null, grounding: 0.8, tp: 1, must_find_total: 2, fp: 0, kept: 5,
  dropped: 1, duplicates: 0, unlabelled: 1, passed: 1, scored: 2, errors: 1, total: 3,
};
const expectation = { file: 'src/a.ts', start_line: 3, end_line: 5, severity: 'WARNING', category: 'bug', title: 't' };
const pr = { number: 7, title: 'T', author: 'me', body: null };
const summary = {
  id: UUID, agent_id: UUID, agent_name: 'Agent', agent_deleted: false, agent_version: 7,
  fingerprint: 'a1b2c3d4', scope: 'full', status: 'completed_with_errors', fail_reason: null,
  provider: 'openai', model: 'gpt-x', strategy: 'single-pass', dataset_version: '3fa9c1d2',
  case_count: 3, metrics, done: 3, tokens_in: 10, tokens_out: 5, cost_usd: null, cost_complete: false,
  duration_ms: 1200, started_at: NOW, finished_at: NOW,
};
const caseFull = {
  id: UUID, agent_id: UUID, name: 'n', kind: 'must_find', state: 'confirmed', note: null, pr,
  diff: 'diff --git a/x b/x', expectations: [expectation], provenance: {
    finding_id: UUID, repo: 'o/r', pr_number: 7, head_sha: 'abc', decision: 'accepted', diff_source: 'clone',
  },
  content_hash: 'h', created_at: NOW, updated_at: NOW,
};
const { diff: _d, pr: _p, ...caseNoDiff } = caseFull;
const latest = {
  run_id: UUID, status: 'scored', error_reason: null, passed: true, expected: 1, got: 1,
  edited_since: false, started_at: NOW,
};
const finding = {
  file: 'src/a.ts', start_line: 3, end_line: 4, severity: 'WARNING', category: 'bug', title: 'x',
  rationale: 'r', suggestion: null, confidence: 0.9,
};
const caseResult = {
  case_id: UUID, name: 'n', kind: 'must_find', position: 0, content_hash: 'h', pr, diff: 'd',
  expectations: [{ ...expectation, outcome: 'matched' }], status: 'scored', error_reason: null,
  passed: true, expected: 1, got: 1,
  kept: [{ ...finding, label: 'matched', expectation_index: 0 }],
  dropped: [{ ...finding, reason: 'lines do not intersect' }],
  duration_ms: 5, tokens_in: 1, tokens_out: 2, cost_usd: 0.01,
};
const delta = { old: 0.5, new: 0.75, delta: 0.25, reason: null };

describe('shared agent-evals contract', () => {
  // Paths are relative to `vendor/shared/`. Later groups append `contracts/eval-ci.ts` and `adapters.ts`.
  const COPIES = [
    'contracts/agent-evals.ts',
    'contracts/eval-ci.ts',
    'contracts/observability.ts',
    'contracts/platform.ts',
    'contracts/review-api.ts',
    'contracts/trace.ts',
    'adapters.ts',
  ];

  it.each(COPIES)('AC-76 / Shared agreements item 2: server and client %s are byte-identical', (file) => {
    const server = read(`../src/vendor/shared/${file}`);
    const client = read(`../../client/src/vendor/shared/${file}`);
    expect(client.equals(server)).toBe(true);
  });

  it('AC-76: both barrels export the contract', () => {
    // A one-sided barrel edit would hide the shapes from one package.
    const line = "export * from './contracts/agent-evals.js';";
    expect(read('../src/vendor/shared/index.ts').toString()).toContain(line);
    expect(read('../../client/src/vendor/shared/index.ts').toString()).toContain(line);
    expect(shared).toHaveProperty('AgentEvalRunSummary');
  });

  it('AC-76: no AgentEval name equals an old Eval name', () => {
    // The barrel `export *` would silently drop a duplicate name.
    const old = [
      'EvalRun', 'EvalCase', 'EvalCaseInput', 'EvalRunRecord', 'EvalRunResult',
      'EvalTrendPoint', 'EvalDashboard', 'EvalPerTrace', 'EvalOwnerKind',
    ];
    const names = Object.keys(shared).filter((n) => n.startsWith('AgentEval'));
    expect(names.length).toBeGreaterThan(10);
    for (const n of names) expect(old).not.toContain(n);
    for (const n of old) expect(names).not.toContain(n);
  });

  it('AC-76: a full sample of each response shape parses', () => {
    expect(AgentEvalExpectation.parse(expectation)).toEqual(expectation);
    expect(AgentEvalCase.parse(caseFull).provenance?.diff_source).toBe('clone');
    const row = { ...caseNoDiff, pr: { number: 7, title: 'T', author: 'me' }, latest };
    expect(AgentEvalCaseRow.parse(row).latest?.passed).toBe(true);
    expect(AgentEvalCaseRow.parse({ ...row, latest: null }).latest).toBeNull();
    expect(AgentEvalCaseList.parse({ cases: [row], confirmed: 1, passing: 1 }).passing).toBe(1);
    const preview = {
      finding_id: UUID, agent: { id: UUID, name: 'A' }, name: 'n', kind: 'must_not_flag', state: 'draft',
      expectation, pr, diff: 'd', diff_source: 'stored_patches', warnings: ['stored_patches', 'head_changed'],
    };
    expect(AgentEvalCasePreview.parse(preview).warnings).toHaveLength(2);
    expect(AgentEvalCaseFromFinding.parse({ name: 'n', expectations: [expectation] }).name).toBe('n');
    expect(AgentEvalCaseUpdate.parse({}).name).toBeUndefined();
    expect(AgentEvalPrCases.parse({ cases: [{ finding_id: UUID, case_id: UUID, agent_id: UUID }] }).cases).toHaveLength(1);
    expect(AgentEvalRunSummary.parse(summary).metrics?.precision).toBeNull();
    expect(AgentEvalRunSummary.parse({ ...summary, status: 'running', metrics: null, finished_at: null }).metrics).toBeNull();
    expect(AgentEvalRunList.parse({ runs: [summary], usable: [summary], newer_full: { id: UUID, status: 'failed' } }).usable).toHaveLength(1);
    const detail = {
      ...summary,
      snapshot: { system_prompt: 'p', skills: [{ id: UUID, name: 's', version: 2, order: 0, text: 'body' }] },
      cases: [caseResult],
    };
    expect(AgentEvalRunDetail.parse(detail).cases[0]?.kept[0]?.label).toBe('matched');
    expect(AgentEvalRunDetail.parse({ ...detail, snapshot: null, cases: [{ ...caseResult, diff: null, pr: null }] }).snapshot).toBeNull();
    const comparison = {
      old: summary, new: summary, shared_cases: 2,
      shared: { recall: delta, precision: { old: null, new: 1, delta: null, reason: 'metric_null' }, grounding: delta, passed: delta,
        cost_usd: { old: 1, new: 2, delta: null, reason: 'cost_unknown' } },
      warnings: ['dataset_differs', 'old_has_errors', 'new_has_errors', 'no_shared_cases'],
      same_configuration: false,
      config: {
        provider: { old: 'a', new: 'b', changed: true }, model: { old: 'm', new: 'm', changed: false },
        strategy: { old: 'x', new: 'y', changed: true }, skills: [{ id: UUID, name: 's', change: 'added' }],
      },
      prompt_diff: [{ kind: 'same', text: 'a' }, { kind: 'added', text: 'b' }, { kind: 'removed', text: 'c' }],
      promote: {
        old: { available: true, reason: null, agent_version: 3, skills_not_restored: ['s'] },
        new: { available: false, reason: 'already_current', agent_version: 3, skills_not_restored: [] },
      },
    };
    expect(AgentEvalComparison.parse(comparison).prompt_diff).toHaveLength(3);
    // AC-88: promote is required, and its reason is one of the two named ones
    expect(AgentEvalComparison.parse(comparison).promote.old.skills_not_restored).toEqual(['s']);
    const { promote: _promote, ...withoutPromote } = comparison;
    expect(AgentEvalComparison.safeParse(withoutPromote).success).toBe(false);
    expect(AgentEvalComparison.safeParse({
      ...comparison, promote: { ...comparison.promote, new: { available: false, reason: 'other', agent_version: 3, skills_not_restored: [] } },
    }).success).toBe(false);
    expect(AgentEvalDashboard.parse({
      agents: [{ id: UUID, name: 'A', provider: 'openai', model: 'm', latest: summary, newer_full: null }],
      runs: [summary],
    }).agents).toHaveLength(1);
    expect(AgentEvalRunStart.parse({}).case_id).toBeUndefined();
    expect(AgentEvalRunStart.parse({ case_id: UUID }).case_id).toBe(UUID);
    expect(AgentEvalRunStarted.parse({ run_id: UUID }).run_id).toBe(UUID);
  });

  it('AC-76: input limits of the contract', () => {
    // Name 1-200, note 4000, file 1024, 1-10 expectations; line values stay loose.
    const ok = { name: 'n', expectations: [expectation] };
    expect(AgentEvalCaseFromFinding.safeParse({ ...ok, name: '' }).success).toBe(false);
    expect(AgentEvalCaseFromFinding.safeParse({ ...ok, name: 'x'.repeat(201) }).success).toBe(false);
    expect(AgentEvalCaseFromFinding.safeParse({ ...ok, name: 'x'.repeat(200) }).success).toBe(true);
    expect(AgentEvalCaseFromFinding.safeParse({ ...ok, expectations: [] }).success).toBe(false);
    expect(AgentEvalCaseFromFinding.safeParse({ ...ok, expectations: Array(11).fill(expectation) }).success).toBe(false);
    expect(AgentEvalCaseFromFinding.safeParse({ ...ok, expectations: Array(10).fill(expectation) }).success).toBe(true);
    expect(AgentEvalCaseUpdate.safeParse({ note: 'x'.repeat(4001) }).success).toBe(false);
    expect(AgentEvalCaseUpdate.safeParse({ note: 'x'.repeat(4000) }).success).toBe(true);
    expect(AgentEvalExpectation.safeParse({ ...expectation, file: 'x'.repeat(1025) }).success).toBe(false);
    // The domain names the bad expectation, so the contract accepts reversed and zero lines.
    expect(AgentEvalExpectation.safeParse({ ...expectation, start_line: 9, end_line: 2 }).success).toBe(true);
    expect(AgentEvalExpectation.safeParse({ ...expectation, start_line: 0, end_line: null }).success).toBe(true);
    expect(AgentEvalExpectation.safeParse({ ...expectation, start_line: 1.5 }).success).toBe(false);
  });

  it('AC-28: a run summary carries the stored configuration fields', () => {
    // Provider, model, strategy, versions and fingerprint are required, not optional.
    for (const key of ['provider', 'model', 'strategy', 'fingerprint', 'dataset_version', 'agent_version']) {
      const { [key]: _omit, ...rest } = summary as Record<string, unknown>;
      expect(AgentEvalRunSummary.safeParse(rest).success).toBe(false);
    }
  });
});
