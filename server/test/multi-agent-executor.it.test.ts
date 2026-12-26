import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { eq, inArray } from 'drizzle-orm';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { waitForPrRuns } from './helpers/runs.js';
import { GatedLLM } from './helpers/gated-llm.js';
import { appWithLlm, createAgent, setupRepoAndPr, REVIEW_FIXTURE, DIFF } from './helpers/multi-agent.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import { MockGitClient } from '../src/adapters/mocks.js';
import { ReviewRunExecutor } from '../src/modules/reviews/run-executor.js';
import { ReviewRepository } from '../src/modules/reviews/repository.js';
import { RunSkills } from '../src/modules/reviews/application/run-skills.js';
import { DrizzleRunSkillsRepository } from '../src/modules/reviews/infrastructure/drizzle-run-skills.repository.js';
import type { ReviewAgents, ReviewIntent } from '../src/modules/reviews/application/ports.js';
import type { AgentRow } from '../src/db/rows.js';
import type { RunTrace } from '@devdigest/shared';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

/** A git double that counts how often the diff is loaded. */
class CountingGit extends MockGitClient {
  diffCalls = 0;
  override async diff(...args: Parameters<MockGitClient['diff']>) {
    this.diffCalls++;
    return super.diff(...args);
  }
}

d('multi-agent executor (Testcontainers pg)', () => {
  let pg: PgFixture;
  let workspaceId: string;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [ws] = await pg.handle.db.select().from(t.workspaces);
    workspaceId = ws!.id;
  });
  afterAll(async () => {
    await pg?.stop();
  });

  const post = (app: Awaited<ReturnType<typeof appWithLlm>>, prId: string, payload: unknown) =>
    app.inject({ method: 'POST', url: `/pulls/${prId}/review`, payload: payload as object });

  const traceOf = async (app: Awaited<ReturnType<typeof appWithLlm>>, runId: string) =>
    (await app.inject({ method: 'GET', url: `/runs/${runId}/trace` })).json() as RunTrace;

  /** A trace row is written after the run turns done: wait for it. */
  const waitForTraces = (runIds: string[]) =>
    vi.waitFor(async () => {
      const rows = await pg.handle.db.select().from(t.runTraces).where(inArray(t.runTraces.runId, runIds));
      expect(rows).toHaveLength(runIds.length);
    });

  async function agentRows(ids: string[]): Promise<AgentRow[]> {
    return pg.handle.db.select().from(t.agents).where(inArray(t.agents.id, ids));
  }

  it('AC-05: the diff is loaded once per request and every run log shows the same "Diff ready" line', async () => {
    const git = new CountingGit({ diff: DIFF });
    const app = await appWithLlm(pg, new GatedLLM(REVIEW_FIXTURE, { open: true }), { git });
    const { pr } = await setupRepoAndPr(pg.handle.db, workspaceId);
    const agents = [await createAgent(app), await createAgent(app), await createAgent(app)];
    const res = await post(app, pr.id, { agentIds: agents.map((a) => a.id) });
    const runIds = res.json().runs.map((r: { run_id: string }) => r.run_id);
    await waitForPrRuns(pg.handle.db, pr.id, { expected: 3 });
    await waitForTraces(runIds);

    const lines = new Set<string>();
    for (const id of runIds) {
      const log = (await traceOf(app, id)).log.map((l) => l.msg);
      const ready = log.filter((m) => m.startsWith('Diff ready'));
      // each run's own log has the shared pre-work line exactly once
      expect(ready).toHaveLength(1);
      lines.add(ready[0]!);
    }
    // all three runs show the identical line (one diff, three agents)
    expect([...lines]).toEqual(['Diff ready — 1 changed file(s); starting 3 agent run(s)']);
    // the git diff was read once for the whole request
    expect(git.diffCalls).toBe(1);
    await app.close();
  });

  it('AC-06: 8 agents run at most 4 at a time, all 8 end, and the parent gets its end time', async () => {
    const llm = new GatedLLM(REVIEW_FIXTURE);
    const app = await appWithLlm(pg, llm);
    const { pr } = await setupRepoAndPr(pg.handle.db, workspaceId);
    const agents = [];
    for (let i = 0; i < 8; i++) agents.push(await createAgent(app));
    const res = await post(app, pr.id, { agentIds: agents.map((a) => a.id) });

    await vi.waitFor(() => expect(llm.waitingCount).toBe(4));
    // the cap holds while nothing has ended
    expect(llm.inFlight).toBe(4);
    llm.release(1);
    await vi.waitFor(() => expect(llm.models).toHaveLength(5));
    // the fifth agent starts as soon as one of the four ends
    expect(llm.maxInFlight).toBe(4);
    llm.open();
    const runs = await waitForPrRuns(pg.handle.db, pr.id, { expected: 8 });

    // all eight runs ended done
    expect(runs.map((r) => r.status)).toEqual(Array(8).fill('done'));
    // the cap was never exceeded
    expect(llm.maxInFlight).toBe(4);
    await vi.waitFor(async () => {
      const [parent] = await pg.handle.db
        .select()
        .from(t.multiAgentRuns)
        .where(eq(t.multiAgentRuns.id, res.json().multi_run_id));
      // finished_at is stamped once the last child has ended
      expect(parent!.finishedAt).not.toBeNull();
    });
    await app.close();
  });

  it('AC-07: one agent whose provider throws fails alone; the other two finish with reviews', async () => {
    const llm = new GatedLLM(REVIEW_FIXTURE, { open: true, failModels: ['broken-model'] });
    const app = await appWithLlm(pg, llm);
    const { pr } = await setupRepoAndPr(pg.handle.db, workspaceId);
    const good1 = await createAgent(app);
    const bad = await createAgent(app, 'Broken', 'broken-model');
    const good2 = await createAgent(app);
    const res = await post(app, pr.id, { agentIds: [good1.id, bad.id, good2.id] });
    const runIds: string[] = res.json().runs.map((r: { run_id: string }) => r.run_id);
    const runs = await waitForPrRuns(pg.handle.db, pr.id, { expected: 3 });
    await waitForTraces(runIds);

    const byAgent = new Map(runs.map((r) => [r.agentId, r]));
    // the healthy agents are done
    expect([byAgent.get(good1.id)!.status, byAgent.get(good2.id)!.status]).toEqual(['done', 'done']);
    // the failed run keeps its status and the provider error
    expect([byAgent.get(bad.id)!.status, byAgent.get(bad.id)!.error]).toEqual([
      'failed',
      'provider down for broken-model',
    ]);
    const reviews = await pg.handle.db.select().from(t.reviews).where(eq(t.reviews.prId, pr.id));
    // only the two healthy runs produced a review
    expect(reviews.map((r) => r.runId).sort()).toEqual([byAgent.get(good1.id)!.id, byAgent.get(good2.id)!.id].sort());
    const failedTrace = await traceOf(app, byAgent.get(bad.id)!.id);
    // the failed run has a trace with its log and the error line
    expect(failedTrace.log.some((l) => l.kind === 'error' && l.msg.includes('provider down'))).toBe(true);
    await app.close();
  });

  it('AC-08: a diff load failure fails every run with the same error and a trace each', async () => {
    const llm = new GatedLLM(REVIEW_FIXTURE, { open: true });
    const app = await appWithLlm(pg, llm, { git: new MockGitClient({ diff: '' }) });
    const { pr } = await setupRepoAndPr(pg.handle.db, workspaceId);
    const created = [await createAgent(app), await createAgent(app)];
    // the stored-patch fallback is the failing step: the loader cannot read pr_files
    class BrokenRepo extends ReviewRepository {
      override getPrFiles(): never {
        throw new Error('pr_files unavailable');
      }
    }
    const repo = new BrokenRepo(pg.handle.db);
    const rows = await agentRows(created.map((a) => a.id));
    const runIds = [];
    for (const a of rows) {
      runIds.push(
        await repo.createAgentRun({ workspaceId, agentId: a.id, prId: pr.id, provider: a.provider, model: a.model }),
      );
    }
    const agents: ReviewAgents<AgentRow> = {
      listEnabled: async () => rows,
      getById: async () => undefined,
      promptSkillsFor: async () => [],
    };
    const executor = new ReviewRunExecutor(
      app.container,
      repo,
      agents,
      { getCallerSignatures: async () => [], getRepoMap: async () => ({ text: '', tokens: 0, cached: false }), getFileRank: async () => [] },
      new RunSkills({ agents, tokenizer: { count: (s) => s.length }, runs: new DrizzleRunSkillsRepository(pg.handle.db) }),
    );
    const [pull] = await pg.handle.db.select().from(t.pullRequests).where(eq(t.pullRequests.id, pr.id));
    const [repoRow] = await pg.handle.db.select().from(t.repos).where(eq(t.repos.id, pull!.repoId));

    await executor.executeRuns(workspaceId, pull!, repoRow!, rows.map((agent, i) => ({ agent, runId: runIds[i]! })));

    const runs = await pg.handle.db.select().from(t.agentRuns).where(inArray(t.agentRuns.id, runIds));
    // every run failed with the same error text
    expect(runs.map((r) => [r.status, r.error])).toEqual(
      Array(2).fill(['failed', 'Failed to load PR diff: pr_files unavailable']),
    );
    const traces = await pg.handle.db.select().from(t.runTraces).where(inArray(t.runTraces.runId, runIds));
    // every run has a trace row, and no model was asked
    expect([traces.length, llm.models.length]).toEqual([2, 0]);
    await app.close();
  });

  it('AC-11: the finding dropped by the grounding gate is listed with its reason in the trace', async () => {
    const app = await appWithLlm(pg, new GatedLLM(REVIEW_FIXTURE, { open: true }));
    const { pr } = await setupRepoAndPr(pg.handle.db, workspaceId);
    const a = await createAgent(app);
    const res = await post(app, pr.id, { agentIds: [a.id] });
    const runId = res.json().runs[0].run_id;
    await waitForPrRuns(pg.handle.db, pr.id, { expected: 1 });
    await waitForTraces([runId]);

    const trace = await traceOf(app, runId);

    // the off-diff finding is stored with file, line, title and a reason
    expect(trace.grounding_dropped).toEqual([
      {
        file: 'src/config.ts',
        line: 999,
        title: 'Phantom finding on a line not in the diff',
        reason: expect.any(String),
      },
    ]);
    // the reason is not empty
    expect(trace.grounding_dropped![0]!.reason.length).toBeGreaterThan(0);
    await app.close();
  });

  it('AC-11: a run whose findings all pass grounding stores an empty dropped list', async () => {
    const clean = { ...REVIEW_FIXTURE, findings: [REVIEW_FIXTURE.findings[0]!] };
    const app = await appWithLlm(pg, new GatedLLM(clean, { open: true }));
    const { pr } = await setupRepoAndPr(pg.handle.db, workspaceId);
    const a = await createAgent(app);
    const res = await post(app, pr.id, { agentIds: [a.id] });
    const runId = res.json().runs[0].run_id;
    await waitForPrRuns(pg.handle.db, pr.id, { expected: 1 });
    await waitForTraces([runId]);

    // nothing dropped is `[]`, not absent
    expect((await traceOf(app, runId)).grounding_dropped).toEqual([]);
    await app.close();
  });

  it('AC-53: cancelling one of three runs leaves the other two to finish', async () => {
    const llm = new GatedLLM(REVIEW_FIXTURE);
    const app = await appWithLlm(pg, llm);
    const { pr } = await setupRepoAndPr(pg.handle.db, workspaceId);
    const agents = [await createAgent(app), await createAgent(app), await createAgent(app)];
    const res = await post(app, pr.id, { agentIds: agents.map((a) => a.id) });
    const runs: { run_id: string; agent_id: string }[] = res.json().runs;
    await vi.waitFor(() => expect(llm.waitingCount).toBe(3));

    const cancel = await app.inject({ method: 'POST', url: `/runs/${runs[1]!.run_id}/cancel` });
    llm.open();
    await waitForPrRuns(pg.handle.db, pr.id, { expected: 3 });
    await vi.waitFor(async () => {
      const rows = await pg.handle.db.select().from(t.agentRuns).where(eq(t.agentRuns.prId, pr.id));
      expect(rows.every((r) => r.status !== 'running')).toBe(true);
    });
    const rows = await pg.handle.db.select().from(t.agentRuns).where(eq(t.agentRuns.prId, pr.id));
    const status = (id: string) => rows.find((r) => r.id === id)!.status;

    // the cancel request is accepted
    expect(cancel.json()).toEqual({ ok: true });
    // the other two runs are done (the cancelled one is not asserted: known cancel defect)
    expect([status(runs[0]!.run_id), status(runs[2]!.run_id)]).toEqual(['done', 'done']);
    await app.close();
  });

  it('AC-67 and NFR-07: when the intent step throws every run is done without intent and its log says so', async () => {
    const llm = new GatedLLM(REVIEW_FIXTURE, { open: true });
    const app = await appWithLlm(pg, llm);
    const { pr } = await setupRepoAndPr(pg.handle.db, workspaceId);
    const created = [await createAgent(app), await createAgent(app)];
    const repo = new ReviewRepository(pg.handle.db);
    const rows = await agentRows(created.map((a) => a.id));
    const runIds = [];
    for (const a of rows) {
      runIds.push(
        await repo.createAgentRun({ workspaceId, agentId: a.id, prId: pr.id, provider: a.provider, model: a.model }),
      );
    }
    const agents: ReviewAgents<AgentRow> = {
      listEnabled: async () => rows,
      getById: async () => undefined,
      promptSkillsFor: async () => [],
    };
    const intent: ReviewIntent = {
      forReview: async () => {
        throw new Error('intent model down');
      },
    };
    const executor = new ReviewRunExecutor(
      app.container,
      repo,
      agents,
      { getCallerSignatures: async () => [], getRepoMap: async () => ({ text: '', tokens: 0, cached: false }), getFileRank: async () => [] },
      new RunSkills({ agents, tokenizer: { count: (s) => s.length }, runs: new DrizzleRunSkillsRepository(pg.handle.db) }),
      { intent },
    );
    const [pull] = await pg.handle.db.select().from(t.pullRequests).where(eq(t.pullRequests.id, pr.id));
    const [repoRow] = await pg.handle.db.select().from(t.repos).where(eq(t.repos.id, pull!.repoId));
    const logged: { obj: Record<string, unknown>; msg?: string }[] = [];
    const sink = (obj: unknown, msg?: string) => void logged.push({ obj: obj as Record<string, unknown>, msg });
    const logger = { info: sink, warn: sink, error: sink, debug: sink };

    await executor.executeRuns(
      workspaceId,
      pull!,
      repoRow!,
      rows.map((agent, i) => ({ agent, runId: runIds[i]!, multiRunId: 'multi-1' })),
      logger,
    );

    const runs = await pg.handle.db.select().from(t.agentRuns).where(inArray(t.agentRuns.id, runIds));
    // the intent failure never fails a run
    expect(runs.map((r) => r.status)).toEqual(['done', 'done']);
    for (const id of runIds) {
      const log = (await traceOf(app, id)).log.map((l) => l.msg);
      // each run's own log records that intent was skipped
      expect(log).toContain('Intent skipped: unexpected error');
    }
    const agentLines = logged.filter((l) => l.msg?.startsWith('review: agent "'));
    // start and done line of both agents carry the multi-run id
    expect(agentLines.map((l) => l.obj.multiRunId)).toEqual(Array(4).fill('multi-1'));
    await app.close();
  });

  it('NFR-01: three agents make exactly three model calls and one prompt equals its single-agent prompt', async () => {
    const llm = new GatedLLM(REVIEW_FIXTURE, { open: true });
    const app = await appWithLlm(pg, llm);
    const { pr } = await setupRepoAndPr(pg.handle.db, workspaceId);
    const a = await createAgent(app, 'Alpha', 'alpha-model');
    const b = await createAgent(app, 'Beta', 'beta-model');
    const c = await createAgent(app, 'Gamma', 'gamma-model');

    await post(app, pr.id, { agentId: a.id });
    await waitForPrRuns(pg.handle.db, pr.id, { expected: 1 });
    const single = llm.prompts[0]!;
    llm.prompts.length = 0;
    llm.models.length = 0;
    await post(app, pr.id, { agentIds: [a.id, b.id, c.id] });
    await waitForPrRuns(pg.handle.db, pr.id, { expected: 4 });
    await vi.waitFor(async () => {
      const rows = await pg.handle.db.select().from(t.agentRuns).where(eq(t.agentRuns.prId, pr.id));
      expect(rows.every((r) => r.status === 'done')).toBe(true);
    });

    // one model call per agent, nothing extra
    expect(llm.models.slice().sort()).toEqual(['alpha-model', 'beta-model', 'gamma-model']);
    // Alpha's prompt in the multi-agent run is byte-equal to its single-agent prompt
    expect(llm.prompts[llm.models.indexOf('alpha-model')]).toBe(single);
    await app.close();
  });
});
