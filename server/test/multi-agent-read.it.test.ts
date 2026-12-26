import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { eq, inArray } from 'drizzle-orm';
import { MultiAgentRun, AgentRunEstimate } from '@devdigest/shared';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { waitForPrRuns } from './helpers/runs.js';
import { GatedLLM } from './helpers/gated-llm.js';
import { appWithLlm, createAgent, setupRepoAndPr, REVIEW_FIXTURE } from './helpers/multi-agent.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

type App = Awaited<ReturnType<typeof appWithLlm>>;
type RunBody = {
  id: string;
  status: string;
  finished_at: string | null;
  ran_at: string;
  total_duration_ms: number | null;
  total_cost_usd: number | null;
  total_tokens_in: number;
  total_tokens_out: number;
  agent_count: number;
  columns: {
    run_id: string;
    agent_id: string | null;
    agent_name: string;
    status: string;
    duration_ms: number | null;
    cost_usd: number | null;
    tokens_in: number | null;
    tokens_out: number | null;
    findings: {
      id: string;
      accepted_at: string | null;
      dismissed_at: string | null;
      attribution: { agent_id: string | null; agent_name: string };
    }[];
  }[];
  conflicts: unknown[];
  groups: unknown[];
};

d('multi-agent read side (Testcontainers pg)', () => {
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

  const getRun = (app: App, id: string) => app.inject({ method: 'GET', url: `/multi-agent-runs/${id}` });

  /** Starts a multi-agent run through the API and waits until it is settled and stamped. */
  async function startAndSettle(app: App, n: number, llm?: GatedLLM) {
    const { pr } = await setupRepoAndPr(pg.handle.db, workspaceId);
    const agents = [];
    for (let i = 0; i < n; i++) agents.push(await createAgent(app));
    const res = await app.inject({ method: 'POST', url: `/pulls/${pr.id}/review`, payload: { agentIds: agents.map((a) => a.id) } });
    const multiRunId = res.json().multi_run_id as string;
    if (!llm) await settle(pr.id, n, multiRunId);
    return { pr, agents, multiRunId, runs: res.json().runs as { run_id: string; agent_id: string }[] };
  }

  async function settle(prId: string, n: number, multiRunId: string) {
    await waitForPrRuns(pg.handle.db, prId, { expected: n });
    await vi.waitFor(async () => {
      const [row] = await pg.handle.db.select().from(t.multiAgentRuns).where(eq(t.multiAgentRuns.id, multiRunId));
      expect(row?.finishedAt).not.toBeNull();
    });
  }

  /** A multi-agent run with directly inserted children; review and findings only when asked. */
  async function seedMulti(
    prId: string,
    children: {
      agentId: string | null;
      agentName: string | null;
      status: string;
      ranAt?: Date;
      findings?: number;
    }[],
    finishedAt: Date | null = null,
  ) {
    const db = pg.handle.db;
    const [multi] = await db.insert(t.multiAgentRuns).values({ workspaceId, prId, finishedAt }).returning();
    const runIds: string[] = [];
    let i = 0;
    for (const child of children) {
      const [run] = await db
        .insert(t.agentRuns)
        .values({
          workspaceId,
          agentId: child.agentId,
          agentName: child.agentName,
          prId,
          multiRunId: multi!.id,
          status: child.status,
          source: 'local',
          provider: 'openai',
          model: 'm',
          durationMs: 1000,
          tokensIn: 1,
          tokensOut: 1,
          costUsd: 0.01,
          ranAt: child.ranAt ?? new Date(Date.parse('2026-01-15T12:00:00Z') + i * 1000),
        })
        .returning();
      runIds.push(run!.id);
      i += 1;
      if (child.findings) {
        const [review] = await db
          .insert(t.reviews)
          .values({ workspaceId, prId, agentId: child.agentId, runId: run!.id, kind: 'review', verdict: 'comment', summary: 's', score: 70, model: 'm' })
          .returning();
        await db.insert(t.findings).values(
          Array.from({ length: child.findings }, (_, k) => ({
            reviewId: review!.id,
            file: `src/f${k % 20}.ts`,
            startLine: k + 1,
            endLine: k + 2,
            severity: 'WARNING',
            category: 'bug',
            title: `finding ${k}`,
            rationale: 'r',
            confidence: 0.5,
          })),
        );
      }
    }
    return { multiRunId: multi!.id, runIds };
  }

  it('AC-15: two runs return the newer one; a workspace without runs returns null', async () => {
    const app = await appWithLlm(pg, new GatedLLM(REVIEW_FIXTURE, { open: true }));
    // earlier suites' rows are not part of this check
    await pg.handle.db.delete(t.multiAgentRuns);
    const empty = await app.inject({ method: 'GET', url: '/multi-agent-runs/latest' });
    const first = await startAndSettle(app, 1);
    const second = await startAndSettle(app, 1);
    const latest = await app.inject({ method: 'GET', url: '/multi-agent-runs/latest' });

    // no runs: a JSON null
    expect([empty.statusCode, empty.json()]).toEqual([200, null]);
    // the newest run with its PR id and number (not the :id route)
    expect([latest.statusCode, latest.json()]).toEqual([
      200,
      { id: second.multiRunId, pr_id: second.pr.id, pr_number: 482 },
    ]);
    // the older run is a different one
    expect(first.multiRunId).not.toBe(second.multiRunId);
    await app.close();
  });

  it('AC-12: the response parses with the shared contract and has every field', async () => {
    const app = await appWithLlm(pg, new GatedLLM(REVIEW_FIXTURE, { open: true }));
    const { pr, multiRunId, agents } = await startAndSettle(app, 2);
    const res = await getRun(app, multiRunId);
    const body = res.json() as RunBody & { pr_id: string; pr_number: number; pr_title: string };

    // the contract accepts the body as served (the route schema would 500 otherwise)
    expect([res.statusCode, MultiAgentRun.safeParse(body).success]).toEqual([200, true]);
    // PR identity, run identity, status and counts
    expect({
      id: body.id,
      pr_id: body.pr_id,
      pr_number: body.pr_number,
      pr_title: body.pr_title,
      status: body.status,
      agent_count: body.agent_count,
    }).toEqual({ id: multiRunId, pr_id: pr.id, pr_number: 482, pr_title: 'Add rate limiting', status: 'done', agent_count: 2 });
    // one column per agent in request order, each with the one grounded finding
    expect(body.columns.map((c) => [c.agent_id, c.status, c.findings.length])).toEqual(
      agents.map((a) => [a.id, 'done', 1]),
    );
    await app.close();
  });

  it('AC-12: an unknown id, a non-uuid id and another workspace answer 404', async () => {
    const app = await appWithLlm(pg, new GatedLLM(REVIEW_FIXTURE, { open: true }));
    const [other] = await pg.handle.db.insert(t.workspaces).values({ name: 'Other' }).returning();
    const { pr } = await setupRepoAndPr(pg.handle.db, other!.id);
    const [foreign] = await pg.handle.db.insert(t.multiAgentRuns).values({ workspaceId: other!.id, prId: pr.id }).returning();

    const answers = await Promise.all(
      ['99999999-9999-4999-8999-999999999999', 'not-a-uuid', foreign!.id].map((id) => getRun(app, id)),
    );
    // all three are not_found envelopes, never 422 or 500
    expect(answers.map((r) => [r.statusCode, r.json().error.code])).toEqual(Array(3).fill([404, 'not_found']));
    await app.close();
  });

  it('AC-13 / AC-14: with the cap reached 2 of 6 columns are queued while stored running; totals after the end', async () => {
    const llm = new GatedLLM(REVIEW_FIXTURE);
    const app = await appWithLlm(pg, llm);
    const { pr, multiRunId, runs } = await startAndSettle(app, 6, llm);
    await vi.waitFor(() => expect(llm.waitingCount).toBe(4));

    const during = (await getRun(app, multiRunId)).json() as RunBody;
    const stored = await pg.handle.db.select().from(t.agentRuns).where(inArray(t.agentRuns.id, runs.map((r) => r.run_id)));

    // four run, two wait for a slot; the run as a whole is running without a wall time
    expect([
      during.columns.map((c) => c.status).sort(),
      during.status,
      during.total_duration_ms,
    ]).toEqual([['queued', 'queued', 'running', 'running', 'running', 'running'], 'running', null]);
    // a started column shows its live duration, a queued one none (C2)
    expect(during.columns.map((c) => (c.status === 'queued' ? c.duration_ms : c.duration_ms !== null))).toEqual(
      during.columns.map((c) => (c.status === 'queued' ? null : true)),
    );
    // the stored status of every run is still running
    expect(stored.map((r) => r.status)).toEqual(Array(6).fill('running'));

    llm.open();
    await settle(pr.id, 6, multiRunId);
    const after = (await getRun(app, multiRunId)).json() as RunBody;
    const [parent] = await pg.handle.db.select().from(t.multiAgentRuns).where(eq(t.multiAgentRuns.id, multiRunId));
    const children = await pg.handle.db.select().from(t.agentRuns).where(eq(t.agentRuns.multiRunId, multiRunId));

    // all six ended done
    expect([after.status, after.columns.map((c) => c.status)]).toEqual(['done', Array(6).fill('done')]);
    // wall time is finished_at minus ran_at, and not shorter than any single run
    expect(after.total_duration_ms).toBe(parent!.finishedAt!.getTime() - parent!.ranAt.getTime());
    expect(after.total_duration_ms!).toBeGreaterThanOrEqual(Math.max(...children.map((r) => r.durationMs ?? 0)));
    // cost and tokens are sums over the six runs
    expect([after.total_tokens_in, after.total_tokens_out, after.total_cost_usd]).toEqual([
      children.reduce((s, r) => s + (r.tokensIn ?? 0), 0),
      children.reduce((s, r) => s + (r.tokensOut ?? 0), 0),
      children.every((r) => r.costUsd === null) ? null : expect.closeTo(children.reduce((s, r) => s + (r.costUsd ?? 0), 0), 9),
    ]);
    await app.close();
  });

  it('AC-10: deleting an agent keeps its column and findings with agent_id null and the stored name', async () => {
    const app = await appWithLlm(pg, new GatedLLM(REVIEW_FIXTURE, { open: true }));
    const { multiRunId, agents } = await startAndSettle(app, 2);
    const del = await app.inject({ method: 'DELETE', url: `/agents/${agents[0]!.id}` });
    const body = (await getRun(app, multiRunId)).json() as RunBody;

    // the delete succeeded
    expect(del.statusCode).toBe(200);
    // the first column and its finding keep the stored name but lose the agent id
    expect([
      body.columns[0]!.agent_id,
      body.columns[0]!.agent_name,
      body.columns[0]!.findings.map((f) => [f.attribution.agent_id, f.attribution.agent_name]),
    ]).toEqual([null, agents[0]!.name, [[null, agents[0]!.name]]]);
    // the other agent is untouched
    expect(body.columns[1]!.agent_id).toBe(agents[1]!.id);
    await app.close();
  });

  it('AC-19: reading a multi-agent run does not change the stored findings', async () => {
    const app = await appWithLlm(pg, new GatedLLM(REVIEW_FIXTURE, { open: true }));
    const { multiRunId } = await startAndSettle(app, 2);
    const before = await pg.handle.db.select().from(t.findings);
    await getRun(app, multiRunId);
    const after = await pg.handle.db.select().from(t.findings);
    // the same rows with the same values
    expect(after).toEqual(before);
    await app.close();
  });

  it('AC-47: accept and dismiss through the existing routes show in the multi-agent read', async () => {
    const app = await appWithLlm(pg, new GatedLLM(REVIEW_FIXTURE, { open: true }));
    const { multiRunId } = await startAndSettle(app, 2);
    const first = (await getRun(app, multiRunId)).json() as RunBody;
    const [a, b] = first.columns.map((c) => c.findings[0]!.id);
    await app.inject({ method: 'POST', url: `/findings/${a}/accept` });
    await app.inject({ method: 'POST', url: `/findings/${b}/dismiss` });
    const next = (await getRun(app, multiRunId)).json() as RunBody;

    // the first finding is accepted only, the second dismissed only
    expect(next.columns.map((c) => [c.findings[0]!.accepted_at !== null, c.findings[0]!.dismissed_at !== null])).toEqual([
      [true, false],
      [false, true],
    ]);
    await app.close();
  });

  it('AC-65: a run without a stored name shows the current agent name, or "Deleted agent"', async () => {
    const app = await appWithLlm(pg, new GatedLLM(REVIEW_FIXTURE, { open: true }));
    const { pr } = await setupRepoAndPr(pg.handle.db, workspaceId);
    const agent = await createAgent(app, 'Current Name');
    const { multiRunId } = await seedMulti(pr.id, [
      { agentId: agent.id, agentName: null, status: 'done' },
      { agentId: null, agentName: null, status: 'done' },
    ], new Date());
    const body = (await getRun(app, multiRunId)).json() as RunBody;

    // the live agent gives its name; no agent and no snapshot gives the fixed label
    expect(body.columns.map((c) => c.agent_name)).toEqual(['Current Name', 'Deleted agent']);
    await app.close();
  });

  it('EC-20: a child run deleted from the PR history leaves the remaining runs and totals', async () => {
    const app = await appWithLlm(pg, new GatedLLM(REVIEW_FIXTURE, { open: true }));
    const { multiRunId, runs } = await startAndSettle(app, 2);
    const full = (await getRun(app, multiRunId)).json() as RunBody;
    const del = await app.inject({ method: 'DELETE', url: `/runs/${runs[0]!.run_id}` });
    const left = (await getRun(app, multiRunId)).json() as RunBody;

    // the delete succeeded and one agent is left, with its own tokens as the total
    expect(del.statusCode).toBe(200);
    expect([left.agent_count, left.columns.map((c) => c.run_id), left.total_tokens_in]).toEqual([
      1,
      [runs[1]!.run_id],
      full.columns[1]!.tokens_in,
    ]);
    await app.close();
  });

  it('AC-59: the boot reaper fails unfinished children and stamps finished_at (C3)', async () => {
    const boot = await appWithLlm(pg, new GatedLLM(REVIEW_FIXTURE, { open: true }));
    const { pr } = await setupRepoAndPr(pg.handle.db, workspaceId);
    const allLost = await seedMulti(pr.id, [
      { agentId: null, agentName: 'A', status: 'running' },
      { agentId: null, agentName: 'B', status: 'running' },
    ]);
    const someDone = await seedMulti(pr.id, [
      { agentId: null, agentName: 'A', status: 'done' },
      { agentId: null, agentName: 'B', status: 'running' },
    ]);
    // a second API process starts: its boot reaps the runs the first one left running
    const app = await appWithLlm(pg, new GatedLLM(REVIEW_FIXTURE, { open: true }));
    const lost = (await getRun(app, allLost.multiRunId)).json() as RunBody;
    const mixed = (await getRun(app, someDone.multiRunId)).json() as RunBody;

    // no child done: failed; one done: partial; neither is queued or running any more
    expect([
      [lost.status, lost.columns.map((c) => c.status)],
      [mixed.status, mixed.columns.map((c) => c.status)],
    ]).toEqual([
      ['failed', ['failed', 'failed']],
      ['partial', ['done', 'failed']],
    ]);
    // the wall time is known: finished_at was set at reap time
    expect([lost.finished_at !== null, lost.total_duration_ms !== null, mixed.finished_at !== null]).toEqual([true, true, true]);
    await boot.close();
    await app.close();
  });

  it('AC-32 / AC-64: estimates count the last 10 done local runs only, and omit agents without runs', async () => {
    const app = await appWithLlm(pg, new GatedLLM(REVIEW_FIXTURE, { open: true }));
    const counted = await createAgent(app);
    const noRuns = await createAgent(app);
    const base = Date.parse('2026-02-01T00:00:00Z');
    const run = (over: Partial<typeof t.agentRuns.$inferInsert>, minute: number) => ({
      workspaceId,
      agentId: counted.id,
      provider: 'openai',
      model: 'm',
      status: 'done',
      source: 'local' as const,
      ranAt: new Date(base + minute * 60_000),
      ...over,
    });
    const rows = [
      // the oldest done run is the 11th: not counted
      run({ durationMs: 99_999, costUsd: 99 }, 0),
      // ten counted runs: durations 1000..10000, costs 0.1..0.8, two without a cost
      ...Array.from({ length: 10 }, (_, i) =>
        run({ durationMs: (i + 1) * 1000, costUsd: i < 8 ? (i + 1) / 10 : null }, i + 1),
      ),
      // a newer failed run and three CI runs are not counted
      run({ status: 'failed', durationMs: 50_000, costUsd: 50 }, 20),
      ...[21, 22, 23].map((m) => run({ source: 'ci', durationMs: 70_000, costUsd: 70 }, m)),
    ];
    await pg.handle.db.insert(t.agentRuns).values(rows);

    const res = await app.inject({ method: 'GET', url: '/run-estimates' });
    const body = res.json() as { agent_id: string; est_duration_ms: number; est_cost_usd: number | null; runs_counted: number }[];
    const mine = body.find((e) => e.agent_id === counted.id);

    // the shape is the contract
    expect([res.statusCode, AgentRunEstimate.array().safeParse(body).success]).toEqual([200, true]);
    // 10 runs counted: mean time 5500 ms over all ten, mean cost 0.45 over the eight with a cost
    expect([mine?.runs_counted, mine?.est_duration_ms, mine?.est_cost_usd]).toEqual([10, 5500, expect.closeTo(0.45, 9)]);
    // an agent without done local runs has no entry
    expect(body.some((e) => e.agent_id === noRuns.id)).toBe(false);
    await app.close();
  });

  /** Fastest of three attempts: a parallel suite can slow one attempt, a regression slows all. */
  async function fastestOf3(fn: () => Promise<unknown>): Promise<number> {
    const times: number[] = [];
    for (let i = 0; i < 3; i++) {
      const start = performance.now();
      await fn();
      times.push(performance.now() - start);
    }
    return Math.min(...times);
  }

  it('NFR-03: 8 runs and 400 findings are read in under 500 ms', async () => {
    const app = await appWithLlm(pg, new GatedLLM(REVIEW_FIXTURE, { open: true }));
    const { pr } = await setupRepoAndPr(pg.handle.db, workspaceId);
    const { multiRunId } = await seedMulti(
      pr.id,
      Array.from({ length: 8 }, (_, i) => ({ agentId: null, agentName: `Agent ${i}`, status: 'done', findings: 50 })),
      new Date(),
    );
    let status = 0;
    const ms = await fastestOf3(async () => {
      status = (await getRun(app, multiRunId)).statusCode;
    });

    // the read succeeded and its fastest attempt is under the budget
    expect([status, ms < 500]).toEqual([200, true]);
    await app.close();
  });

  it('NFR-06: estimates over 10 000 runs are served in under 300 ms', async () => {
    const app = await appWithLlm(pg, new GatedLLM(REVIEW_FIXTURE, { open: true }));
    const agents = [];
    for (let i = 0; i < 20; i++) agents.push(await createAgent(app));
    const base = Date.parse('2026-03-01T00:00:00Z');
    const rows = Array.from({ length: 10_000 }, (_, i) => ({
      workspaceId,
      agentId: agents[i % 20]!.id,
      provider: 'openai',
      model: 'm',
      status: i % 11 === 0 ? 'failed' : 'done',
      source: (i % 7 === 0 ? 'ci' : 'local') as 'ci' | 'local',
      durationMs: 1000 + (i % 50),
      costUsd: i % 5 === 0 ? null : 0.01,
      ranAt: new Date(base + i * 1000),
    }));
    for (let i = 0; i < rows.length; i += 1000) await pg.handle.db.insert(t.agentRuns).values(rows.slice(i, i + 1000));
    let entries = 0;
    const ms = await fastestOf3(async () => {
      entries = ((await app.inject({ method: 'GET', url: '/run-estimates' })).json() as unknown[]).length;
    });

    // all twenty agents have counted runs, and the fastest attempt is under the budget
    expect([entries >= 20, ms < 300]).toEqual([true, true]);
    await app.close();
  });
});
