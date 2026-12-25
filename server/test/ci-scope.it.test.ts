/**
 * Workspace scope of every CI route against a real Postgres (Testcontainers): another workspace's agent, installation
 * and run ids answer 404 or show nothing, and the workspace's own ids work as a control (AC-77).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { dockerAvailable, startPg, type PgFixture } from './helpers/pg.js';
import { seedWorkspaces } from './helpers/evals-harness.js';
import { mergedInstallation, newAgent, startCiApp, storeAccepted } from './helpers/ci-runs-harness.js';
import type { MockGitHubClient } from '../src/adapters/mocks.js';

const d = (await dockerAvailable()) ? describe : describe.skip;

d('CI routes are scoped to the workspace (integration)', () => {
  let pg: PgFixture;
  let app: FastifyInstance;
  let github: MockGitHubClient;
  let ownAgent: string;
  let foreignAgent: string;
  let ownRun: string;
  let foreignRun: string;
  let foreignInstallationId: string;

  const call = async (method: 'GET' | 'POST', url: string, payload?: unknown) => {
    const res = await app.inject({ method, url, ...(payload === undefined ? {} : { payload: payload as object }) });
    return { status: res.statusCode, body: res.json() };
  };

  beforeAll(async () => {
    pg = await startPg();
    const { ws1, ws2 } = await seedWorkspaces(pg);
    ownAgent = await newAgent(pg, ws1, 'Own agent');
    foreignAgent = await newAgent(pg, ws2, 'Foreign agent');
    const own = await mergedInstallation(pg, ws1, ownAgent, 'acme/own', 1001);
    const foreign = await mergedInstallation(pg, ws2, foreignAgent, 'acme/foreign', 2002);
    foreignInstallationId = foreign.id;
    ownRun = await storeAccepted(pg, ws1, own, { id: 31_001 });
    foreignRun = await storeAccepted(pg, ws2, foreign, { id: 32_001 });
    ({ app, github } = await startCiApp(pg));
  }, 180_000);

  afterAll(async () => {
    await app?.close();
    await pg?.stop();
  });

  const body = { repo: 'acme/foreign', target: 'gha', triggers: ['opened'], post_as: 'github_review' };

  it('AC-77: the agent routes answer 404 for an agent of another workspace', async () => {
    const results = [
      await call('POST', `/agents/${foreignAgent}/ci-files`, body),
      await call('POST', `/agents/${foreignAgent}/export-ci`, { ...body, action: 'zip' }),
      await call('POST', `/agents/${foreignAgent}/export-ci`, { ...body, action: 'open_pr' }),
      await call('GET', `/agents/${foreignAgent}/ci-installations`),
    ];
    // every one is not_found, and GitHub was never asked
    expect(results.map((r) => [r.status, r.body.error.code])).toEqual(Array(4).fill([404, 'not_found']));
    expect(github.reads).toEqual([]);
  });

  it('AC-77: the installation list of a repository shows only the workspace\'s own installations', async () => {
    const foreign = await call('GET', '/ci/installations?repo=acme%2Fforeign');
    const own = await call('GET', '/ci/installations?repo=acme%2Fown');
    // the foreign repository has none here; the control shows the own one and never the foreign id
    expect(foreign.body).toEqual([]);
    expect(own.body.map((i: { agent_id: string }) => i.agent_id)).toEqual([ownAgent]);
    expect(JSON.stringify([foreign.body, own.body])).not.toContain(foreignInstallationId);
  });

  it('AC-77: the run list never holds a run of another workspace and its agent filter answers 404', async () => {
    const all = await call('GET', '/ci/runs');
    const byForeignRepo = await call('GET', '/ci/runs?repo=acme%2Fforeign');
    const byForeignAgent = await call('GET', `/ci/runs?agent=${foreignAgent}`);
    // only the own run is listed; the foreign repo is empty; the foreign agent is not found
    expect(all.body.rows.map((r: { id: string }) => r.id)).toEqual([ownRun]);
    expect(byForeignRepo.body.rows).toEqual([]);
    expect([byForeignAgent.status, byForeignAgent.body.error.code]).toEqual([404, 'not_found']);
  });

  it('AC-77: the run detail answers 404 for a run of another workspace and 200 for its own', async () => {
    const foreign = await call('GET', `/ci/runs/${foreignRun}`);
    const own = await call('GET', `/ci/runs/${ownRun}`);
    expect([foreign.status, foreign.body.error.code, own.status]).toEqual([404, 'not_found', 200]);
  });

  it('AC-77: a refresh polls only the workspace\'s own installations', async () => {
    const res = await call('POST', '/ci/refresh');
    const repos = github.reads.flatMap((r) => ('repo' in r ? [r.repo] : []));
    // acme/own was polled (its merged installation), acme/foreign never
    expect([res.status, res.body.repos_checked]).toEqual([200, 1]);
    expect(repos.some((r) => String(r).includes('foreign'))).toBe(false);
  });
});
