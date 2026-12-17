import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { PreviewCaseFromFinding } from '../src/modules/evals/application/case-from-finding.js';
import { CreateCaseFromFinding } from '../src/modules/evals/application/case-from-finding.js';
import {
  ConfirmCase,
  DeleteCase,
  GetCase,
  ListPrCases,
  UpdateCase,
} from '../src/modules/evals/application/manage-cases.js';
import { ParsedDiffInspector } from '../src/modules/evals/infrastructure/parsed-diff.inspector.js';
import { Sha256Hasher } from '../src/modules/evals/infrastructure/sha256.hasher.js';
import { caseContentHash } from '../src/modules/evals/domain/versions.js';
import { EVAL_MAX_DIFF_CHARS } from '../src/modules/evals/domain/constants.js';
import type { Expectation } from '../src/modules/evals/domain/types.js';
import {
  FakeAgents,
  FakeDiffSource,
  FakeFindingSource,
  InMemoryCaseRepository,
  TWO_FILE_DIFF,
  NOW,
  findingView,
  fixedClock,
  section,
} from './helpers/evals-fakes.js';

const WS = 'ws-1';

function setup(opts: { view?: ReturnType<typeof findingView>; diff?: FakeDiffSource; agents?: FakeAgents } = {}) {
  const findings = new FakeFindingSource(opts.view ?? findingView());
  const diffs = opts.diff ?? new FakeDiffSource();
  const agents = opts.agents ?? new FakeAgents();
  const cases = new InMemoryCaseRepository();
  const clock = fixedClock();
  const inspector = new ParsedDiffInspector();
  const hasher = new Sha256Hasher();
  const deps = { findings, diffs, agents, cases, inspector, hasher, clock };
  return {
    findings,
    diffs,
    agents,
    cases,
    clock,
    inspector,
    hasher,
    preview: new PreviewCaseFromFinding(deps),
    create: new CreateCaseFromFinding(deps),
    list: new ListPrCases({ findings, cases }),
    get: new GetCase({ cases }),
    update: new UpdateCase({ cases, inspector, hasher, clock }),
    confirm: new ConfirmCase({ cases, clock }),
    remove: new DeleteCase({ cases }),
  };
}

const exp = (patch: Partial<Expectation> = {}): Expectation => ({
  file: 'a.ts',
  startLine: 2,
  endLine: 2,
  severity: 'high',
  category: 'security',
  title: 'Unsafe call',
  ...patch,
});

const body = (patch: { name?: string; expectations?: Expectation[] } = {}) => ({
  name: 'Unsafe call',
  expectations: [exp()],
  ...patch,
});

/** A section of exactly `size` characters (after the trailing newline is dropped). */
function sectionOfSize(size: number): string {
  const head = ['diff --git a/a.ts b/a.ts', '--- a/a.ts', '+++ b/a.ts', '@@ -0,0 +1,1 @@', '+'].join('\n');
  return head + 'x'.repeat(size - head.length);
}

describe('case from a finding', () => {
  it('AC-04: an accepted finding makes a confirmed must_find case for its agent', async () => {
    const s = setup();
    const c = await s.create.execute(WS, 'f1', body());
    expect(c).toMatchObject({ agentId: 'agent-1', kind: 'must_find', state: 'confirmed', name: 'Unsafe call' });
    expect(s.cases.cases.size).toBe(1);
  });

  it('AC-05: a dismissed finding makes a draft must_not_flag case', async () => {
    const s = setup({ view: findingView({ accepted: false, dismissed: true }) });
    const c = await s.create.execute(WS, 'f1', body());
    expect(c).toMatchObject({ kind: 'must_not_flag', state: 'draft' });
    const p = await s.preview.execute(WS, 'f1');
    expect(p).toMatchObject({ kind: 'must_not_flag', state: 'draft' });
  });

  it('AC-03: the preview proposes name, expectation, PR and the excerpt and stores nothing', async () => {
    const s = setup();
    const p = await s.preview.execute(WS, 'f1');
    expect(p).toMatchObject({
      findingId: 'f1',
      agent: { id: 'agent-1', name: 'Security agent' },
      name: 'Unsafe call',
      kind: 'must_find',
      state: 'confirmed',
      expectation: { file: 'a.ts', startLine: 2, endLine: 2, severity: 'high', category: 'security', title: 'Unsafe call' },
      pr: { number: 42, title: 'Add a', author: 'ann', body: 'Body text' },
      diffSource: 'clone',
      warnings: [],
    });
    expect(p.diff).toBe(section('a.ts', 'ts-line'));
    expect(s.cases.inserts).toBe(0);
    expect(s.cases.cases.size).toBe(0);
  });

  it('AC-06: the saved name and expectation are the edited ones', async () => {
    const s = setup();
    const edited = exp({ startLine: 1, endLine: 3 });
    const c = await s.create.execute(WS, 'f1', body({ name: '  Renamed  ', expectations: [edited] }));
    expect(c.name).toBe('Renamed');
    expect(c.expectations).toEqual([edited]);
  });

  it('AC-07: a.ts beside a.tsx freezes only a.ts, with the PR fields and the source (clone and stored)', async () => {
    for (const source of ['clone', 'stored_patches'] as const) {
      const s = setup({ diff: new FakeDiffSource({ diff: TWO_FILE_DIFF, source }) });
      const c = await s.create.execute(WS, 'f1', body());
      expect(c.diff).toBe(section('a.ts', 'ts-line'));
      expect(c.diff).not.toContain('tsx');
      expect(c).toMatchObject({ prNumber: 42, prTitle: 'Add a', prAuthor: 'ann', prBody: 'Body text' });
      expect(c.provenance).toEqual({
        findingId: 'f1',
        repo: 'acme/web',
        prNumber: 42,
        headSha: 'sha-1',
        decision: 'accepted',
        diffSource: source,
      });
    }
  });

  it('AC-08: no diff, a missing PR diff or a file without a section is eval_diff_unavailable and stores nothing', async () => {
    for (const result of [null, { diff: '', source: 'stored_patches' as const }, { diff: section('other.ts'), source: 'clone' as const }]) {
      const s = setup({ diff: new FakeDiffSource(result) });
      await expect(s.create.execute(WS, 'f1', body())).rejects.toMatchObject({ code: 'eval_diff_unavailable' });
      await expect(s.preview.execute(WS, 'f1')).rejects.toMatchObject({ code: 'eval_diff_unavailable' });
      expect(s.cases.inserts).toBe(0);
    }
  });

  it('AC-09: a section of exactly the limit is accepted and one character more is refused without truncation', async () => {
    const ok = setup({ diff: new FakeDiffSource({ diff: sectionOfSize(EVAL_MAX_DIFF_CHARS) + '\n', source: 'clone' }), view: findingView({ startLine: 1, endLine: 1 }) });
    const p = await ok.preview.execute(WS, 'f1');
    expect(p.diff).toHaveLength(EVAL_MAX_DIFF_CHARS);

    const big = setup({ diff: new FakeDiffSource({ diff: sectionOfSize(EVAL_MAX_DIFF_CHARS + 1), source: 'clone' }), view: findingView({ startLine: 1, endLine: 1 }) });
    await expect(big.preview.execute(WS, 'f1')).rejects.toMatchObject({
      code: 'eval_diff_too_large',
      details: { limit: EVAL_MAX_DIFF_CHARS },
    });
    await expect(big.create.execute(WS, 'f1', body({ expectations: [exp({ startLine: 1, endLine: 1 })] }))).rejects.toMatchObject({
      code: 'eval_diff_too_large',
    });
    expect(big.cases.inserts).toBe(0);
  });

  it('AC-10: lines that moved out of every hunk are eval_finding_not_in_diff, also with a valid body', async () => {
    const s = setup({ view: findingView({ startLine: 50, endLine: 55 }) });
    await expect(s.preview.execute(WS, 'f1')).rejects.toMatchObject({ code: 'eval_finding_not_in_diff' });
    // The sent expectation is fine; the original finding is what is checked.
    await expect(s.create.execute(WS, 'f1', body())).rejects.toMatchObject({ code: 'eval_finding_not_in_diff' });
    expect(s.cases.inserts).toBe(0);
  });

  it('AC-91: a secret_leak outside every hunk proposes a whole-file expectation and can be saved', async () => {
    const s = setup({ view: findingView({ kind: 'secret_leak', startLine: 50, endLine: 55 }) });
    const p = await s.preview.execute(WS, 'f1');
    expect(p.expectation).toMatchObject({ file: 'a.ts', startLine: null, endLine: null });
    const c = await s.create.execute(WS, 'f1', body({ expectations: [exp({ startLine: null, endLine: null })] }));
    expect(c.expectations[0]).toMatchObject({ startLine: null, endLine: null });
  });

  it('AC-90: stored patches and a moved head each give their warning; neither gives none', async () => {
    const stored = setup({ diff: new FakeDiffSource({ diff: TWO_FILE_DIFF, source: 'stored_patches' }) });
    expect((await stored.preview.execute(WS, 'f1')).warnings).toEqual(['stored_patches']);

    const moved = setup({ view: findingView({ pull: { headSha: 'sha-2', lastReviewedSha: 'sha-1' } as never }) });
    expect((await moved.preview.execute(WS, 'f1')).warnings).toEqual(['head_changed']);

    const both = setup({
      view: findingView({ pull: { headSha: 'sha-2', lastReviewedSha: 'sha-1' } as never }),
      diff: new FakeDiffSource({ diff: TWO_FILE_DIFF, source: 'stored_patches' }),
    });
    expect((await both.preview.execute(WS, 'f1')).warnings).toEqual(['stored_patches', 'head_changed']);

    // No recorded reviewed commit: nothing to compare, so no warning.
    const unknown = setup({ view: findingView({ pull: { headSha: 'sha-2', lastReviewedSha: null } as never }) });
    expect((await unknown.preview.execute(WS, 'f1')).warnings).toEqual([]);
  });

  it('AC-04: a decision changed between preview and save gives the kind and state at save', async () => {
    const s = setup();
    expect((await s.preview.execute(WS, 'f1')).kind).toBe('must_find');
    s.findings.views.set('f1', findingView({ accepted: false, dismissed: true }));
    const c = await s.create.execute(WS, 'f1', body());
    expect(c).toMatchObject({ kind: 'must_not_flag', state: 'draft' });
    expect(c.provenance?.decision).toBe('dismissed');
  });

  it('AC-02: a finding that is not decided and a missing agent have their own codes; an unknown finding is 404', async () => {
    const undecided = setup({ view: findingView({ accepted: false, dismissed: false }) });
    await expect(undecided.preview.execute(WS, 'f1')).rejects.toMatchObject({ code: 'eval_finding_not_decided' });
    await expect(undecided.create.execute(WS, 'f1', body())).rejects.toMatchObject({ code: 'eval_finding_not_decided' });

    const noAgent = setup({ view: findingView({ agentId: null }) });
    await expect(noAgent.preview.execute(WS, 'f1')).rejects.toMatchObject({ code: 'eval_finding_agent_missing' });
    const gone = setup({ agents: new FakeAgents({}) });
    await expect(gone.create.execute(WS, 'f1', body())).rejects.toMatchObject({ code: 'eval_finding_agent_missing' });

    const s = setup();
    await expect(s.preview.execute(WS, 'nope')).rejects.toMatchObject({ code: 'not_found' });
    await expect(s.create.execute(WS, 'nope', body())).rejects.toMatchObject({ code: 'not_found' });
  });

  it('AC-02: the checks run in the documented order: finding, decision, agent, diff', async () => {
    // Undecided, no agent and no diff at once: the decision is reported first.
    const s = setup({ view: findingView({ accepted: false, agentId: null }), diff: new FakeDiffSource(null) });
    await expect(s.preview.execute(WS, 'f1')).rejects.toMatchObject({ code: 'eval_finding_not_decided' });
    expect(s.diffs.calls).toBe(0);
    const t = setup({ view: findingView({ agentId: null }), diff: new FakeDiffSource(null) });
    await expect(t.preview.execute(WS, 'f1')).rejects.toMatchObject({ code: 'eval_finding_agent_missing' });
    expect(t.diffs.calls).toBe(0);
  });

  it('AC-12: a finding that already has a case answers eval_case_exists with its id', async () => {
    const s = setup();
    const first = await s.create.execute(WS, 'f1', body());
    const err = await s.create.execute(WS, 'f1', body()).catch((e: unknown) => e);
    expect(err).toMatchObject({ code: 'eval_case_exists', details: { case_id: first.id } });
    expect(s.cases.cases.size).toBe(1);
  });

  it('AC-12: a unique violation from the repository (a parallel save) is eval_case_exists too', async () => {
    const s = setup();
    s.cases.hiddenWinner = { id: 'case-winner' } as never;
    await expect(s.create.execute(WS, 'f1', body())).rejects.toMatchObject({
      code: 'eval_case_exists',
      details: { case_id: 'case-winner' },
    });
  });

  it('AC-19: the sent expectations are checked against the frozen file, and the case count is 1 to 10', async () => {
    const s = setup();
    const bad = (e: Partial<Expectation>) => s.create.execute(WS, 'f1', body({ expectations: [exp(), exp({ startLine: 3, endLine: 3 }), exp(e)] }));
    // The third expectation (index 2) is the bad one each time.
    await expect(bad({ file: 'other.ts' })).rejects.toMatchObject({ code: 'validation_error', details: { expectation: 2, reason: 'unknown_file' } });
    await expect(bad({ startLine: 99, endLine: 99 })).rejects.toMatchObject({ details: { expectation: 2, reason: 'no_hunk_line' } });
    await expect(bad({ startLine: 1, endLine: null })).rejects.toMatchObject({ details: { expectation: 2, reason: 'one_null_line' } });
    await expect(s.create.execute(WS, 'f1', body({ expectations: [] }))).rejects.toMatchObject({ code: 'validation_error' });
    await expect(
      s.create.execute(WS, 'f1', body({ expectations: Array.from({ length: 11 }, (_, i) => exp({ startLine: 1, endLine: 1 + (i % 3) })) })),
    ).rejects.toMatchObject({ code: 'validation_error' });
    expect(s.cases.inserts).toBe(0);
  });

  it('NFR-01: these use cases have no engine, model or provider port', () => {
    const dir = new URL('../src/modules/evals/application/', import.meta.url);
    for (const file of ['prepare-from-finding.ts', 'case-from-finding.ts', 'manage-cases.ts']) {
      const text = readFileSync(new URL(file, dir), 'utf8');
      const specifiers = [...text.matchAll(/from\s+'([^']+)'/g)].map((m) => m[1]);
      expect(specifiers.length).toBeGreaterThan(0);
      expect(specifiers.filter((p) => /engine|llm|provider|reviewer-core|openai|anthropic|sdk/i.test(p!))).toEqual([]);
      // `ports.ts` also holds the model ports of a run, so check the names these files take from it.
      const names = [...text.matchAll(/import[^{;]*\{([^}]*)\}\s*from\s+'\.\/ports\.js'/g)].flatMap((m) => m[1]!.split(','));
      expect(names.length).toBeGreaterThan(0);
      expect(names.filter((n) => /Engine|Provider|Model|Launcher/.test(n))).toEqual([]);
    }
  });
});

describe('managing cases', () => {
  async function saved(patch: Parameters<typeof setup>[0] = {}) {
    const s = setup(patch);
    const c = await s.create.execute(WS, 'f1', body());
    return { s, c };
  }

  it('AC-17: a saved case is read back; an unknown id is 404', async () => {
    const { s, c } = await saved();
    expect(await s.get.execute(WS, c.id)).toEqual(c);
    await expect(s.get.execute(WS, 'nope')).rejects.toMatchObject({ code: 'not_found' });
  });

  it('AC-18: an edit stores name, note and expectations, keeps kind and state, and updates the content hash', async () => {
    const { s, c } = await saved({ view: findingView({ accepted: false, dismissed: true }) });
    const later = new Date('2026-12-18T00:00:00.000Z');
    s.clock.set(later);
    const edited = exp({ startLine: 1, endLine: 3 });
    const u = await s.update.execute(WS, c.id, { name: 'New name', note: 'why', expectations: [edited] });
    expect(u).toMatchObject({ name: 'New name', note: 'why', kind: 'must_not_flag', state: 'draft', expectations: [edited], updatedAt: later });
    expect(u.contentHash).not.toBe(c.contentHash);
    expect(u.contentHash).toBe(
      caseContentHash(
        { kind: u.kind, input: { diff: u.diff, prNumber: 42, prTitle: 'Add a', prAuthor: 'ann', prBody: 'Body text' }, expectations: [edited] },
        (t) => s.hasher.sha256(t),
      ),
    );
  });

  it('AC-18: a rename or a note keeps the hash; a null note clears it; a missing note keeps it', async () => {
    const { s, c } = await saved();
    const withNote = await s.update.execute(WS, c.id, { note: 'n' });
    expect(withNote.note).toBe('n');
    expect(withNote.contentHash).toBe(c.contentHash);
    expect((await s.update.execute(WS, c.id, { name: 'x' })).note).toBe('n');
    expect((await s.update.execute(WS, c.id, { note: null })).note).toBeNull();
  });

  it('AC-18: an edit with 0 or 11 expectations is refused, 1 and 10 are accepted', async () => {
    const { s, c } = await saved();
    await expect(s.update.execute(WS, c.id, { expectations: [] })).rejects.toMatchObject({ code: 'validation_error' });
    // Ten distinct expectations: one whole-file and nine different ranges of the 4-line hunk.
    const distinct = [
      exp({ startLine: null, endLine: null }),
      ...[
        [1, 1], [2, 2], [3, 3], [4, 4], [1, 2], [2, 3], [3, 4], [1, 3], [2, 4],
      ].map(([a, b]) => exp({ startLine: a!, endLine: b! })),
    ];
    expect((await s.update.execute(WS, c.id, { expectations: distinct })).expectations).toHaveLength(10);
    await expect(s.update.execute(WS, c.id, { expectations: [...distinct, exp({ startLine: 1, endLine: 4 })] })).rejects.toMatchObject({ code: 'validation_error' });
    expect((await s.update.execute(WS, c.id, { expectations: [exp()] })).expectations).toHaveLength(1);
  });

  it('AC-19: an edited expectation outside the frozen diff names its index; nothing is stored', async () => {
    const { s, c } = await saved();
    await expect(s.update.execute(WS, c.id, { expectations: [exp(), exp({ file: 'a.tsx' })] })).rejects.toMatchObject({
      code: 'validation_error',
      details: { expectation: 1, reason: 'unknown_file' },
    });
    expect((await s.get.execute(WS, c.id)).expectations).toEqual([exp()]);
    await expect(s.update.execute(WS, 'nope', { name: 'x' })).rejects.toMatchObject({ code: 'not_found' });
  });

  it('AC-20: confirming a draft makes it confirmed and keeps its content hash; an unknown id is 404', async () => {
    const { s, c } = await saved({ view: findingView({ accepted: false, dismissed: true }) });
    expect(c.state).toBe('draft');
    const done = await s.confirm.execute(WS, c.id);
    expect(done).toMatchObject({ state: 'confirmed', contentHash: c.contentHash });
    expect((await s.confirm.execute(WS, c.id)).state).toBe('confirmed');
    await expect(s.confirm.execute(WS, 'nope')).rejects.toMatchObject({ code: 'not_found' });
  });

  it('AC-21: deleting removes the case; deleting twice is 404', async () => {
    const { s, c } = await saved();
    await s.remove.execute(WS, c.id);
    expect(s.cases.cases.size).toBe(0);
    await expect(s.remove.execute(WS, c.id)).rejects.toMatchObject({ code: 'not_found' });
  });

  it('AC-13: the cases of a PR are listed by finding id; an unknown PR is 404; a finding without a case is absent', async () => {
    const { s, c } = await saved();
    expect(await s.list.execute(WS, 'pr-1')).toEqual({ cases: [{ findingId: 'f1', caseId: c.id, agentId: 'agent-1' }] });
    await expect(s.list.execute(WS, 'pr-x')).rejects.toMatchObject({ code: 'not_found' });
    s.findings.pulls.set('pr-2', { repoFullName: 'acme/web', number: 43 });
    expect(await s.list.execute(WS, 'pr-2')).toEqual({ cases: [] });
  });

  it('AC-14: a case stays readable and unchanged when its finding and PR are gone', async () => {
    const { s, c } = await saved();
    s.findings.views.clear();
    s.findings.pulls.clear();
    expect(await s.get.execute(WS, c.id)).toEqual(c);
    expect(c.createdAt).toEqual(NOW);
  });
});
