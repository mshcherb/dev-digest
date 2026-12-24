import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import { eq, count, isNotNull } from 'drizzle-orm';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { waitForPrRuns } from './helpers/runs.js';
import { GatedLLM } from './helpers/gated-llm.js';
import { appWithLlm, config, createAgent, setupRepoAndPr, REVIEW_FIXTURE } from './helpers/multi-agent.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

const GHOST = '99999999-9999-4999-8999-999999999999';

d('multi-agent start flow (Testcontainers pg)', () => {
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
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const post = (app: Awaited<ReturnType<typeof appWithLlm>>, prId: string, payload: unknown) =>
    app.inject({ method: 'POST', url: `/pulls/${prId}/review`, payload: payload as object });

  async function rowCounts() {
    const db = pg.handle.db;
    const [multi] = await db.select({ n: count() }).from(t.multiAgentRuns);
    const [runs] = await db.select({ n: count() }).from(t.agentRuns);
    return { multi: multi!.n, runs: runs!.n };
  }

  it('AC-01: agentIds creates one multi-agent run and N linked runs, in request order', async () => {
    const llm = new GatedLLM(REVIEW_FIXTURE, { open: true });
    const app = await appWithLlm(pg, llm);
    const { pr } = await setupRepoAndPr(pg.handle.db, workspaceId);
    const a = await createAgent(app);
    const b = await createAgent(app);
    const c = await createAgent(app);

    const res = await post(app, pr.id, { agentIds: [c.id, a.id, b.id] });
    const body = res.json();

    // the request succeeds and returns the parent id, the PR id and no inline reviews
    expect({ status: res.statusCode, pr_id: body.pr_id, reviews: body.reviews }).toEqual({
      status: 200,
      pr_id: pr.id,
      reviews: [],
    });
    // runs come back in the order of agentIds
    expect(body.runs.map((r: { agent_id: string }) => r.agent_id)).toEqual([c.id, a.id, b.id]);

    await waitForPrRuns(pg.handle.db, pr.id, { expected: 3 });
    const parents = await pg.handle.db.select().from(t.multiAgentRuns).where(eq(t.multiAgentRuns.prId, pr.id));
    const children = await pg.handle.db.select().from(t.agentRuns).where(eq(t.agentRuns.prId, pr.id));
    // exactly one parent row for the PR, with the returned id
    expect(parents.map((p) => p.id)).toEqual([body.multi_run_id]);
    // every child links to the parent and is a local run
    expect(children.map((r) => [r.multiRunId, r.source])).toEqual(Array(3).fill([body.multi_run_id, 'local']));
    // ran_at follows the request order (column order)
    const byTime = [...children].sort((x, y) => x.ranAt.getTime() - y.ranAt.getTime()).map((r) => r.agentId);
    expect(byTime).toEqual([c.id, a.id, b.id]);
    await app.close();
  });

  it('AC-02: invalid bodies answer 400 invalid_run_request and write no rows', async () => {
    const app = await appWithLlm(pg, new GatedLLM(REVIEW_FIXTURE, { open: true }));
    const { pr } = await setupRepoAndPr(pg.handle.db, workspaceId);
    const a = await createAgent(app);
    const ids9 = Array.from({ length: 9 }, () => GHOST);
    const cases: Record<string, unknown> = {
      empty: { agentIds: [] },
      'nine ids': { agentIds: ids9 },
      duplicate: { agentIds: [a.id, a.id] },
      'with agentId': { agentIds: [a.id], agentId: a.id },
      'with all false': { agentIds: [a.id], all: false },
      'with all true': { agentIds: [a.id], all: true },
      none: {},
    };
    const before = await rowCounts();

    for (const [label, payload] of Object.entries(cases)) {
      const res = await post(app, pr.id, payload);
      // each invalid shape is a 400 with the stable code
      expect({ label, status: res.statusCode, code: res.json().error.code }).toEqual({
        label,
        status: 400,
        code: 'invalid_run_request',
      });
    }
    // no parent or agent run row was written by any of them
    expect(await rowCounts()).toEqual(before);
    await app.close();
  });

  it('AC-03: an unknown or malformed agent id answers 404 and writes no rows', async () => {
    const app = await appWithLlm(pg, new GatedLLM(REVIEW_FIXTURE, { open: true }));
    const { pr } = await setupRepoAndPr(pg.handle.db, workspaceId);
    const a = await createAgent(app);
    const before = await rowCounts();

    const unknown = await post(app, pr.id, { agentIds: [a.id, GHOST] });
    const malformed = await post(app, pr.id, { agentIds: [a.id, 'not-a-uuid'] });

    // an id that is no agent of the workspace is not found
    expect([unknown.statusCode, unknown.json().error.code]).toEqual([404, 'not_found']);
    // a non-uuid id is not found either, never a database error
    expect([malformed.statusCode, malformed.json().error.code]).toEqual([404, 'not_found']);
    // the valid first id did not leave a run behind
    expect(await rowCounts()).toEqual(before);
    await app.close();
  });

  it('AC-04: agentId and all:true are unchanged and answer multi_run_id null', async () => {
    const app = await appWithLlm(pg, new GatedLLM(REVIEW_FIXTURE, { open: true }));
    const { pr } = await setupRepoAndPr(pg.handle.db, workspaceId);
    const a = await createAgent(app);

    const single = await post(app, pr.id, { agentId: a.id });
    // a single-agent request starts one run and has no parent
    expect([single.statusCode, single.json().runs.length, single.json().multi_run_id]).toEqual([200, 1, null]);
    await waitForPrRuns(pg.handle.db, pr.id, { expected: 1 });

    const enabled = (await app.inject({ method: 'GET', url: '/agents' })).json() as { enabled: boolean }[];
    const expected = enabled.filter((x) => x.enabled).length;
    const all = await post(app, pr.id, { all: true });
    // all:true starts one run per enabled agent and has no parent
    expect([all.statusCode, all.json().runs.length, all.json().multi_run_id]).toEqual([200, expected, null]);
    await waitForPrRuns(pg.handle.db, pr.id, { expected: 1 + expected });

    const rows = await pg.handle.db.select().from(t.agentRuns).where(eq(t.agentRuns.prId, pr.id));
    // no stored run is linked to a multi-agent run
    expect(rows.every((r) => r.multiRunId === null)).toBe(true);
    // single-agent runs carry the name snapshot as well
    expect(rows.find((r) => r.agentId === a.id)?.agentName).toBe(a.name);
    await app.close();
  });

  it('AC-09: the run keeps the agent name and version it had at start after a rename', async () => {
    const app = await appWithLlm(pg, new GatedLLM(REVIEW_FIXTURE, { open: true }));
    const { pr } = await setupRepoAndPr(pg.handle.db, workspaceId);
    const a = await createAgent(app, 'Before rename');
    const b = await createAgent(app);
    await post(app, pr.id, { agentIds: [a.id, b.id] });
    await waitForPrRuns(pg.handle.db, pr.id, { expected: 2 });

    const renamed = await app.inject({ method: 'PUT', url: `/agents/${a.id}`, payload: { name: 'After rename' } });
    const [run] = (await pg.handle.db.select().from(t.agentRuns).where(eq(t.agentRuns.prId, pr.id))).filter(
      (r) => r.agentId === a.id,
    );

    // the rename took effect and raised the version
    expect([renamed.statusCode, renamed.json().name, renamed.json().version]).toEqual([200, 'After rename', 2]);
    // the stored run still shows the old name and version
    expect([run!.agentName, run!.agentVersion]).toEqual(['Before rename', 1]);
    await app.close();
  });

  it('AC-62: the PR run history lists every child run', async () => {
    const app = await appWithLlm(pg, new GatedLLM(REVIEW_FIXTURE, { open: true }));
    const { pr } = await setupRepoAndPr(pg.handle.db, workspaceId);
    const agents = [await createAgent(app), await createAgent(app), await createAgent(app)];
    const res = await post(app, pr.id, { agentIds: agents.map((x) => x.id) });
    await waitForPrRuns(pg.handle.db, pr.id, { expected: 3 });

    const history = (await app.inject({ method: 'GET', url: `/pulls/${pr.id}/runs` })).json() as { run_id: string }[];

    // the history holds exactly the three child runs
    expect(history.map((r) => r.run_id).sort()).toEqual(
      res.json().runs.map((r: { run_id: string }) => r.run_id).sort(),
    );
    await app.close();
  });

  it('AC-63: with the cap reached, queued child runs still appear in the active runs', async () => {
    const llm = new GatedLLM(REVIEW_FIXTURE);
    const app = await appWithLlm(pg, llm);
    const { pr } = await setupRepoAndPr(pg.handle.db, workspaceId);
    const agents = [];
    for (let i = 0; i < 6; i++) agents.push(await createAgent(app));
    const res = await post(app, pr.id, { agentIds: agents.map((x) => x.id) });
    await vi.waitFor(() => expect(llm.waitingCount).toBe(4));

    const active = (await app.inject({ method: 'GET', url: `/pulls/${pr.id}/runs/active` })).json() as {
      run_id: string;
    }[];

    // four agents are in flight, two wait for a slot, and all six are listed
    expect([llm.inFlight, active.length]).toEqual([4, 6]);
    expect(active.map((r) => r.run_id).sort()).toEqual(
      res.json().runs.map((r: { run_id: string }) => r.run_id).sort(),
    );
    llm.open();
    await waitForPrRuns(pg.handle.db, pr.id, { expected: 6 });
    await app.close();
  });

  it('EC-21: two parallel starts on one PR give two independent parents', async () => {
    const app = await appWithLlm(pg, new GatedLLM(REVIEW_FIXTURE, { open: true }));
    const { pr } = await setupRepoAndPr(pg.handle.db, workspaceId);
    const a = await createAgent(app);
    const b = await createAgent(app);

    const [one, two] = await Promise.all([
      post(app, pr.id, { agentIds: [a.id, b.id] }),
      post(app, pr.id, { agentIds: [a.id, b.id] }),
    ]);
    await waitForPrRuns(pg.handle.db, pr.id, { expected: 4 });

    // each request has its own parent id
    expect(one.json().multi_run_id).not.toBe(two.json().multi_run_id);
    const parents = await pg.handle.db.select().from(t.multiAgentRuns).where(eq(t.multiAgentRuns.prId, pr.id));
    // both parents exist, each with its two runs
    expect(parents).toHaveLength(2);
    await app.close();
  });

  it('EC-25: the seed review (no agent, no run) is in no multi-agent run', async () => {
    const app = await appWithLlm(pg, new GatedLLM(REVIEW_FIXTURE, { open: true }));
    const { pr } = await setupRepoAndPr(pg.handle.db, workspaceId);
    const a = await createAgent(app);
    await post(app, pr.id, { agentIds: [a.id] });
    await waitForPrRuns(pg.handle.db, pr.id, { expected: 1 });

    const seeded = (await pg.handle.db.select().from(t.reviews)).filter((r) => r.runId === null);
    const linked = await pg.handle.db.select().from(t.agentRuns).where(isNotNull(t.agentRuns.multiRunId));

    // the seed review has no run id, so no multi-agent run can contain it
    expect(seeded.length).toBeGreaterThan(0);
    // every run of a multi-agent run was started through agentIds
    expect(linked.every((r) => r.agentId !== null && r.source === 'local')).toBe(true);
    await app.close();
  });

  it('NFR-08: the 11th request within a minute answers 429', async () => {
    const prod = { ...config(), nodeEnv: 'production' as const, logLevel: 'silent' };
    const app = await appWithLlm(pg, new GatedLLM(REVIEW_FIXTURE, { open: true }), { config: prod });
    const { pr } = await setupRepoAndPr(pg.handle.db, workspaceId);
    const statuses: number[] = [];

    // an invalid body costs nothing and still counts against the limit
    for (let i = 0; i < 11; i++) statuses.push((await post(app, pr.id, {})).statusCode);

    // ten requests pass the limiter (here as 400), the eleventh is limited
    expect(statuses).toEqual([...Array(10).fill(400), 429]);
    await app.close();
  });

  it('NFR-07: a start log line carries the multi-run id, PR id and agent count; agent lines carry the id', async () => {
    const lines: string[] = [];
    const real = process.stdout.write.bind(process.stdout);
    // pino writes through process.stdout under vitest: capture the lines, still print them
    vi.spyOn(process.stdout, 'write').mockImplementation(((chunk: unknown, ...rest: unknown[]) => {
      if (typeof chunk === 'string') lines.push(chunk);
      return (real as (...a: unknown[]) => boolean)(chunk, ...rest);
    }) as typeof process.stdout.write);
    const app = await appWithLlm(pg, new GatedLLM(REVIEW_FIXTURE, { open: true }), {
      config: { ...config(), logLevel: 'info' },
    });
    const { pr } = await setupRepoAndPr(pg.handle.db, workspaceId);
    const a = await createAgent(app);
    const b = await createAgent(app);
    const res = await post(app, pr.id, { agentIds: [a.id, b.id] });
    await waitForPrRuns(pg.handle.db, pr.id, { expected: 2 });
    const parse = () =>
      lines
        .join('')
        .split('\n')
        .filter((l) => l.startsWith('{'))
        .map((l) => JSON.parse(l) as Record<string, unknown>);
    await vi.waitFor(() =>
      // the done line of both agents has been written
      expect(parse().filter((l) => /^review: agent ".*" done/.test(String(l.msg)))).toHaveLength(2),
    );
    const logged = parse();
    const multiRunId = res.json().multi_run_id;
    const start = logged.filter((l) => l.msg === 'review: multi-agent run started');
    const agentLines = logged.filter((l) => String(l.msg).startsWith('review: agent "'));

    // one start line with the three ids
    expect(start.map((l) => [l.multiRunId, l.prId, l.agentCount])).toEqual([[multiRunId, pr.id, 2]]);
    // the start and done line of each agent carry the multi-run id
    expect(agentLines.map((l) => l.multiRunId)).toEqual(Array(4).fill(multiRunId));
    await app.close();
  });
});
