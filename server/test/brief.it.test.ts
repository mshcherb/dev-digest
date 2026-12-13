/**
 * `GET|POST /pulls/:id/brief` over a real Postgres (Testcontainers): the routes through the real
 * module, store, input readers and model gateway. The model transport is a recording double, GitHub
 * is the mock, every secret is fake, and the three `overrides.llm` doubles throw on any call, so an
 * accidental intent computation or other `container.llm(...)` use fails the test.
 * (Docker only; the dev database is never touched: the app gets the container's db.)
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, rm, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PrBriefResponse } from '@devdigest/shared';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import {
  BLAST_FULL,
  BLAST_NO_DATA,
  BLAST_PARTIAL,
  DEFAULT_FILES,
  GOOD_ANSWER,
  addPr,
  addRepo,
  buildBriefApp,
  gate,
  ok,
  setFiles,
  storedBriefJson,
  successResponse,
  untilAbort,
  type BriefHarness,
  type HarnessOptions,
} from './helpers/brief-harness.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import { canonicalPrInputs } from '../src/modules/intent/domain/staleness.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

if (!hasDocker) {
  // eslint-disable-next-line no-console
  console.warn('[brief] Docker not available: skipping integration tests.');
}

const GHOST = '00000000-0000-4000-8000-000000000000';

async function put(root: string, rel: string, text: string): Promise<void> {
  const file = join(root, rel);
  await mkdir(join(file, '..'), { recursive: true });
  await writeFile(file, text);
}

d('PR brief routes (Testcontainers pg)', () => {
  let pg: PgFixture;
  let tmp: string;
  let cloneRoot: string;
  let workspaceId: string;
  let repoId: string;
  let noCloneRepoId: string;
  let specRepoId: string;
  let otherRepoId: string;
  let seq = 100;
  const open: BriefHarness[] = [];

  const clone = (name: string): string => join(cloneRoot, 'acme', name);

  async function harness(over: Partial<HarnessOptions> = {}): Promise<BriefHarness> {
    const h = await buildBriefApp({ pg, cloneRoot, ...over });
    open.push(h);
    return h;
  }

  const get = (h: BriefHarness, prId: string) => h.app.inject({ method: 'GET', url: `/pulls/${prId}/brief` });
  /** POST and prove the request itself made no call on any `overrides.llm` double (NFR-01). */
  async function post(h: BriefHarness, prId: string) {
    const res = await h.app.inject({ method: 'POST', url: `/pulls/${prId}/brief` });
    expect(h.llmCalls()).toBe(0);
    return res;
  }
  const parsed = (res: { statusCode: number; json: () => unknown }) => {
    expect(res.statusCode).toBe(200);
    return PrBriefResponse.parse(res.json());
  };
  const newPr = (over: Partial<Parameters<typeof addPr>[3]> = {}, repo = repoId) =>
    addPr(pg, workspaceId, repo, { number: seq++, ...over });

  beforeAll(async () => {
    tmp = await mkdtemp(join(tmpdir(), 'brief-it-'));
    cloneRoot = join(tmp, 'clones');
    for (const name of ['briefapp', 'specapp', 'otherapp']) await mkdir(clone(name), { recursive: true });
    await put(clone('specapp'), 'docs/a.md', '# A\nSPEC_A_BODY\n');
    await put(clone('specapp'), 'docs/shared.md', '# S\nSPEC_SHARED_BODY\n');
    await put(clone('specapp'), 'docs/b.md', '# B\nSPEC_B_BODY\n');
    await put(clone('specapp'), 'docs/gone.md', '# G\nSPEC_GONE_BODY\n');
    await put(clone('specapp'), 'docs/disabled.md', '# D\nSPEC_DISABLED_BODY\n');
    await put(clone('otherapp'), 'docs/other.md', '# O\nSPEC_OTHER_BODY\n');

    pg = await startPg();
    await seed(pg.handle.db);
    const [ws] = await pg.handle.db.select().from(t.workspaces).where(eq(t.workspaces.name, 'default'));
    workspaceId = ws!.id;
    repoId = await addRepo(pg, workspaceId, 'briefapp', clone('briefapp'));
    noCloneRepoId = await addRepo(pg, workspaceId, 'noclone', null);
    specRepoId = await addRepo(pg, workspaceId, 'specapp', clone('specapp'));
    otherRepoId = await addRepo(pg, workspaceId, 'otherapp', clone('otherapp'));
  }, 180_000);

  afterAll(async () => {
    await pg?.stop();
    if (tmp) await rm(tmp, { recursive: true, force: true });
  });

  afterEach(async () => {
    await Promise.all(open.splice(0).map((h) => h.close()));
  });

  // ---------------------------------------------------------------- GET

  it('AC-23: GET without a stored brief answers brief null, stale false, with no model request and no GitHub read', async () => {
    const h = await harness();
    const prId = await newPr();

    const res = await get(h, prId);

    expect(parsed(res)).toEqual({ brief: null, stale: false });
    expect(h.transport.seen).toHaveLength(0);
    expect(h.llmCalls()).toBe(0);
    expect(h.github.reads).toEqual([]);
  });

  it('AC-22: GET returns the stored brief and stale false after a POST, with no model request', async () => {
    const h = await harness();
    const prId = await newPr();
    const posted = parsed(await post(h, prId));
    expect(h.transport.seen).toHaveLength(1);

    const res = parsed(await get(h, prId));

    expect(res.brief).toEqual(posted.brief);
    expect(res.stale).toBe(false);
    expect(h.transport.seen).toHaveLength(1);
    expect(h.llmCalls()).toBe(0);
  });

  it('AC-24: a stored brief that does not parse answers brief null and logs the PR id, never the stored text', async () => {
    const h = await harness();
    const prId = await newPr();
    await pg.handle.db
      .insert(t.prBrief)
      .values({ prId, json: { summary: 'CORRUPT_TEXT_SENTINEL_24', unexpected: true } });

    const res = parsed(await get(h, prId));

    expect(res).toEqual({ brief: null, stale: false });
    const warn = h.logger.entries.filter((e) => e.msg === 'brief-cache: stored brief does not parse');
    expect(warn).toHaveLength(1);
    expect(warn[0]!.level).toBe('warn');
    expect(warn[0]!.obj.prId).toBe(prId);
    expect(JSON.stringify(h.logger.entries)).not.toContain('CORRUPT_TEXT_SENTINEL_24');
    expect(h.transport.seen).toHaveLength(0);
  });

  // ---------------------------------------------------------------- staleness

  it('AC-32: the head SHA of the PR moved → GET answers stale true and makes no model request', async () => {
    const h = await harness();
    const prId = await newPr();
    await post(h, prId);
    expect(parsed(await get(h, prId)).stale).toBe(false);

    await pg.handle.db.update(t.pullRequests).set({ headSha: 'head-2' }).where(eq(t.pullRequests.id, prId));

    const res = parsed(await get(h, prId));
    expect(res.stale).toBe(true);
    expect(res.brief).not.toBeNull();
    expect(h.transport.seen).toHaveLength(1);
  });

  it('AC-32: pr_files replaced under the same head SHA → GET answers stale true', async () => {
    const h = await harness();
    const prId = await newPr();
    await post(h, prId);

    await setFiles(pg, prId, [...DEFAULT_FILES, { path: 'src/new.ts', additions: 1, deletions: 0, patch: null }]);

    expect(parsed(await get(h, prId)).stale).toBe(true);
    expect(h.transport.seen).toHaveLength(1);
  });

  it('AC-37: generated after the sync moved head_sha but before pr_files changed → refreshing pr_files under that head is stale', async () => {
    const h = await harness();
    const prId = await newPr();
    // The repo sync moved the head, the file list is still the old one.
    await pg.handle.db.update(t.pullRequests).set({ headSha: 'head-2' }).where(eq(t.pullRequests.id, prId));
    const posted = parsed(await post(h, prId));
    expect(posted.brief!.meta.head_sha).toBe('head-2');
    expect(parsed(await get(h, prId)).stale).toBe(false);

    // `GET /pulls/:id` refreshes the files under the same head SHA.
    await setFiles(pg, prId, [
      { path: 'src/a.ts', additions: 5, deletions: 0, patch: '@@ -1,2 +1,7 @@\n a\n+b\n+c\n+d\n+e\n+f\n c' },
    ]);

    expect(parsed(await get(h, prId)).stale).toBe(true);
  });

  // ---------------------------------------------------------------- POST: store

  it('AC-27: POST stores exactly the response and a second POST replaces the row', async () => {
    const h = await harness();
    const prId = await newPr();
    const second = { ...GOOD_ANSWER, summary: 'SECOND_SUMMARY' };
    h.transport.set(ok(), ok(second));

    const first = parsed(await post(h, prId));
    expect(first.stale).toBe(false);
    expect(first.brief!.summary).toBe(GOOD_ANSWER.summary);
    expect(await storedBriefJson(pg, prId)).toEqual(first.brief);

    const replaced = parsed(await post(h, prId));
    expect(replaced.brief!.summary).toBe('SECOND_SUMMARY');
    const rows = await pg.handle.db.select().from(t.prBrief).where(eq(t.prBrief.prId, prId));
    expect(rows).toHaveLength(1);
    expect(rows[0]!.json).toEqual(replaced.brief);
    expect(parsed(await get(h, prId)).brief).toEqual(replaced.brief);
    expect(h.transport.seen).toHaveLength(2);
  });

  it('AC-25: POST makes exactly one model request with the default model, flat risks mapped into the Risks wrapper (AC-26)', async () => {
    const h = await harness();
    const prId = await newPr();

    const res = parsed(await post(h, prId));

    expect(h.transport.seen).toHaveLength(1);
    expect(h.transport.seen[0]!.url).toContain('openrouter.ai');
    expect(h.transport.seen[0]!.body.model).toBe('deepseek/deepseek-v4-flash');
    expect(res.brief!.risks.risks.map((r) => r.title)).toEqual(['New line in a']);
    expect(res.brief!.risks.risks[0]!.file_refs).toEqual(['src/a.ts:2']);
    expect(res.brief!.review_focus).toEqual(GOOD_ANSWER.review_focus);
  });

  it('AC-30: the stored meta holds every field', async () => {
    const h = await harness();
    const prId = await newPr();
    h.transport.set(ok(GOOD_ANSWER, { cost: 0.0042 }));

    const res = parsed(await post(h, prId));

    const stored = (await storedBriefJson(pg, prId)) as { meta: Record<string, unknown> };
    expect(Object.keys(stored.meta).sort()).toEqual(
      [
        'attempts',
        'cost_usd',
        'dropped',
        'files_fingerprint',
        'generated_at',
        'head_sha',
        'missing_inputs',
        'model',
        'provider',
        'tokens_in',
        'tokens_out',
      ].sort(),
    );
    const meta = res.brief!.meta;
    expect(meta.head_sha).toBe('head-1');
    expect(meta.files_fingerprint).toMatch(/^[0-9a-f]{64}$/);
    expect(Number.isNaN(Date.parse(meta.generated_at))).toBe(false);
    expect(meta.provider).toBe('openrouter');
    expect(meta.model).toBe('deepseek/deepseek-v4-flash');
    expect(meta.tokens_in).toBe(1000);
    expect(meta.tokens_out).toBe(200);
    expect(meta.cost_usd).toBe(0.0042);
    expect(meta.attempts).toBe(1);
    expect(meta.dropped).toEqual({ risks: 0, review_focus: 0 });
    expect(Array.isArray(meta.missing_inputs)).toBe(true);
  });

  it('AC-63: invented paths and lines are dropped, counted in meta and in the log line', async () => {
    const h = await harness();
    const prId = await newPr();
    h.transport.set(
      ok({
        summary: 'Mixed answer.',
        risks: [
          GOOD_ANSWER.risks[0],
          { kind: 'x', title: 'Ghost', explanation: 'e', severity: 'low', file_refs: ['src/ghost.ts:3'] },
        ],
        review_focus: [
          { file: 'src/a.ts', line: 2, reason: 'real' },
          { file: 'src/ghost.ts', line: 3, reason: 'invented path' },
          { file: 'src/a.ts', line: 99, reason: 'line outside every hunk' },
        ],
      }),
    );

    const res = parsed(await post(h, prId));

    expect(res.brief!.meta.dropped).toEqual({ risks: 1, review_focus: 2 });
    expect(res.brief!.risks.risks.map((r) => r.title)).toEqual(['New line in a']);
    expect(res.brief!.review_focus).toEqual([{ file: 'src/a.ts', line: 2, reason: 'real' }]);
    expect(h.logger.briefLines).toHaveLength(1);
    expect(h.logger.briefLines[0]!.obj.dropped).toEqual({ risks: 1, reviewFocus: 2 });
  });

  // ---------------------------------------------------------------- inputs (AC-18, AC-38..AC-52)

  it('AC-40: no intent, no description, no usable blast data, no linked issue, no clone → every input named with its reason', async () => {
    const h = await harness({ blast: BLAST_NO_DATA });
    const prId = await newPr({ body: '' }, noCloneRepoId);

    const res = parsed(await post(h, prId));

    expect(res.brief!.meta.missing_inputs).toEqual([
      { input: 'description', reason: 'empty' },
      { input: 'intent', reason: 'not_available' },
      { input: 'blast_radius', reason: 'unavailable:no_data' },
      { input: 'linked_issue', reason: 'not_referenced' },
      { input: 'specs', reason: 'not_cloned' },
    ]);
    expect(h.transport.userText()).toContain('not available: intent (not_available)');
    // AC-38: no intent was computed, none was stored.
    const intents = await pg.handle.db.select().from(t.prIntent).where(eq(t.prIntent.prId, prId));
    expect(intents).toEqual([]);
    expect(h.github.reads).toEqual([]);
  });

  it('AC-39/AC-42: a stale intent and a partial blast are used and recorded with their reasons', async () => {
    const h = await harness({ blast: BLAST_PARTIAL, github: { issues: { 'acme/briefapp#12': { number: 12, title: 'ISSUE_TITLE', body: 'ISSUE_BODY', state: 'open' } } } });
    const prId = await newPr({ body: 'Closes #12' });
    await pg.handle.db.insert(t.prIntent).values({
      prId,
      workspaceId,
      intent: 'STALE_INTENT_TEXT',
      confidence: 'high',
      headSha: 'head-1',
      prHash: 'an-old-hash',
      baseHash: 'b',
      inputHash: 'i',
      provider: 'openrouter',
      model: 'm',
    });

    const res = parsed(await post(h, prId));

    expect(res.brief!.meta.missing_inputs).toEqual([
      { input: 'intent', reason: 'outdated' },
      { input: 'blast_radius', reason: 'partial:index_partial' },
      { input: 'specs', reason: 'none_attached' },
    ]);
    const user = h.transport.userText();
    expect(user).toContain('STALE_INTENT_TEXT');
    expect(user).toContain('src/caller.ts');
  });

  it('AC-18/AC-41: a current intent, a full blast and a linked issue leave only the specs note; blast read without any model', async () => {
    const h = await harness({
      blast: BLAST_FULL,
      github: { issues: { 'acme/briefapp#12': { number: 12, title: 'ISSUE_TITLE', body: 'ISSUE_BODY', state: 'open' } } },
    });
    const pr = { number: seq++, title: 'Add b to a', body: 'Closes #12', headSha: 'head-1', branch: 'feat/x' };
    const prId = await addPr(pg, workspaceId, repoId, pr);
    await pg.handle.db.insert(t.prIntent).values({
      prId,
      workspaceId,
      intent: 'CURRENT_INTENT_TEXT',
      confidence: 'high',
      headSha: pr.headSha,
      prHash: createHash('sha256')
        .update(canonicalPrInputs({ headSha: pr.headSha, title: pr.title, body: pr.body, branch: pr.branch }))
        .digest('hex'),
      baseHash: 'b',
      inputHash: 'i',
      provider: 'openrouter',
      model: 'm',
    });

    const res = parsed(await post(h, prId));

    expect(res.brief!.meta.missing_inputs).toEqual([{ input: 'specs', reason: 'none_attached' }]);
    const user = h.transport.userText();
    expect(user).toContain('CURRENT_INTENT_TEXT');
    expect(user).toContain('ISSUE_TITLE');
    expect(user).toContain('src/caller.ts');
  });

  it('AC-43: a blast read that throws is recorded as unavailable (read_failed) and the brief is still made', async () => {
    const h = await harness({ blast: new Error('index exploded') });
    const prId = await newPr();

    const res = parsed(await post(h, prId));

    expect(res.brief!.meta.missing_inputs).toContainEqual({
      input: 'blast_radius',
      reason: 'unavailable:read_failed',
    });
    expect(h.transport.seen).toHaveLength(1);
  });

  it('AC-47: the first #N of the description is fetched once at generation time; AC-48: no #N → no GitHub read', async () => {
    const h = await harness({
      github: { issues: { 'acme/briefapp#7': { number: 7, title: 'ISSUE_SEVEN', body: 'b', state: 'open' } } },
    });
    const referenced = await newPr({ body: 'Fixes #7 and also #9' });
    const plain = await newPr({ body: 'No reference here.' });

    const withIssue = parsed(await post(h, referenced));
    expect(h.github.reads.filter((r) => r.method === 'fetchIssueOnce')).toEqual([
      { method: 'fetchIssueOnce', repo: 'acme/briefapp', number: 7 },
    ]);
    expect(h.transport.userText(0)).toContain('ISSUE_SEVEN');
    expect(withIssue.brief!.meta.missing_inputs.some((m) => m.input === 'linked_issue')).toBe(false);

    const without = parsed(await post(h, plain));
    expect(h.github.reads.filter((r) => r.method === 'fetchIssueOnce')).toHaveLength(1);
    expect(without.brief!.meta.missing_inputs).toContainEqual({ input: 'linked_issue', reason: 'not_referenced' });
  });

  it('AC-49: a linked-issue fetch that throws is recorded as unavailable after exactly one request', async () => {
    const h = await harness({
      github: {
        issueOnce: async () => {
          throw new Error('GitHub is down');
        },
      },
    });
    const prId = await newPr({ body: 'Closes #5' });

    const res = parsed(await post(h, prId));

    expect(res.brief!.meta.missing_inputs).toContainEqual({ input: 'linked_issue', reason: 'unavailable' });
    expect(h.github.reads.filter((r) => r.method === 'fetchIssueOnce')).toHaveLength(1);
    expect(h.transport.seen).toHaveLength(1);
  });

  it('NFR-09: a linked-issue fetch that never answers is aborted at 10 s, recorded as unavailable, and the generation goes on', async () => {
    let aborted = false;
    const h = await harness({
      github: {
        issueOnce: (_repo, _n, signal) =>
          untilAbort(
            signal,
            new Promise<never>(() => undefined),
          ).catch((err: unknown) => {
            aborted = true;
            throw err;
          }),
      },
    });
    const prId = await newPr({ body: 'Closes #5' });

    const pending = post(h, prId);
    await vi.waitFor(() => expect(h.timer.registered).toContain(10_000));
    await h.timer.advance(10_000);
    const res = parsed(await pending);

    expect(aborted).toBe(true);
    expect(res.brief!.meta.missing_inputs).toContainEqual({ input: 'linked_issue', reason: 'unavailable' });
    expect(h.github.reads.filter((r) => r.method === 'fetchIssueOnce')).toHaveLength(1);
    expect(h.transport.seen).toHaveLength(1);
  });

  describe('specs of the PR repository', () => {
    beforeAll(async () => {
      const { db } = pg.handle;
      const agent = async (name: string, enabled: boolean): Promise<string> => {
        const [row] = await db
          .insert(t.agents)
          .values({ workspaceId, name, provider: 'openai', model: 'gpt-4.1', systemPrompt: 'review', enabled })
          .returning();
        return row!.id;
      };
      // Names sort alpha < beta; `shared.md` sits in both, the first agent's position wins.
      const alpha = await agent('brief-spec-alpha', true);
      const beta = await agent('brief-spec-beta', true);
      const off = await agent('brief-spec-off', false);
      const attach = async (agentId: string, repo: string, paths: string[]) => {
        await db.insert(t.agentContextDocuments).values(
          paths.map((path, position) => ({ workspaceId, agentId, repoId: repo, path, position })),
        );
      };
      await attach(beta, specRepoId, ['docs/b.md', 'docs/shared.md', 'docs/gone.md']);
      await attach(alpha, specRepoId, ['docs/a.md', 'docs/shared.md']);
      await attach(alpha, otherRepoId, ['docs/other.md']);
      await attach(off, specRepoId, ['docs/disabled.md']);
    });

    it('AC-50: documents of every enabled agent in agent-name order, first position wins, no disabled agent, no other repository', async () => {
      const h = await harness();
      const prId = await newPr({}, specRepoId);

      const res = parsed(await post(h, prId));

      const user = h.transport.userText();
      const at = (marker: string) => user.indexOf(marker);
      expect(at('SPEC_A_BODY')).toBeGreaterThan(-1);
      expect(at('SPEC_A_BODY')).toBeLessThan(at('SPEC_SHARED_BODY'));
      expect(at('SPEC_SHARED_BODY')).toBeLessThan(at('SPEC_B_BODY'));
      expect(at('SPEC_B_BODY')).toBeLessThan(at('SPEC_GONE_BODY'));
      expect(user.split('SPEC_SHARED_BODY')).toHaveLength(2);
      expect(user).not.toContain('SPEC_DISABLED_BODY');
      expect(user).not.toContain('SPEC_OTHER_BODY');
      expect(res.brief!.meta.missing_inputs.some((m) => m.input.startsWith('spec'))).toBe(false);
    });

    it('AC-51: an attached document deleted from the clone is left out and recorded with its path and reason', async () => {
      await unlink(join(clone('specapp'), 'docs/gone.md'));
      const h = await harness();
      const prId = await newPr({}, specRepoId);

      const res = parsed(await post(h, prId));

      expect(res.brief!.meta.missing_inputs).toContainEqual({ input: 'spec_document:docs/gone.md', reason: 'missing' });
      const user = h.transport.userText();
      expect(user).not.toContain('SPEC_GONE_BODY');
      expect(user).toContain('SPEC_B_BODY');
      // The trusted note counts skipped documents; the path never becomes a trusted line.
      expect(user).toContain('1 spec documents skipped');
    });
  });

  // ---------------------------------------------------------------- POST failures

  it('AC-75: no API key for the provider → 500 config_error naming it, no GitHub or model request, the stored row unchanged', async () => {
    const withKey = await harness();
    const prId = await newPr({ body: 'Closes #3' });
    const before = parsed(await post(withKey, prId));
    const stored = await storedBriefJson(pg, prId);

    const h = await harness({ keys: {} });
    const res = await post(h, prId);

    expect(res.statusCode).toBe(500);
    expect(res.json().error.code).toBe('config_error');
    expect(res.json().error.message).toContain('openrouter');
    expect(res.json().error.details).toEqual({ provider: 'openrouter' });
    expect(h.github.reads).toEqual([]);
    expect(h.transport.seen).toHaveLength(0);
    expect(await storedBriefJson(pg, prId)).toEqual(stored);
    expect(stored).toEqual(before.brief);
    expect(h.logger.briefLines).toHaveLength(1);
    expect(h.logger.briefLines[0]!.obj.outcome).toBe('config_error');
  });

  it('AC-80: a PR without changed files → 422 validation_error, no request, no log line', async () => {
    const h = await harness();
    const prId = await newPr({ files: [] });

    const res = await post(h, prId);

    expect(res.statusCode).toBe(422);
    expect(res.json().error.code).toBe('validation_error');
    expect(h.transport.seen).toHaveLength(0);
    expect(h.github.reads).toEqual([]);
    expect(h.logger.briefLines).toHaveLength(0);
    expect(await storedBriefJson(pg, prId)).toBeUndefined();
  });

  it('AC-81: two overlapping POSTs for one PR → one 200 and one 409 brief_in_progress, one request; the lock is released afterwards', async () => {
    const h = await harness();
    const prId = await newPr();
    const held = gate();
    h.transport.set(async (req) => {
      await held.promise;
      return successResponse(req.url);
    });

    const first = post(h, prId);
    await vi.waitFor(() => expect(h.transport.seen).toHaveLength(1));
    const second = await post(h, prId);
    expect(second.statusCode).toBe(409);
    expect(second.json().error.code).toBe('brief_in_progress');

    held.release();
    expect((await first).statusCode).toBe(200);
    expect(h.transport.seen).toHaveLength(1);
    expect(h.logger.briefLines).toHaveLength(1);

    expect((await post(h, prId)).statusCode).toBe(200);
    expect(h.transport.seen).toHaveLength(2);
  });

  it('AC-83: the sixth POST within a minute, across PRs and counting a 409, → 429 rate_limited and no request', async () => {
    const config = { ...loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv), nodeEnv: 'production' as const, logLevel: 'silent' };
    const h = await harness({ config });
    const one = await newPr();
    const two = await newPr();
    const held = gate();
    h.transport.set(
      async (req) => {
        await held.promise;
        return successResponse(req.url);
      },
      (req) => successResponse(req.url),
    );

    const first = post(h, one);
    await vi.waitFor(() => expect(h.transport.seen).toHaveLength(1));
    expect((await post(h, one)).statusCode).toBe(409);
    held.release();
    expect((await first).statusCode).toBe(200);
    for (let i = 0; i < 3; i++) expect((await post(h, two)).statusCode).toBe(200);
    expect(h.transport.seen).toHaveLength(4);

    const limited = await post(h, two);

    expect(limited.statusCode).toBe(429);
    expect(limited.json().error.code).toBe('rate_limited');
    expect(h.transport.seen).toHaveLength(4);
    // Reading is not limited by the POST rule.
    expect((await get(h, two)).statusCode).toBe(200);
  });

  // ---------------------------------------------------------------- access

  it('AC-85: a PR of another workspace → 404 on both routes, nothing of it leaks', async () => {
    const { db } = pg.handle;
    const [other] = await db.insert(t.workspaces).values({ name: `other-${seq}` }).returning();
    const otherRepo = await addRepo(pg, other!.id, `foreign-${seq}`, null);
    const foreign = await addPr(pg, other!.id, otherRepo, { number: seq++, title: 'FOREIGN_TITLE_SENTINEL' });
    const h = await harness();

    for (const res of [await get(h, foreign), await post(h, foreign)]) {
      expect(res.statusCode).toBe(404);
      expect(res.json().error.code).toBe('not_found');
      expect(res.body).not.toContain('FOREIGN_TITLE_SENTINEL');
    }
    expect((await get(h, GHOST)).statusCode).toBe(404);
    expect(h.transport.seen).toHaveLength(0);
    expect(await storedBriefJson(pg, foreign)).toBeUndefined();
  });

  it('AC-86: a malformed id → 422 validation_error on both routes', async () => {
    const h = await harness();

    for (const res of [await get(h, 'not-a-uuid'), await post(h, 'not-a-uuid')]) {
      expect(res.statusCode).toBe(422);
      expect(res.json().error.code).toBe('validation_error');
    }
    expect(h.transport.seen).toHaveLength(0);
  });

  // ---------------------------------------------------------------- log

  it('NFR-06: exactly one brief: line per generation with the listed fields and no input or answer text', async () => {
    const h = await harness({
      github: { issues: { 'acme/briefapp#12': { number: 12, title: 'ISSUE_SENTINEL_06', body: 'ISSUE_BODY_SENTINEL_06', state: 'open' } } },
    });
    const prId = await newPr({ title: 'TITLE_SENTINEL_06', body: 'BODY_SENTINEL_06 closes #12' });
    h.transport.set(ok({ ...GOOD_ANSWER, summary: 'ANSWER_SENTINEL_06' }));

    parsed(await post(h, prId));

    expect(h.logger.briefLines).toHaveLength(1);
    const line = h.logger.briefLines[0]!;
    expect(line.level).toBe('info');
    expect(Object.keys(line.obj).sort()).toEqual(
      ['attempts', 'costUsd', 'cuts', 'dropped', 'model', 'outcome', 'prId', 'provider', 'sectionTokens', 'tokensIn', 'tokensOut'].sort(),
    );
    expect(line.obj).toMatchObject({
      prId,
      provider: 'openrouter',
      model: 'deepseek/deepseek-v4-flash',
      tokensIn: 1000,
      tokensOut: 200,
      attempts: 1,
      outcome: 'ok',
    });
    const text = JSON.stringify(h.logger.entries);
    for (const sentinel of ['TITLE_SENTINEL_06', 'BODY_SENTINEL_06', 'ISSUE_SENTINEL_06', 'ISSUE_BODY_SENTINEL_06', 'ANSWER_SENTINEL_06', 'New line in a']) {
      expect(text).not.toContain(sentinel);
    }
    expect(text).not.toContain('fake');
  });
});
