/**
 * Review runs with project context against real Postgres: attached documents
 * reach the provider's user message and the stored trace. The provider is a
 * stub and secrets are mocks: no real key, no network.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { Review, RunTrace } from '@devdigest/shared';
import { mkdir, mkdtemp, rm, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { waitForPrRuns } from './helpers/runs.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import {
  MockEmbedder,
  MockGitClient,
  MockGitHubClient,
  MockLLMProvider,
  MockSecretsProvider,
} from '../src/adapters/mocks.js';
import * as t from '../src/db/schema.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

if (!hasDocker) {
  // eslint-disable-next-line no-console
  console.warn('[project-context-run] Docker not available — skipping integration tests.');
}

const DIFF = `diff --git a/src/config.ts b/src/config.ts
--- a/src/config.ts
+++ b/src/config.ts
@@ -10,3 +10,4 @@
   port: 3000,
+  stripeKey: "x",
   redisUrl: x,
diff --git a/src/other.ts b/src/other.ts
--- a/src/other.ts
+++ b/src/other.ts
@@ -1,2 +1,3 @@
 a
+b
 c`;

const REVIEW: Review = { verdict: 'approve', summary: 'ok', score: 90, findings: [] };
const BUDGET = 12_000;

async function put(root: string, rel: string, text: string): Promise<void> {
  const file = join(root, rel);
  await mkdir(join(file, '..'), { recursive: true });
  await writeFile(file, text);
}

d('review runs with project context (Testcontainers pg)', () => {
  let pg: PgFixture;
  let app: FastifyInstance;
  let tmp: string;
  let workspaceId: string;
  let repoId: string;
  let otherRepoId: string;
  let prId: string;
  let otherPrId: string;
  let llm: MockLLMProvider;
  let seq = 0;

  const putCtx = (agentId: string, paths: string[], repo = repoId) =>
    app.inject({ method: 'PUT', url: `/agents/${agentId}/context?repo_id=${repo}`, payload: { paths } });

  async function addAgent(strategy: 'single-pass' | 'map-reduce' = 'single-pass'): Promise<string> {
    const [row] = await pg.handle.db
      .insert(t.agents)
      .values({
        workspaceId,
        name: `run-agent-${seq++}`,
        provider: 'openai',
        model: 'gpt-4.1',
        systemPrompt: 'review',
        strategy,
      })
      .returning();
    return row!.id;
  }

  async function addPr(repo: string, number: number): Promise<string> {
    const [pr] = await pg.handle.db
      .insert(t.pullRequests)
      .values({
        workspaceId,
        repoId: repo,
        number,
        title: 'Add rate limiting',
        author: 'a',
        branch: 'feat/x',
        base: 'main',
        headSha: 'a1b2c3d4',
        additions: 2,
        deletions: 0,
        filesCount: 2,
        status: 'needs_review',
        body: 'b',
      })
      .returning();
    return pr!.id;
  }

  /** Start a run, wait for its trace row (the run is `done` before the trace is saved). */
  async function runAgent(agentId: string, pr = prId) {
    llm.calls.length = 0;
    const res = await app.inject({ method: 'POST', url: `/pulls/${pr}/review`, payload: { agentId } });
    expect(res.statusCode).toBe(200);
    const runId = res.json().runs[0].run_id as string;
    await waitForPrRuns(pg.handle.db, pr, { expected: 1 });
    const row = await vi.waitFor(
      async () => {
        const [r] = await pg.handle.db.select().from(t.runTraces).where(eq(t.runTraces.runId, runId));
        expect(r).toBeDefined();
        return r!;
      },
      { timeout: 10_000, interval: 25 },
    );
    const [run] = await pg.handle.db.select().from(t.agentRuns).where(eq(t.agentRuns.id, runId));
    const prompts = llm.calls
      .filter((c) => c.method === 'completeStructured')
      .map((c) => (c.req as { messages: { content: string }[] }).messages[1]!.content);
    return { trace: row.trace as RunTrace, status: run!.status, prompts };
  }

  beforeAll(async () => {
    tmp = await mkdtemp(join(tmpdir(), 'pc-run-it-'));
    const cloneRoot = join(tmp, 'clones');
    const clone = join(cloneRoot, 'acme', 'runapp');
    await put(clone, 'specs/a.md', '# A\nrule one\n');
    await put(clone, 'docs/b.md', '# B\nrule two\n');
    await put(clone, 'docs/gone.md', '# Gone\n');
    await put(clone, 'docs/big8.md', 'x'.repeat(8000));
    await put(clone, 'docs/mid6.md', 'y'.repeat(6000));
    await put(clone, 'docs/low3.md', 'z'.repeat(3000));

    pg = await startPg();
    await seed(pg.handle.db);
    const { db } = pg.handle;
    const [ws] = await db.select().from(t.workspaces).where(eq(t.workspaces.name, 'default'));
    workspaceId = ws!.id;
    const addRepo = async (name: string) => {
      const [row] = await db
        .insert(t.repos)
        .values({
          workspaceId,
          owner: 'acme',
          name,
          fullName: `acme/${name}`,
          clonePath: join(cloneRoot, 'acme', name),
        })
        .returning();
      return row!.id;
    };
    repoId = await addRepo('runapp');
    otherRepoId = await addRepo('otherapp');
    prId = await addPr(repoId, 1);
    otherPrId = await addPr(otherRepoId, 2);

    llm = new MockLLMProvider('openai', { structured: REVIEW });
    app = await buildApp({
      config: loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv),
      db,
      overrides: {
        embedder: new MockEmbedder(),
        git: new MockGitClient({ cloneRoot, diff: DIFF }),
        // the run's intent step must never reach real GitHub or OpenRouter
        secrets: new MockSecretsProvider(),
        github: new MockGitHubClient(),
        // one character = one token: sizes are exact
        tokenizer: { count: (text: string) => text.length },
        llm: { openai: llm },
      },
    });
    await app.ready();
  }, 120_000);

  afterAll(async () => {
    await app?.close();
    await pg?.stop();
    if (tmp) await rm(tmp, { recursive: true, force: true });
  });

  it('AC-17: stored prompt_assembly.specs and specs_read hold the attached documents', async () => {
    const agentId = await addAgent();
    expect((await putCtx(agentId, ['specs/a.md', 'docs/b.md'])).statusCode).toBe(200);
    const r = await runAgent(agentId);
    expect(r.status).toBe('done');
    expect(r.trace.specs_read).toEqual(['specs/a.md', 'docs/b.md']);
    expect(r.trace.prompt_assembly.specs).toContain('### specs/a.md');
    expect(r.trace.prompt_assembly.specs).toContain('rule two');
    expect(r.trace.specs_skipped).toEqual([]);
  });

  it('AC-26: the stored prompt_assembly.specs equals the section the provider received', async () => {
    const agentId = await addAgent();
    await putCtx(agentId, ['specs/a.md']);
    const r = await runAgent(agentId);
    const stored = r.trace.prompt_assembly.specs!;
    expect(stored.startsWith('## Project context\n')).toBe(true);
    expect(r.prompts).toHaveLength(1);
    expect(r.prompts[0]).toContain(stored);
  });

  it('AC-10: after reordering through PUT /agents/:id/context the headings follow the new order', async () => {
    const agentId = await addAgent();
    await putCtx(agentId, ['specs/a.md', 'docs/b.md']);
    const first = (await runAgent(agentId)).prompts[0]!;
    expect(first.indexOf('### specs/a.md')).toBeLessThan(first.indexOf('### docs/b.md'));

    await putCtx(agentId, ['docs/b.md', 'specs/a.md']);
    const second = await runAgent(agentId);
    const prompt = second.prompts[0]!;
    expect(prompt.indexOf('### docs/b.md')).toBeLessThan(prompt.indexOf('### specs/a.md'));
    expect(second.trace.specs_read).toEqual(['docs/b.md', 'specs/a.md']);
  });

  it('AC-19: no attachments → no section, prompt_assembly.specs null', async () => {
    const agentId = await addAgent();
    const r = await runAgent(agentId);
    expect(r.status).toBe('done');
    expect(r.prompts[0]).not.toContain('## Project context');
    expect(r.trace.prompt_assembly.specs ?? null).toBeNull();
    expect(r.trace.specs_read).toEqual([]);
  });

  it('AC-19: every attached document deleted → no section, specs null', async () => {
    await put(join(tmp, 'clones', 'acme', 'runapp'), 'docs/temp1.md', '# T1\n');
    await put(join(tmp, 'clones', 'acme', 'runapp'), 'docs/temp2.md', '# T2\n');
    const agentId = await addAgent();
    expect((await putCtx(agentId, ['docs/temp1.md', 'docs/temp2.md'])).statusCode).toBe(200);
    await unlink(join(tmp, 'clones', 'acme', 'runapp', 'docs/temp1.md'));
    await unlink(join(tmp, 'clones', 'acme', 'runapp', 'docs/temp2.md'));
    const r = await runAgent(agentId);
    expect(r.status).toBe('done');
    expect(r.prompts[0]).not.toContain('## Project context');
    expect(r.trace.prompt_assembly.specs ?? null).toBeNull();
    expect(r.trace.specs_read).toEqual([]);
    expect(r.trace.specs_skipped).toEqual([
      { path: 'docs/temp1.md', reason: 'missing' },
      { path: 'docs/temp2.md', reason: 'missing' },
    ]);
  });

  it('AC-20: a deleted attached file → run done, trace skipped missing, persisted log names it', async () => {
    await put(join(tmp, 'clones', 'acme', 'runapp'), 'docs/vanish.md', '# V\n');
    const agentId = await addAgent();
    await putCtx(agentId, ['specs/a.md', 'docs/vanish.md']);
    await unlink(join(tmp, 'clones', 'acme', 'runapp', 'docs/vanish.md'));
    const r = await runAgent(agentId);
    expect(r.status).toBe('done');
    expect(r.trace.specs_read).toEqual(['specs/a.md']);
    expect(r.trace.specs_skipped).toEqual([{ path: 'docs/vanish.md', reason: 'missing' }]);
    expect(r.trace.log.map((l) => l.msg)).toContain('project context: skipped docs/vanish.md (missing)');
  });

  it('AC-23: 8000 / 6000 / 3000 token documents → first and third read, second over budget', async () => {
    const agentId = await addAgent();
    await putCtx(agentId, ['docs/big8.md', 'docs/mid6.md', 'docs/low3.md']);
    const r = await runAgent(agentId);
    expect(r.trace.specs_read).toEqual(['docs/big8.md', 'docs/low3.md']);
    expect(r.trace.specs_skipped).toEqual([{ path: 'docs/mid6.md', reason: 'over budget' }]);
    expect(r.trace.specs_tokens).toBe(11_000);
  });

  it('AC-24: the provider is called as often with attachments as without (NFR-01)', async () => {
    const plain = await addAgent();
    const withDocs = await addAgent();
    await putCtx(withDocs, ['specs/a.md', 'docs/b.md']);
    const a = await runAgent(plain);
    const aCalls = llm.calls.length;
    const b = await runAgent(withDocs);
    const bCalls = llm.calls.length;
    expect(a.prompts).toHaveLength(1);
    expect(b.prompts).toHaveLength(1);
    expect(bCalls).toBe(aCalls);
  });

  it('NFR-01: a map-reduce run makes one call per file with and without attachments', async () => {
    const plain = await addAgent('map-reduce');
    const withDocs = await addAgent('map-reduce');
    await putCtx(withDocs, ['specs/a.md']);
    const a = await runAgent(plain);
    const b = await runAgent(withDocs);
    expect(b.prompts).toHaveLength(a.prompts.length);
    expect(a.prompts).toHaveLength(2);
  });

  it('AC-29: an agent run on a PR of another repository has no section and no skipped entry', async () => {
    const agentId = await addAgent();
    await putCtx(agentId, ['specs/a.md'], repoId);
    const r = await runAgent(agentId, otherPrId);
    expect(r.status).toBe('done');
    expect(r.prompts[0]).not.toContain('## Project context');
    expect(r.trace.specs_read).toEqual([]);
    expect(r.trace.specs_skipped ?? null).toBeNull();
  });

  it('NFR-02: single-pass and two-file map-reduce over the budget stay within 12000 tokens, every call holds the same section', async () => {
    const paths = ['docs/big8.md', 'docs/mid6.md', 'docs/low3.md'];
    const single = await addAgent('single-pass');
    await putCtx(single, paths);
    const s = await runAgent(single);
    expect(s.trace.specs_tokens!).toBeLessThanOrEqual(BUDGET);
    expect(s.prompts).toHaveLength(1);
    expect(s.prompts[0]).toContain(s.trace.prompt_assembly.specs!);

    const mapped = await addAgent('map-reduce');
    await putCtx(mapped, paths);
    const m = await runAgent(mapped);
    expect(m.trace.specs_tokens!).toBeLessThanOrEqual(BUDGET);
    expect(m.prompts).toHaveLength(2);
    for (const prompt of m.prompts) expect(prompt).toContain(m.trace.prompt_assembly.specs!);
    // no output tokens are spent on documents: the stub reports its own fixed usage
    expect(m.trace.specs_read).toEqual(['docs/big8.md', 'docs/low3.md']);
  });

  it('NFR-04: the agent tab tokens_total equals the trace specs_tokens for the same set', async () => {
    const agentId = await addAgent();
    await putCtx(agentId, ['specs/a.md', 'docs/b.md', 'docs/low3.md']);
    const tab = await app.inject({ method: 'GET', url: `/agents/${agentId}/context?repo_id=${repoId}` });
    expect(tab.statusCode).toBe(200);
    const r = await runAgent(agentId);
    expect(r.trace.specs_tokens).toBe(tab.json().tokens_total);
  });

  it('NFR-06: the persisted log holds the summary line', async () => {
    const agentId = await addAgent();
    await putCtx(agentId, ['specs/a.md', 'docs/b.md']);
    const r = await runAgent(agentId);
    const lines = r.trace.log.map((l) => l.msg).filter((m) => m.includes(' read · '));
    expect(lines).toEqual([`project context: 2 read · 0 skipped · ≈${r.trace.specs_tokens} tokens`]);
  });
});
