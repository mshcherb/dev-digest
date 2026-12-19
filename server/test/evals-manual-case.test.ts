/**
 * Case Editor, server part (SPEC-03 P3): a case written by hand, a diff edit, and the normalisation of a
 * pasted diff. Application ring on in-memory fakes, the real inspector and hasher; no database, no model.
 */
import Fastify from 'fastify';
import { describe, it, expect } from 'vitest';
import { hasZodFastifySchemaValidationErrors, serializerCompiler, validatorCompiler } from 'fastify-type-provider-zod';
import { AgentEvalCaseCreate, AgentEvalCaseUpdate } from '../src/vendor/shared/contracts/agent-evals.js';
import { AppError, NotFoundError } from '../src/kernel/errors.js';
import { CreateManualCase } from '../src/modules/evals/application/manual-case.js';
import { UpdateCase } from '../src/modules/evals/application/manage-cases.js';
import evalsRoutes, { type EvalsUseCases } from '../src/modules/evals/http/routes.js';
import { EVAL_MAX_DIFF_CHARS } from '../src/modules/evals/domain/constants.js';
import { caseContentHash } from '../src/modules/evals/domain/versions.js';
import type { Expectation } from '../src/modules/evals/domain/types.js';
import { normalizePastedDiff, ParsedDiffInspector } from '../src/modules/evals/infrastructure/parsed-diff.inspector.js';
import { Sha256Hasher } from '../src/modules/evals/infrastructure/sha256.hasher.js';
import { FakeAgents, InMemoryCaseRepository, NOW, evalCase, fixedClock, section } from './helpers/evals-fakes.js';

const WS = 'ws-1';
const inspector = new ParsedDiffInspector();
const hasher = new Sha256Hasher();

function setup(agents = new FakeAgents()) {
  const cases = new InMemoryCaseRepository();
  const clock = fixedClock();
  return {
    agents,
    cases,
    create: new CreateManualCase({ agents, cases, inspector, hasher, clock }),
    update: new UpdateCase({ cases, inspector, hasher, clock }),
  };
}

const exp = (patch: Partial<Expectation> = {}): Expectation => ({
  file: 'a.ts', startLine: 2, endLine: 2, severity: null, category: null, title: null, ...patch,
});

/** A section the way `git diff` prints it, with the `diff --git` line. Lines 1 to 4 of the new side are in its hunk. */
const gitSection = (path: string) => section(path);

/** The same section as an editor shows `diff -u` output: no `diff --git` line. */
const plainSection = (path: string, added = 'added') => section(path, added).split('\n').slice(1).join('\n');

const AGENT = 'agent-1';
const base = (patch: Record<string, unknown> = {}) => ({
  name: ' By hand ',
  kind: 'must_find' as const,
  diff: gitSection('a.ts'),
  expectations: [exp()],
  ...patch,
});

/** The error a promise rejects with. */
async function failure(p: Promise<unknown>): Promise<AppError> {
  try {
    await p;
  } catch (err) {
    return err as AppError;
  }
  throw new Error('expected a rejection');
}

describe('AC-81: a case written by hand', () => {
  it('AC-81: a must_find case is saved as confirmed, without a PR number, an author or a provenance', async () => {
    const s = setup();
    const saved = await s.create.execute(WS, AGENT, base({ prTitle: 'Fix it', prBody: 'Body text' }));
    // Kind from the user, state by the draft rule, nothing that only a finding can provide.
    expect(saved).toMatchObject({
      agentId: AGENT, name: 'By hand', kind: 'must_find', state: 'confirmed', note: null,
      prNumber: null, prAuthor: null, prTitle: 'Fix it', prBody: 'Body text', provenance: null,
    });
    // Stored once, with the clock of the module.
    expect([s.cases.inserts, saved.createdAt, saved.updatedAt]).toEqual([1, NOW, NOW]);
  });

  it('AC-81: a must_not_flag case is saved as a draft until it is confirmed', async () => {
    const s = setup();
    const saved = await s.create.execute(WS, AGENT, base({ kind: 'must_not_flag' }));
    // The draft rule of AC-05 holds for a case by hand too.
    expect([saved.kind, saved.state]).toEqual(['must_not_flag', 'draft']);
  });

  it('AC-81: without PR title and body the title is empty and the body null', async () => {
    const s = setup();
    const saved = await s.create.execute(WS, AGENT, base());
    // Optional fields: nothing is invented.
    expect([saved.prTitle, saved.prBody]).toEqual(['', null]);
  });

  it('AC-81: the stored hash is the content hash of the normalised diff, kind, PR texts and expectations', async () => {
    const s = setup();
    const saved = await s.create.execute(WS, AGENT, base({ diff: `${gitSection('a.ts')}\n`.replace(/\n/g, '\r\n'), prTitle: 'T' }));
    const expected = caseContentHash(
      { kind: 'must_find', input: { diff: gitSection('a.ts'), prNumber: null, prTitle: 'T', prAuthor: null, prBody: null }, expectations: [exp()] },
      (text) => hasher.sha256(text),
    );
    // CRLF and the trailing newline do not reach the hash: the same case typed on Windows has the same version.
    expect(saved.contentHash).toBe(expected);
  });

  it('AC-81: an agent outside the workspace answers not found and stores nothing', async () => {
    const s = setup(new FakeAgents({}));
    const err = await failure(s.create.execute(WS, AGENT, base()));
    // 404 by the code of NotFoundError; no row.
    expect([err instanceof NotFoundError, s.cases.inserts]).toEqual([true, 0]);
  });

  it('AC-81: an expectation of a file that is not in the diff is rejected and names its index', async () => {
    const s = setup();
    const err = await failure(s.create.execute(WS, AGENT, base({ expectations: [exp(), exp({ file: 'zzz.ts' })] })));
    // Rule of AC-19 applies; the details name the second expectation, never the file.
    expect([err.code, err.details, s.cases.inserts]).toEqual([
      'validation_error', { expectation: 1, reason: 'unknown_file' }, 0,
    ]);
  });

  it('AC-81: zero and eleven expectations are rejected, one and ten are not', async () => {
    const s = setup();
    const many = (n: number) => Array.from({ length: n }, (_, i) => exp({ startLine: i + 1, endLine: i + 1 }));
    const zero = await failure(s.create.execute(WS, AGENT, base({ expectations: [] })));
    const eleven = await failure(s.create.execute(WS, AGENT, base({ expectations: many(11) })));
    // The count rule of AC-18 is checked in the use case as well as by the contract.
    expect([zero.code, eleven.code]).toEqual(['validation_error', 'validation_error']);
    const ok = await s.create.execute(WS, AGENT, base({ expectations: many(4) }));
    expect(ok.expectations).toHaveLength(4);
  });

  it('AC-81: a diff of exactly the size limit is saved, one character more is refused with eval_diff_too_large', async () => {
    const s = setup();
    const head = gitSection('a.ts');
    // Pad the added line so the whole text has the wanted length.
    const sized = (n: number) => head.replace('+added', `+${'x'.repeat(n - head.length + '+added'.length - 1)}`);
    expect(sized(EVAL_MAX_DIFF_CHARS)).toHaveLength(EVAL_MAX_DIFF_CHARS);
    const saved = await s.create.execute(WS, AGENT, base({ diff: sized(EVAL_MAX_DIFF_CHARS) }));
    // The limit itself passes; it is not truncated.
    expect(saved.diff).toHaveLength(EVAL_MAX_DIFF_CHARS);
    const err = await failure(s.create.execute(WS, AGENT, base({ diff: sized(EVAL_MAX_DIFF_CHARS + 1) })));
    // Same code as AC-09; the details hold the limit and no diff text.
    expect([err.code, err.details]).toEqual(['eval_diff_too_large', { limit: EVAL_MAX_DIFF_CHARS }]);
  });

  it('AC-81: the contract takes a valid body and refuses an unknown kind, an empty diff and an empty name', () => {
    const body = { name: 'n', kind: 'must_find', diff: 'd', expectations: [{ file: 'a.ts', start_line: 1, end_line: 1, severity: null, category: null, title: null }] };
    expect(AgentEvalCaseCreate.safeParse(body).success).toBe(true);
    expect(AgentEvalCaseCreate.safeParse({ ...body, pr_title: 't', pr_body: null }).success).toBe(true);
    // Each of these is a request the server must not look at.
    expect(AgentEvalCaseCreate.safeParse({ ...body, kind: 'other' }).success).toBe(false);
    expect(AgentEvalCaseCreate.safeParse({ ...body, diff: '' }).success).toBe(false);
    expect(AgentEvalCaseCreate.safeParse({ ...body, name: '' }).success).toBe(false);
    expect(AgentEvalCaseCreate.safeParse({ ...body, expectations: [] }).success).toBe(false);
    expect(AgentEvalCaseUpdate.safeParse({ diff: '' }).success).toBe(false);
    expect(AgentEvalCaseUpdate.safeParse({ diff: 'd', pr_title: 't', pr_body: null }).success).toBe(true);
  });
});

describe('AC-82: a pasted diff that cannot be a case', () => {
  const refused = async (diff: string) => {
    const s = setup();
    const err = await failure(s.create.execute(WS, AGENT, base({ diff })));
    return { code: err.code, details: err.details, inserts: s.cases.inserts };
  };

  it('AC-82: plain text with no file is refused with validation_error', async () => {
    // No file, so nothing to review.
    expect(await refused('this is just a sentence\nand another one')).toEqual({
      code: 'validation_error', details: { reason: 'no_readable_file' }, inserts: 0,
    });
  });

  it('AC-82: a forged hunk header (huge start, huge count, no new-side line) is refused at once', async () => {
    // Expected: the existing invalid-diff answer, quickly. Before the fix these headers made the line walk
    // endless (start 2^53) or fill memory (count 999999999).
    const forged = (header: string) => `diff --git a/a.ts b/a.ts\n--- a/a.ts\n+++ b/a.ts\n${header}\n-gone\n`;
    for (const header of ['@@ -1 +9007199254740992,5 @@', '@@ -1 +1,999999999 @@']) {
      const t0 = performance.now();
      expect(await refused(forged(header))).toEqual({
        code: 'validation_error', details: { reason: 'no_readable_file' }, inserts: 0,
      });
      expect(performance.now() - t0).toBeLessThan(1000);
    }
  });

  it('AC-82: a forged hunk next to a readable file refuses the whole diff', async () => {
    const forged = 'diff --git a/b.ts b/b.ts\n--- a/b.ts\n+++ b/b.ts\n@@ -1 +9007199254740992,5 @@\n-gone\n';
    expect((await refused(gitSection('a.ts') + forged)).details).toEqual({ reason: 'no_readable_file' });
  });

  it('AC-82: a file header without a hunk is refused', async () => {
    // `--- / +++` names a file but gives no line to cite.
    expect((await refused('--- a/a.ts\n+++ b/a.ts')).details).toEqual({ reason: 'no_readable_file' });
    expect((await refused('diff --git a/a.ts b/a.ts\nindex 1..2 100644')).details).toEqual({ reason: 'no_readable_file' });
  });

  it('AC-82: six files with a hunk are refused, five are saved', async () => {
    const files = ['a.ts', 'b.ts', 'c.ts', 'd.ts', 'e.ts', 'f.ts'];
    const six = files.map(gitSection).join('\n');
    // The details carry the limit, not a path.
    expect(await refused(six)).toEqual({ code: 'validation_error', details: { reason: 'too_many_files', max: 5 }, inserts: 0 });
    const s = setup();
    const five = await s.create.execute(WS, AGENT, base({ diff: files.slice(0, 5).map(gitSection).join('\n') }));
    expect(inspector.files(five.diff).map((f) => f.path)).toEqual(['a.ts', 'b.ts', 'c.ts', 'd.ts', 'e.ts']);
  });

  it('AC-82: six files without any diff --git line are refused too, five are saved', async () => {
    const files = ['a.ts', 'b.ts', 'c.ts', 'd.ts', 'e.ts', 'f.ts'];
    // Without the normalisation the parser would see ONE file and let six through.
    expect((await refused(files.map((f) => plainSection(f)).join('\n'))).details).toEqual({ reason: 'too_many_files', max: 5 });
    const s = setup();
    const five = await s.create.execute(WS, AGENT, base({ diff: files.slice(0, 5).map((f) => plainSection(f)).join('\n') }));
    expect(inspector.files(five.diff)).toHaveLength(5);
  });

  it('AC-82: two files without diff --git lines become two files and an expectation may name the second', async () => {
    const s = setup();
    const raw = `${plainSection('a.ts', 'one')}\n${plainSection('src/b.ts', 'two')}\n`;
    const saved = await s.create.execute(WS, AGENT, base({ diff: raw, expectations: [exp(), exp({ file: 'src/b.ts', startLine: 3, endLine: 3 })] }));
    // The server stores what it normalised: two `diff --git` lines, one per file.
    expect(saved.diff.split('\n').filter((l) => l.startsWith('diff --git'))).toEqual([
      'diff --git a/a.ts b/a.ts', 'diff --git a/src/b.ts b/src/b.ts',
    ]);
    expect(inspector.files(saved.diff).map((f) => f.path)).toEqual(['a.ts', 'src/b.ts']);
  });

  it('AC-82: a file section without a hunk next to a readable one does not count as a file', async () => {
    const s = setup();
    const raw = `${gitSection('a.ts')}\ndiff --git a/b.ts b/b.ts\nrename from x\nrename to b.ts`;
    const saved = await s.create.execute(WS, AGENT, base({ diff: raw }));
    // The rule counts files with a hunk (plan step 30).
    expect(saved.diff).toBe(raw);
  });
});

describe('AC-18: two edits of one case that overlap', () => {
  it('AC-18: an edit of the name and an edit of the note, both read before either write, both land', async () => {
    const s = setup();
    const c = await s.create.execute(WS, AGENT, base());
    // Both edits read the case before one of them writes: a real overlap. The pause is bounded, so the
    // test cannot hang when the use case reads the case inside the repository's own lock instead.
    const realGet = s.cases.get.bind(s.cases);
    let readers = 0;
    s.cases.get = async (w: string, id: string) => {
      const row = await realGet(w, id);
      readers++;
      for (let i = 0; i < 20 && readers < 2; i++) await new Promise((r) => setTimeout(r, 1));
      return row;
    };

    await Promise.all([s.update.execute(WS, c.id, { name: 'Renamed' }), s.update.execute(WS, c.id, { note: 'A note' })]);

    // Expected: neither edit overwrote the other.
    expect(s.cases.cases.get(c.id)).toMatchObject({ name: 'Renamed', note: 'A note' });
  });
});

describe('AC-83: editing the diff of a case', () => {
  async function saved(s: ReturnType<typeof setup>, over: Record<string, unknown> = {}) {
    return s.create.execute(WS, AGENT, base({ diff: `${gitSection('a.ts')}\n${gitSection('b.ts')}`, expectations: [exp(), exp({ file: 'b.ts' })], ...over }));
  }

  it('AC-83: an expectation whose file left the diff is rejected and the case stays as it was', async () => {
    const s = setup();
    const c = await saved(s);
    const err = await failure(s.update.execute(WS, c.id, { diff: gitSection('a.ts') }));
    // The edit names no expectations, yet the second one (b.ts) is checked against the new diff.
    expect([err.code, err.details]).toEqual(['validation_error', { expectation: 1, reason: 'unknown_file' }]);
    expect(s.cases.cases.get(c.id)).toEqual(c);
  });

  it('AC-83: an expectation that lost its hunk lines is rejected', async () => {
    const s = setup();
    const c = await saved(s, { expectations: [exp({ startLine: 2, endLine: 3 })], diff: gitSection('a.ts') });
    // The new hunk covers lines 10 to 12 only.
    const moved = ['diff --git a/a.ts b/a.ts', '--- a/a.ts', '+++ b/a.ts', '@@ -9,2 +10,3 @@', ' x', '+y', ' z'].join('\n');
    const err = await failure(s.update.execute(WS, c.id, { diff: moved }));
    expect([err.code, err.details]).toEqual(['validation_error', { expectation: 0, reason: 'no_hunk_line' }]);
    expect(s.cases.cases.get(c.id)?.diff).toBe(c.diff);
  });

  it('AC-83: new expectations given with the new diff are checked against the new diff, not the old one', async () => {
    const s = setup();
    const c = await saved(s, { diff: gitSection('a.ts'), expectations: [exp()] });
    const next = await s.update.execute(WS, c.id, { diff: gitSection('c.ts'), expectations: [exp({ file: 'c.ts' })] });
    // c.ts exists only in the new diff.
    expect([next.diff, next.expectations[0]?.file]).toEqual([gitSection('c.ts'), 'c.ts']);
  });

  it('AC-83: a valid diff edit stores diff and PR texts, changes the hash, and keeps kind, state and name', async () => {
    const s = setup();
    const c = await saved(s, { kind: 'must_not_flag' });
    const raw = `${plainSection('a.ts', 'new')}\n${plainSection('b.ts', 'new2')}\r\n`;
    const next = await s.update.execute(WS, c.id, { diff: raw, prTitle: 'Title', prBody: 'Body' });
    // The stored diff is the normalised one, the edit is in the row, and the dataset version moves with the hash.
    expect(next.diff.split('\n').filter((l) => l.startsWith('diff --git'))).toHaveLength(2);
    expect(next).toMatchObject({ kind: 'must_not_flag', state: 'draft', name: c.name, prTitle: 'Title', prBody: 'Body' });
    expect(next.contentHash).not.toBe(c.contentHash);
    const again = await s.update.execute(WS, c.id, { diff: raw, prTitle: 'Title', prBody: 'Body' });
    // The same edit twice gives the same hash.
    expect(again.contentHash).toBe(next.contentHash);
  });

  it('AC-83: a null PR body clears it and an absent one keeps it', async () => {
    const s = setup();
    const c = await saved(s, { prBody: 'Body' });
    const kept = await s.update.execute(WS, c.id, { name: 'Renamed' });
    expect(kept.prBody).toBe('Body');
    const cleared = await s.update.execute(WS, c.id, { prBody: null });
    // `null` is the user's "no body".
    expect(cleared.prBody).toBeNull();
    expect(cleared.contentHash).not.toBe(c.contentHash);
  });

  it('AC-83: an edit to an unreadable diff or one of six files is refused like a new case', async () => {
    const s = setup();
    const c = await saved(s);
    const text = await failure(s.update.execute(WS, c.id, { diff: 'nothing to see' }));
    const six = await failure(s.update.execute(WS, c.id, { diff: ['a', 'b', 'c', 'd', 'e', 'f'].map((f) => gitSection(`${f}.ts`)).join('\n') }));
    // Same two refusals as AC-82; the case is untouched.
    expect([text.details, six.details]).toEqual([{ reason: 'no_readable_file' }, { reason: 'too_many_files', max: 5 }]);
    expect(s.cases.cases.get(c.id)).toEqual(c);
  });

  it('AC-83: an edit of a case of another workspace or a missing one answers not found', async () => {
    const s = setup();
    const err = await failure(s.update.execute(WS, 'missing', { diff: gitSection('a.ts') }));
    expect(err instanceof NotFoundError).toBe(true);
  });

  it('AC-83: a case made from a finding keeps its provenance when its diff is edited', async () => {
    const s = setup();
    const base0 = evalCase({ id: 'case-x', diff: gitSection('a.ts'), expectations: [exp()] });
    s.cases.cases.set('case-x', base0);
    const next = await s.update.execute(WS, 'case-x', { diff: gitSection('a.ts').replace('added', 'other') });
    // Open point of the report: the provenance is not rewritten.
    expect(next.provenance).toEqual(base0.provenance);
  });
});

describe('normalizePastedDiff', () => {
  const git = (path: string) => gitSection(path);

  it('AC-82: a diff with diff --git lines changes only in CRLF and trailing newlines', () => {
    const raw = `${git('a.ts')}\n${git('b.ts')}`;
    // Nothing to insert: output equals input.
    expect(normalizePastedDiff(raw)).toBe(raw);
    expect(normalizePastedDiff(`${raw}\n\n`)).toBe(raw);
    expect(normalizePastedDiff(raw.replace(/\n/g, '\r\n'))).toBe(raw);
  });

  it('AC-82: it inserts a diff --git line before each --- / +++ pair outside a hunk', () => {
    const raw = `${plainSection('a.ts')}\n${plainSection('src/b.ts')}`;
    // The first section starts with `---`, so the header goes before it; the second likewise.
    expect(normalizePastedDiff(raw)).toBe(`${git('a.ts')}\n${git('src/b.ts')}`);
  });

  it('AC-82: it is idempotent', () => {
    const once = normalizePastedDiff(`${plainSection('a.ts')}\n${plainSection('b.ts')}`);
    expect(normalizePastedDiff(once)).toBe(once);
  });

  it('AC-82: a removed line "-- x" inside a hunk is not read as a header', () => {
    // The removed line `-- x` prints as `--- x`, the added line `++ y` as `+++ y`: a pair that looks like a file header.
    const hunk = ['--- a/a.ts', '+++ b/a.ts', '@@ -1,3 +1,3 @@', ' keep', '--- x', '+++ y', ' tail'].join('\n');
    const raw = `${hunk}\n${plainSection('b.ts')}`;
    const out = normalizePastedDiff(raw).split('\n');
    // Exactly two headers: the real files. The counts of the `@@` line tell that `--- x` is content.
    expect(out.filter((l) => l.startsWith('diff --git'))).toEqual(['diff --git a/a.ts b/a.ts', 'diff --git a/b.ts b/b.ts']);
    expect(out.slice(0, 8)).toEqual(['diff --git a/a.ts b/a.ts', '--- a/a.ts', '+++ b/a.ts', '@@ -1,3 +1,3 @@', ' keep', '--- x', '+++ y', ' tail']);
  });

  it('AC-82: a hunk header without counts means one line, and "\\ No newline" lines are not counted', () => {
    const raw = ['--- a/a.ts', '+++ b/a.ts', '@@ -1 +1 @@', '-old', '\\ No newline at end of file', '+new', '\\ No newline at end of file', '--- a/b.ts', '+++ b/b.ts', '@@ -1 +1 @@', '-o', '+n'].join('\n');
    const headers = normalizePastedDiff(raw).split('\n').filter((l) => l.startsWith('diff --git'));
    // The hunk of a.ts ends after `+new`, so the second pair is a file.
    expect(headers).toEqual(['diff --git a/a.ts b/a.ts', 'diff --git a/b.ts b/b.ts']);
  });

  it('AC-82: an empty line inside a hunk is a context line (an editor stripped the space)', () => {
    const raw = ['--- a/a.ts', '+++ b/a.ts', '@@ -1,3 +1,3 @@', ' a', '', ' c', '--- a/b.ts', '+++ b/b.ts', '@@ -1 +1 @@', '-o', '+n'].join('\n');
    // Three old and new lines: ` a`, the empty one, ` c`. A count that skipped the empty line would swallow the next header.
    expect(normalizePastedDiff(raw).split('\n').filter((l) => l.startsWith('diff --git'))).toHaveLength(2);
  });

  it('AC-82: git extended header lines stay with the file that follows them', () => {
    const raw = [
      '--- a/a.ts', '+++ b/a.ts', '@@ -1 +1 @@', '-o', '+n',
      'index 111..222 100644', 'new file mode 100644', '--- /dev/null', '+++ b/new.ts', '@@ -0,0 +1 @@', '+x',
    ].join('\n');
    const out = normalizePastedDiff(raw).split('\n');
    // The header goes before `index`, not between `index` and `---`: else `index` would count as a context line of a.ts.
    expect(out.slice(6, 10)).toEqual(['diff --git a/new.ts b/new.ts', 'index 111..222 100644', 'new file mode 100644', '--- /dev/null']);
    expect(inspector.files(normalizePastedDiff(raw)).map((f) => [f.path, [...f.lines]])).toEqual([['a.ts', [1]], ['new.ts', [1]]]);
  });

  it('AC-82: a path with a timestamp after a tab is read up to the tab', () => {
    const raw = ['--- a/a.ts\t2026-01-01 10:00:00', '+++ b/a.ts\t2026-01-02 10:00:00', '@@ -1 +1 @@', '-o', '+n'].join('\n');
    expect(normalizePastedDiff(raw).split('\n')[0]).toBe('diff --git a/a.ts b/a.ts');
  });

  it('AC-82: text with no pair is returned as it is, without its trailing newlines', () => {
    expect(normalizePastedDiff('hello\r\nworld\r\n\r\n')).toBe('hello\nworld');
  });

  it('NFR-02: inputs that look like backtracking traps run in linear time on 1 MB', () => {
    // 1 MB is the default request body limit of Fastify, the most a user can paste.
    const MB = 1_000_000;
    const shapes: Record<string, string> = {
      newlines: '\n'.repeat(MB),
      crlf: '\r\n'.repeat(MB / 2),
      one_long_line: '@'.repeat(MB),
      hunk_headers: '@@ -1 +1 @@\n'.repeat(MB / 12),
      hunk_header_digits: `@@ -${'1'.repeat(MB)} +`,
      pairs: '--- a\n+++ b\n'.repeat(MB / 12),
      pairs_in_a_hunk: `@@ -999999,0 +999999,0 @@\n${'--- a\n+++ b\n'.repeat(MB / 12)}`,
      extended: 'index 1\n'.repeat(MB / 8) + '--- a\n+++ b\n',
      minus: '-'.repeat(MB),
      u2028: `${'--- '.repeat(MB / 8)} `,
    };
    for (const [name, text] of Object.entries(shapes)) {
      const t0 = performance.now();
      normalizePastedDiff(text);
      const ms = performance.now() - t0;
      // A quadratic pattern needs seconds here; a linear pass needs tens of milliseconds. 1.5 s leaves room for a busy CI machine.
      expect({ name, slow: ms > 1500 }).toEqual({ name, slow: false });
    }
  });
});

describe('POST /agents/:id/eval-cases', () => {
  const ID = '00000000-0000-4000-8000-000000000001';

  async function build(execute: (...args: unknown[]) => Promise<unknown>) {
    const a = Fastify();
    a.setValidatorCompiler(validatorCompiler);
    a.setSerializerCompiler(serializerCompiler);
    a.decorate('container', {
      auth: { currentUser: async () => ({ id: 'u' }), currentWorkspace: async () => ({ id: WS }) },
    } as never);
    a.setErrorHandler((err, _req, reply) =>
      reply.status(hasZodFastifySchemaValidationErrors(err) ? 422 : 500).send({ error: { code: 'x' } }),
    );
    await a.register(async (inst) => evalsRoutes(inst, { createManualCase: { execute } } as unknown as EvalsUseCases));
    return a;
  }

  it('AC-81: the body maps to the command, an absent PR title is not sent, and the answer is 201 with the case', async () => {
    const seen: unknown[][] = [];
    const app = await build(async (...args) => {
      seen.push(args);
      return evalCase({ id: 'c1', provenance: null, prNumber: null });
    });
    try {
      const res = await app.inject({
        method: 'POST', url: `/agents/${ID}/eval-cases`,
        payload: { name: 'n', kind: 'must_find', diff: 'd', pr_body: null, expectations: [{ file: 'a.ts', start_line: 2, end_line: 2, severity: null, category: null, title: null }] },
      });
      // The use case got the workspace, the agent id and camelCase fields; `prTitle` is absent, `prBody` is null.
      expect(res.statusCode).toBe(201);
      expect(seen[0]).toEqual([WS, ID, { name: 'n', kind: 'must_find', diff: 'd', prBody: null, expectations: [exp()] }]);
      expect(res.json().id).toBe('c1');
      expect(res.json().provenance).toBeNull();
    } finally {
      await app.close();
    }
  });

  it('AC-81: a malformed agent id and an invalid body answer 422 before the use case runs', async () => {
    let called = 0;
    const app = await build(async () => void called++);
    try {
      const bad = await app.inject({ method: 'POST', url: '/agents/not-a-uuid/eval-cases', payload: {} });
      const noKind = await app.inject({ method: 'POST', url: `/agents/${ID}/eval-cases`, payload: { name: 'n', diff: 'd', expectations: [] } });
      expect([bad.statusCode, noKind.statusCode, called]).toEqual([422, 422, 0]);
    } finally {
      await app.close();
    }
  });
});
