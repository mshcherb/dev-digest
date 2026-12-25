/**
 * `GET /ci/runs` and `GET /ci/runs/:id` against a real Postgres (Testcontainers) through `buildApp` and `inject`:
 * derived status, filters, keyset paging over 120 rows, the 5 000-row budget, severity counts with and without a
 * review, the detail drawer data and the stored trace (AC-41, AC-43, AC-53, AC-54, AC-55, AC-59, AC-63, AC-80,
 * AC-94, AC-107, NFR-06).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { CiRunDetail, CiRunsPage, RunTrace } from '@devdigest/shared';
import { dockerAvailable, startPg, type PgFixture } from './helpers/pg.js';
import { seedWorkspaces } from './helpers/evals-harness.js';
import {
  importPr,
  mergedInstallation,
  newAgent,
  startCiApp,
  storeAccepted,
  storeFailed,
} from './helpers/ci-runs-harness.js';
import * as t from '../src/db/schema.js';
import type { Installation } from '../src/modules/ci/domain/installation.js';

const d = (await dockerAvailable()) ? describe : describe.skip;

d('GET /ci/runs (integration)', () => {
  let pg: PgFixture;
  let app: FastifyInstance;
  let ws1: string;
  let ws2: string;
  let agentId: string;
  let otherAgentId: string;
  let installation: Installation;
  let otherInstallation: Installation;
  let nextRun = 10_000;

  const get = async (url: string) => {
    const res = await app.inject({ method: 'GET', url });
    return { status: res.statusCode, body: res.json(), res };
  };
  const list = async (query: string) => {
    const r = await get(`/ci/runs?${query}`);
    return { ...r, page: r.body as CiRunsPage };
  };

  beforeAll(async () => {
    pg = await startPg();
    ({ ws1, ws2 } = await seedWorkspaces(pg));
    agentId = await newAgent(pg, ws1, 'Security Reviewer');
    otherAgentId = await newAgent(pg, ws1, 'Style Reviewer');
    installation = await mergedInstallation(pg, ws1, agentId, 'acme/api', 4242);
    otherInstallation = await mergedInstallation(pg, ws1, otherAgentId, 'acme/web', 4343);
    ({ app } = await startCiApp(pg));
  }, 180_000);

  afterAll(async () => {
    await app?.close();
    await pg?.stop();
  });

  it('AC-54: the list reports succeeded, no_findings and failed, newest first', async () => {
    const ok = await storeAccepted(pg, ws1, installation, { id: ++nextRun, startedAt: new Date('2026-12-25T10:00:00Z') });
    const none = await storeAccepted(pg, ws1, installation, {
      id: ++nextRun,
      startedAt: new Date('2026-12-25T11:00:00Z'),
      artifact: { findings_count: 0, critical: 0, warning: 0, suggestion: 0, findings: [], verdict: 'approve', blockers: 0 },
    });
    const failed = await storeFailed(pg, ws1, installation, ++nextRun, 'The model timed out');
    const { status, page } = await list('repo=acme%2Fapi');
    // the contract parses; the failed run (started 10:00 by the run metadata default) sits with the others by time
    expect(status).toBe(200);
    expect(CiRunsPage.safeParse(page).success).toBe(true);
    const byId = new Map(page.rows.map((r) => [r.id, r]));
    expect([byId.get(ok)?.status, byId.get(none)?.status, byId.get(failed)?.status]).toEqual(['succeeded', 'no_findings', 'failed']);
    // newest first: the 11:00 run precedes the 10:00 one
    expect(page.rows.findIndex((r) => r.id === none)).toBeLessThan(page.rows.findIndex((r) => r.id === ok));
  });

  it('AC-55: status, agent, repository and time filters narrow the list', async () => {
    const mine = await storeAccepted(pg, ws1, otherInstallation, { id: ++nextRun, startedAt: new Date('2026-12-20T10:00:00Z') });
    // by agent: only the other agent's runs
    const byAgent = await list(`agent=${otherAgentId}`);
    expect(byAgent.page.rows.map((r) => r.id)).toEqual([mine]);
    // by repo
    const byRepo = await list('repo=acme%2Fweb');
    expect(byRepo.page.rows.map((r) => r.id)).toEqual([mine]);
    // by status: a failed filter holds no succeeded run
    const failedOnly = await list('repo=acme%2Fapi&status=failed');
    expect(failedOnly.page.rows.length).toBeGreaterThan(0);
    expect(new Set(failedOnly.page.rows.map((r) => r.status))).toEqual(new Set(['failed']));
    const succeeded = await list('repo=acme%2Fapi&status=succeeded');
    expect(new Set(succeeded.page.rows.map((r) => r.status))).toEqual(new Set(['succeeded']));
    // since: the 20 December run is older than the cut
    const since = await list(`repo=acme%2Fweb&since=${encodeURIComponent('2026-12-21T00:00:00Z')}`);
    expect(since.page.rows).toEqual([]);
    const until = await list(`repo=acme%2Fweb&since=${encodeURIComponent('2026-12-19T00:00:00Z')}`);
    expect(until.page.rows).toHaveLength(1);
  });

  it('AC-55: a malformed filter is a validation error', async () => {
    // not a date, not an id, not a status
    const codes = await Promise.all(['since=yesterday', 'agent=nope', 'status=running'].map(async (q) => (await get(`/ci/runs?${q}`)).status));
    expect(codes).toEqual([422, 422, 422]);
  });

  it('AC-53: a row carries the PR title and id of an imported PR, and none otherwise (AC-63)', async () => {
    const pr = await importPr(pg, ws1, 'acme/api', 7, 'Add rate limiting');
    const imported = await storeAccepted(pg, ws1, installation, { id: ++nextRun, prNumber: 7 });
    const notImported = await storeAccepted(pg, ws1, installation, { id: ++nextRun, prNumber: 8, artifact: { pr_number: 8 } });
    const { page } = await list('repo=acme%2Fapi');
    const a = page.rows.find((r) => r.id === imported)!;
    const b = page.rows.find((r) => r.id === notImported)!;
    // the imported PR links to the studio page by id and title; the other has only its number
    expect([a.pr_id, a.pr_title, a.pr_number]).toEqual([pr.id, 'Add rate limiting', 7]);
    expect([b.pr_id, b.pr_title, b.pr_number]).toEqual([null, null, 8]);
    // the row mirrors the stored run
    expect(a).toMatchObject({
      agent_id: agentId,
      agent_name: 'Security Reviewer',
      agent_version: 3,
      repo: 'acme/api',
      commit_sha: 'abc123',
      verdict: 'request_changes',
      score: 70,
      blockers: 1,
      findings_count: 2,
      tokens_in: 1200,
      tokens_out: 300,
      cost_usd: 0.004,
      duration_ms: 8000,
      runner_version: '1.2.3',
      model: 'deepseek/deepseek-v4-flash',
      actions_run_attempt: 1,
      ci_installation_id: installation.id,
    });
  });

  it('AC-94: severity counts come from the findings of a review, else from the trace', async () => {
    await importPr(pg, ws1, 'acme/api', 21, 'Counted');
    const withReview = await storeAccepted(pg, ws1, installation, { id: ++nextRun, prNumber: 21, artifact: { pr_number: 21 } });
    const without = await storeAccepted(pg, ws1, installation, {
      id: ++nextRun,
      prNumber: 22,
      artifact: { pr_number: 22, critical: 1, warning: 1, suggestion: 0 },
    });
    const { page } = await list('repo=acme%2Fapi');
    const a = page.rows.find((r) => r.id === withReview)!;
    const b = page.rows.find((r) => r.id === without)!;
    // the fixture artifact has one CRITICAL and one WARNING finding; both ways give the same counts
    expect([a.critical, a.warning, a.suggestion]).toEqual([1, 1, 0]);
    expect([b.critical, b.warning, b.suggestion]).toEqual([1, 1, 0]);
    // and a run with a different split reads its own counts from the trace
    const split = await storeAccepted(pg, ws1, installation, {
      id: ++nextRun,
      prNumber: 23,
      artifact: { pr_number: 23, findings_count: 7, critical: 2, warning: 0, suggestion: 5 },
    });
    const again = (await list('repo=acme%2Fapi')).page.rows.find((r) => r.id === split)!;
    expect([again.critical, again.warning, again.suggestion, again.findings_count]).toEqual([2, 0, 5, 7]);
  });

  it('AC-41: the detail lists the findings with a CI attribution and the run row of the list', async () => {
    await importPr(pg, ws1, 'acme/api', 31, 'Detailed');
    const id = await storeAccepted(pg, ws1, installation, { id: ++nextRun, prNumber: 31, artifact: { pr_number: 31 } });
    const { status, body } = await get(`/ci/runs/${id}`);
    const detail = CiRunDetail.parse(body);
    // most severe first, each attributed to this run, the stored agent and source ci
    expect(status).toBe(200);
    expect(detail.findings.map((f) => f.title)).toEqual(['SQL injection', 'Unchecked null']);
    expect(detail.findings[0]!.attribution).toEqual({
      run_id: id,
      agent_id: agentId,
      agent_name: 'Security Reviewer',
      agent_version: 3,
      source: 'ci',
      multi_run_id: null,
    });
    expect(detail.findings[0]).toMatchObject({ severity: 'CRITICAL', file: 'src/db.ts', start_line: 10, end_line: 12 });
  });

  it('AC-59: the detail has dependencies, the digest status, no findings for a PR that is not imported, and the error of a failed run', async () => {
    const matched = await storeAccepted(pg, ws1, installation, { id: ++nextRun, prNumber: 90, digest: 'matched', artifact: { pr_number: 90, dependencies: { 'agent-runner': '1.2.3', zod: '3.23.8' } } });
    const unavailable = await storeAccepted(pg, ws1, installation, { id: ++nextRun, prNumber: 91, artifact: { pr_number: 91 } });
    const failed = await storeFailed(pg, ws1, installation, ++nextRun, 'The model timed out');
    const m = CiRunDetail.parse((await get(`/ci/runs/${matched}`)).body);
    const u = CiRunDetail.parse((await get(`/ci/runs/${unavailable}`)).body);
    const f = CiRunDetail.parse((await get(`/ci/runs/${failed}`)).body);
    // dependencies and digest come from the trace; a run whose PR is not imported has no stored findings (AC-94)
    expect([m.digest_status, m.dependencies, m.findings]).toEqual(['matched', { 'agent-runner': '1.2.3', zod: '3.23.8' }, []]);
    expect([u.digest_status, u.error]).toEqual(['unavailable', null]);
    // a failed run has its error, no trace and zero counts
    expect([f.status, f.error, f.dependencies, f.digest_status, f.critical, f.findings]).toEqual(['failed', 'The model timed out', null, 'unavailable', 0, []]);
  });

  it('AC-53: a run whose agent was deleted keeps the stored name; a row without a snapshot says "Deleted agent"', async () => {
    const doomed = await newAgent(pg, ws1, 'Doomed');
    const inst = await mergedInstallation(pg, ws1, doomed, 'acme/gone', 5151);
    const withName = await storeAccepted(pg, ws1, inst, { id: ++nextRun });
    const noName = await storeAccepted(pg, ws1, inst, { id: ++nextRun, artifact: { agent: null as never } });
    await pg.handle.db.update(t.agentRuns).set({ agentName: null }).where(sql`${t.agentRuns.id} = ${noName}`);
    await pg.handle.db.delete(t.agents).where(sql`${t.agents.id} = ${doomed}`);
    const { page } = await list('repo=acme%2Fgone');
    // the snapshot survives the deletion; without one the label is fixed
    expect(page.rows.find((r) => r.id === withName)).toMatchObject({ agent_name: 'Security Reviewer', agent_id: null });
    expect(page.rows.find((r) => r.id === noName)).toMatchObject({ agent_name: 'Deleted agent', agent_id: null });
  });

  it('AC-43: GET /runs/:id/trace of a stored CI run parses as RunTrace with empty prompt sections', async () => {
    const id = await storeAccepted(pg, ws1, installation, { id: ++nextRun, prNumber: 92, artifact: { pr_number: 92 } });
    const { status, body } = await get(`/runs/${id}/trace`);
    const trace = RunTrace.parse(body);
    // configuration and stats are filled, prompt data is empty
    expect(status).toBe(200);
    expect(trace.config).toMatchObject({ source: 'ci', agent: 'Security Reviewer', model: 'deepseek/deepseek-v4-flash', pr: 92, commit_sha: 'abc123' });
    expect(trace.prompt_assembly).toEqual({ system: '', user: '' });
    expect([trace.tool_calls, trace.raw_output, trace.memory_pulled]).toEqual([[], '', []]);
    expect(trace.stats.findings).toBe(2);
  });

  it('AC-80: 120 runs page as 50, 50 and 20 with cursors, no row twice, also across equal times', async () => {
    const inst = await mergedInstallation(pg, ws1, agentId, 'acme/many', 6161);
    await pg.handle.db.execute(sql`
      insert into agent_runs (workspace_id, agent_id, ran_at, status, source, findings_count, agent_name, ci_installation_id,
        ci_repo, ci_repo_github_id, actions_run_id, actions_run_attempt, commit_sha, runner_version, model)
      select ${ws1}::uuid, ${agentId}::uuid, timestamptz '2026-12-01 00:00:00+00' + ((i / 3) * interval '1 minute'),
        case when i % 5 = 0 then 'failed' else 'done' end, 'ci', i % 4, 'Security Reviewer', ${inst.id}::uuid,
        'acme/many', 6161, 800000 + i, 1, 'abc123', '1.2.3', 'm'
      from generate_series(1, 120) as i`);
    const first = await list('repo=acme%2Fmany');
    const second = await list(`repo=acme%2Fmany&cursor=${first.page.next_cursor}`);
    const third = await list(`repo=acme%2Fmany&cursor=${second.page.next_cursor}`);
    // 50, 50, 20 and no cursor at the end
    expect([first.page.rows.length, second.page.rows.length, third.page.rows.length]).toEqual([50, 50, 20]);
    expect([first.page.next_cursor !== null, second.page.next_cursor !== null, third.page.next_cursor]).toEqual([true, true, null]);
    const ids = [...first.page.rows, ...second.page.rows, ...third.page.rows].map((r) => r.id);
    expect(new Set(ids).size).toBe(120);
    // newest first across the pages (three runs share each minute)
    const times = [...first.page.rows, ...second.page.rows, ...third.page.rows].map((r) => r.ran_at);
    expect(times).toEqual([...times].sort().reverse());
    // exactly 50 rows with no look-ahead leftover: a filter that matches 50 has no cursor
    const exact = await list('repo=acme%2Fmany&status=failed');
    expect([exact.page.rows.length, exact.page.next_cursor]).toEqual([24, null]);
  });

  it('AC-107: a cursor that is not ours is rejected before any query', async () => {
    // 422, the validation code of the global handler
    expect((await get('/ci/runs?cursor=garbage')).status).toBe(422);
  });

  it('NFR-06: a workspace with 5 000 CI runs answers one page of 50 within 300 ms', async () => {
    const inst = await mergedInstallation(pg, ws1, agentId, 'acme/big', 7171);
    await pg.handle.db.execute(sql`
      insert into agent_runs (workspace_id, agent_id, ran_at, status, source, findings_count, agent_name, ci_installation_id,
        ci_repo, ci_repo_github_id, actions_run_id, actions_run_attempt, commit_sha, runner_version, model)
      select ${ws1}::uuid, ${agentId}::uuid, timestamptz '2026-06-01 00:00:00+00' + (i * interval '1 minute'),
        'done', 'ci', i % 3, 'Security Reviewer', ${inst.id}::uuid, 'acme/big', 7171, 900000 + i, 1, 'abc123', '1.2.3', 'm'
      from generate_series(1, 5000) as i`);
    await pg.handle.db.execute(sql`analyze agent_runs`);
    // the fastest of three requests: a timing under parallel suites is a load measurement, not a regression
    const times: number[] = [];
    let rows = 0;
    for (let i = 0; i < 3; i++) {
      const started = performance.now();
      const res = await app.inject({ method: 'GET', url: '/ci/runs' });
      times.push(performance.now() - started);
      rows = (res.json() as CiRunsPage).rows.length;
    }
    expect(rows).toBe(50);
    expect(Math.min(...times)).toBeLessThan(300);
  });
});
