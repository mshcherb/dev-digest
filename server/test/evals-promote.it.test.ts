/**
 * Promote data of the run comparison against a real Postgres (testcontainers), through the real routes:
 * compare two runs, take the old run's four values, save them with `PUT /agents/:id`, compare again.
 * No model request is made; the harness checks the recorded keys are fake.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import {
  EvalsFixtures,
  authHeaders,
  buildEvalsApp,
  isFakeKeyHeader,
  seedWorkspaces,
  uniq,
  type EvalsHarness,
} from './helpers/evals-harness.js';
import * as t from '../src/db/schema.js';
import { aggregate } from '../src/modules/evals/domain/metrics.js';

const d = (await dockerAvailable()) ? describe : describe.skip;

d('eval promote (integration)', () => {
  let pg: PgFixture;
  let fx: EvalsFixtures;
  let ws1: string;
  let h: EvalsHarness;

  beforeAll(async () => {
    pg = await startPg();
    const ws = await seedWorkspaces(pg);
    ws1 = ws.ws1;
    fx = new EvalsFixtures(pg, ws);
  }, 180_000);

  afterAll(async () => {
    await pg?.stop();
  });

  beforeEach(async () => {
    h = await buildEvalsApp({ pg });
  });

  afterEach(async () => {
    h.transport.releaseAll();
    await h.close();
    expect(authHeaders(h.transport).every(isFakeKeyHeader)).toBe(true);
    expect(h.llmCalls()).toBe(0);
  });

  /** A completed full run with one frozen configuration, started `minute` minutes into the hour. */
  async function configuredRun(workspaceId: string, agentId: string, minute: number, over: Parameters<EvalsFixtures['run']>[3]) {
    const startedAt = new Date(Date.parse('2026-12-17T10:00:00.000Z') + minute * 60_000);
    const runId = await fx.run(workspaceId, agentId, [crypto.randomUUID()], { startedAt, ...over });
    await fx.runs.finish(workspaceId, runId, {
      status: 'completed',
      failReason: null,
      metrics: aggregate([]),
      tokensIn: 0,
      tokensOut: 0,
      costUsd: 0,
      costComplete: true,
      durationMs: 1,
      finishedAt: new Date(startedAt.getTime() + 1),
    });
    return runId;
  }

  const oldConfig = {
    provider: 'anthropic' as const,
    model: 'model-old',
    strategy: 'map-reduce' as const,
    systemPrompt: 'the old system prompt',
  };

  it('AC-88: compare, take the old run\'s four values, PUT /agents/:id: version + 1, then already_current', async () => {
    const agent = await fx.agent(ws1);
    // A skill the agent has now and the old run did not; the old run had one the agent lost.
    const [fresh] = await pg.handle.db
      .insert(t.skills)
      .values({ workspaceId: ws1, name: uniq('fresh'), description: 'd', type: 'custom', source: 'manual', body: 'secret body text' })
      .returning();
    await pg.handle.db.insert(t.agentSkills).values({ agentId: agent.id, skillId: fresh!.id, order: 0 });
    const goneName = uniq('gone');
    const oldRun = await configuredRun(ws1, agent.id, 0, {
      ...oldConfig,
      skills: [{ id: crypto.randomUUID(), name: goneName, version: 1, order: 0, text: 'SKILL-TEXT-OF-GONE' }],
    });
    // The newer run already holds what the agent has now.
    const newRun = await configuredRun(ws1, agent.id, 5, {
      provider: 'openai',
      model: 'model-x',
      strategy: 'single-pass',
      systemPrompt: agent.systemPrompt,
    });

    const versionNow = (await h.get(`/agents/${agent.id}`)).body.version;
    const before = await h.get(`/eval-runs/compare?old=${newRun}&new=${oldRun}`);
    expect(before.status).toBe(200);
    // the earlier start is "old" whatever the order of the ids
    expect(before.body.old.id).toBe(oldRun);
    expect(before.body.promote.new).toEqual({ available: false, reason: 'already_current', agent_version: versionNow, skills_not_restored: [] });
    expect(before.body.promote.old.agent_version).toBe(versionNow);
    expect(before.body.promote.old.available).toBe(true);
    expect(before.body.promote.old.reason).toBeNull();
    expect([...before.body.promote.old.skills_not_restored].sort()).toEqual([fresh!.name, goneName].sort());
    // names only: no skill text anywhere in the answer
    expect(JSON.stringify(before.body.promote)).not.toMatch(/SKILL-TEXT-OF-GONE|secret body text/);

    // the four values of the old run, read through the real route
    const detail = await h.runDetail(oldRun);
    const values = {
      provider: detail.provider,
      model: detail.model,
      strategy: detail.strategy,
      system_prompt: detail.snapshot.system_prompt,
    };
    expect(values).toEqual({ provider: 'anthropic', model: 'model-old', strategy: 'map-reduce', system_prompt: 'the old system prompt' });
    const versionBefore = (await h.get(`/agents/${agent.id}`)).body.version;
    const put = await h.put(`/agents/${agent.id}`, values);
    expect(put.status).toBe(200);
    expect(put.body.version).toBe(versionBefore + 1);
    expect(put.body).toMatchObject({ provider: 'anthropic', model: 'model-old', strategy: 'map-reduce', system_prompt: 'the old system prompt' });

    const after = await h.get(`/eval-runs/compare?old=${oldRun}&new=${newRun}`);
    expect(after.status).toBe(200);
    expect(after.body.promote.old).toEqual({ available: false, reason: 'already_current', agent_version: versionBefore + 1, skills_not_restored: [] });
    // the other run now differs from the agent and may be promoted
    expect(after.body.promote.new.available).toBe(true);
  });

  it('AC-88: a deleted agent does not fail the comparison; Promote says agent_deleted on both sides', async () => {
    const agent = await fx.agent(ws1);
    const a = await configuredRun(ws1, agent.id, 0, oldConfig);
    const b = await configuredRun(ws1, agent.id, 1, { ...oldConfig, model: 'model-newer' });
    await fx.deleteAgent(agent.id);

    const res = await h.get(`/eval-runs/compare?old=${a}&new=${b}`);

    expect(res.status).toBe(200);
    expect(res.body.promote).toEqual({
      old: { available: false, reason: 'agent_deleted', agent_version: null, skills_not_restored: [] },
      new: { available: false, reason: 'agent_deleted', agent_version: null, skills_not_restored: [] },
    });
  });
});
