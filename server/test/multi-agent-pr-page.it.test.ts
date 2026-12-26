import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { waitForPrRuns } from './helpers/runs.js';
import { GatedLLM } from './helpers/gated-llm.js';
import { appWithLlm, createAgent, setupRepoAndPr, REVIEW_FIXTURE } from './helpers/multi-agent.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

type RunRow = { run_id: string; agent_id: string | null; agent_name: string | null; status: string | null };

d('multi-agent PR page reads (Testcontainers pg)', () => {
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

  const runsOf = async (app: Awaited<ReturnType<typeof appWithLlm>>, prId: string) =>
    (await app.inject({ method: 'GET', url: `/pulls/${prId}/runs` })).json() as RunRow[];

  it('AC-62: the PR run history lists every child run of a multi-agent run', async () => {
    const app = await appWithLlm(pg, new GatedLLM(REVIEW_FIXTURE, { open: true }));
    const { pr } = await setupRepoAndPr(pg.handle.db, workspaceId);
    const a = await createAgent(app);
    const b = await createAgent(app);
    const res = await app.inject({ method: 'POST', url: `/pulls/${pr.id}/review`, payload: { agentIds: [a.id, b.id] } });
    await waitForPrRuns(pg.handle.db, pr.id, { expected: 2 });
    const history = await runsOf(app, pr.id);

    // both child runs are listed with their agents and names
    expect(history.map((r) => [r.run_id, r.agent_id, r.agent_name]).sort()).toEqual(
      res
        .json()
        .runs.map((r: { run_id: string; agent_id: string; agent_name: string }) => [r.run_id, r.agent_id, r.agent_name])
        .sort(),
    );
    await app.close();
  });

  it('AC-65: the run history of a deleted agent shows the snapshot name', async () => {
    const app = await appWithLlm(pg, new GatedLLM(REVIEW_FIXTURE, { open: true }));
    const { pr } = await setupRepoAndPr(pg.handle.db, workspaceId);
    const agent = await createAgent(app, 'Snapshot Agent');
    await app.inject({ method: 'POST', url: `/pulls/${pr.id}/review`, payload: { agentId: agent.id } });
    await waitForPrRuns(pg.handle.db, pr.id, { expected: 1 });
    await app.inject({ method: 'DELETE', url: `/agents/${agent.id}` });
    const history = await runsOf(app, pr.id);

    // the agent is gone, the run still names it
    expect(history.map((r) => [r.agent_id, r.agent_name])).toEqual([[null, 'Snapshot Agent']]);
    await app.close();
  });

  it('AC-65: a run without a stored name shows the current agent name', async () => {
    const app = await appWithLlm(pg, new GatedLLM(REVIEW_FIXTURE, { open: true }));
    const { pr } = await setupRepoAndPr(pg.handle.db, workspaceId);
    const agent = await createAgent(app, 'Live Agent');
    await pg.handle.db.insert(t.agentRuns).values([
      // finished, with no snapshot (created before snapshots existed)
      { workspaceId, agentId: agent.id, prId: pr.id, status: 'done', source: 'local' },
      // still running, no snapshot
      { workspaceId, agentId: agent.id, prId: pr.id, status: 'running', source: 'local' },
    ]);
    const history = await runsOf(app, pr.id);
    const active = (await app.inject({ method: 'GET', url: `/pulls/${pr.id}/runs/active` })).json() as RunRow[];

    // both reads fall back to the current name
    expect([history.map((r) => r.agent_name), active.map((r) => r.agent_name)]).toEqual([
      ['Live Agent', 'Live Agent'],
      ['Live Agent'],
    ]);
    await app.close();
  });

  it('AC-71: a CI run, its review and finding show on the PR page, and the finding can be accepted', async () => {
    const app = await appWithLlm(pg, new GatedLLM(REVIEW_FIXTURE, { open: true }));
    const { pr } = await setupRepoAndPr(pg.handle.db, workspaceId);
    const agent = await createAgent(app, 'CI Agent');
    const db = pg.handle.db;
    const [run] = await db
      .insert(t.agentRuns)
      .values({
        workspaceId,
        agentId: agent.id,
        agentName: 'CI Agent',
        prId: pr.id,
        status: 'done',
        source: 'ci',
        provider: 'openai',
        model: 'm',
        verdict: 'comment',
        score: 55,
      })
      .returning();
    const [review] = await db
      .insert(t.reviews)
      .values({ workspaceId, prId: pr.id, agentId: agent.id, runId: run!.id, kind: 'review', verdict: 'comment', summary: 'ci summary', score: 55, model: 'm' })
      .returning();
    const [finding] = await db
      .insert(t.findings)
      .values({ reviewId: review!.id, file: 'src/config.ts', startLine: 11, endLine: 11, severity: 'WARNING', category: 'bug', title: 'CI finding', rationale: 'r', confidence: 0.7 })
      .returning();

    const reviews = (await app.inject({ method: 'GET', url: `/pulls/${pr.id}/reviews` })).json() as {
      run_id: string;
      findings: { id: string; title: string }[];
    }[];
    const history = await runsOf(app, pr.id);
    const accept = await app.inject({ method: 'POST', url: `/findings/${finding!.id}/accept` });

    // the CI review with its finding is listed
    expect(reviews.filter((r) => r.run_id === run!.id).map((r) => r.findings.map((f) => f.title))).toEqual([['CI finding']]);
    // the CI run is in the run history
    expect(history.map((r) => r.run_id)).toEqual([run!.id]);
    // accept works on the CI finding and is stored
    expect([accept.statusCode, accept.json().finding.accepted_at !== null]).toEqual([200, true]);
    await app.close();
  });
});
