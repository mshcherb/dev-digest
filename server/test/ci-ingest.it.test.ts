/**
 * `POST /ci/refresh` against a real Postgres (Testcontainers) through `buildApp` and `inject`: the pull ingest of GitHub
 * Actions results with `MockGitHubClient` (real zips, no network), a recording logger and a model double that must
 * stay unused (AC-35 … AC-51, AC-75, AC-77, AC-84, AC-86 … AC-88, AC-94, AC-101 … AC-103, NFR-01, NFR-03, NFR-04,
 * NFR-07, NFR-08).
 * The Authorization header on the artifact redirect is proven in `github-ci-adapter.test.ts` (the adapter owns it).
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { WorkflowRun } from '@devdigest/shared';
import { RunTrace } from '@devdigest/shared';
import { dockerAvailable, startPg, type PgFixture } from './helpers/pg.js';
import { ThrowingLlm, seedWorkspaces } from './helpers/evals-harness.js';
import { RecordingLogger } from './helpers/evals-fakes.js';
import {
  WORKFLOW_FILE,
  artifactFixture,
  artifactRef,
  declareSize,
  digestOf,
  resultZip,
  runFixture,
  zipOf,
  RESULT_FILE,
} from './helpers/ci-fixtures.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { MockEmbedder, MockGitClient, MockGitHubClient, MockSecretsProvider, type MockGitHubOptions } from '../src/adapters/mocks.js';
import { GitHubArtifactError } from '../src/adapters/github/artifact-error.js';
import * as t from '../src/db/schema.js';
import { DrizzleInstallationRepository } from '../src/modules/ci/infrastructure/drizzle-installation.repository.js';

interface AddSpec {
  run?: Partial<WorkflowRun>;
  artifact?: Parameters<typeof artifactFixture>[0] | null;
  zip?: Uint8Array;
  ref?: Partial<ReturnType<typeof artifactRef>>;
  digest?: boolean;
}

const d = (await dockerAvailable()) ? describe : describe.skip;

const TOKEN = 'ghp_SECRETTOKENSECRETTOKENSECRETTOKEN12';
const MERGED_AT = new Date('2026-12-24T10:00:00Z');
const START = Date.UTC(2026, 11, 25, 10, 0, 0);

d('POST /ci/refresh (integration)', () => {
  let pg: PgFixture;
  let ws1: string;
  let ws2: string;
  let agentId: string;
  let otherAgentId: string;
  let foreignAgentId: string;
  let installs: DrizzleInstallationRepository;
  let app: FastifyInstance | undefined;
  let hubClient: MockGitHubClient;
  let logger: RecordingLogger;
  let llm: { openai: ThrowingLlm; anthropic: ThrowingLlm; openrouter: ThrowingLlm };
  let hubOpts: MockGitHubOptions;
  let counter = 0;

  async function newAgent(workspaceId: string, name: string) {
    const [a] = await pg.handle.db
      .insert(t.agents)
      .values({ workspaceId, name, provider: 'openrouter', model: 'deepseek/deepseek-v4-flash', systemPrompt: 'p' })
      .returning();
    return a!.id;
  }

  async function start() {
    hubClient = new MockGitHubClient(hubOpts);
    logger = new RecordingLogger();
    llm = { openai: new ThrowingLlm('openai'), anthropic: new ThrowingLlm('anthropic'), openrouter: new ThrowingLlm('openrouter') };
    app = await buildApp({
      config: loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv),
      db: pg.handle.db,
      overrides: {
        embedder: new MockEmbedder(),
        git: new MockGitClient({ cloneRoot: '/nonexistent-ci-clones' }),
        github: hubClient,
        secrets: new MockSecretsProvider({ GITHUB_TOKEN: TOKEN }),
        llm,
        ci: { logger },
      },
    });
    await app.ready();
  }

  const refresh = async () => {
    const res = await app!.inject({ method: 'POST', url: '/ci/refresh' });
    return { status: res.statusCode, body: res.json(), res };
  };
  const llmCalls = () => llm.openai.calls.length + llm.anthropic.calls.length + llm.openrouter.calls.length;

  /** One repository `acme/rN` with its merged installation and an id space of its own. */
  async function scene(over: { status?: 'pr_open' | 'merged' | 'failed'; slug?: string; mergedAt?: Date | null; agent?: string; prNumber?: number } = {}) {
    const n = ++counter;
    const repo = `acme/r${n}`;
    const gid = 9000 + n;
    const [owner, name] = repo.split('/') as [string, string];
    const created = await installs.create(ws1, {
      agentId: over.agent ?? agentId,
      repo,
      repoGithubId: gid,
      agentSlug: over.slug ?? 'reviewer',
      status: over.status === 'failed' ? 'failed' : 'pr_open',
      prUrl: `https://github.com/${repo}/pull/1`,
      prNumber: over.prNumber ?? 1,
      branch: 'devdigest/ci',
      postAs: 'github_review',
      triggers: ['opened'],
      failOn: 'critical',
      agentVersion: 3,
      error: null,
    });
    const status = over.status ?? 'merged';
    if (status === 'merged') await installs.markMerged(ws1, created.id, over.mergedAt === undefined ? MERGED_AT : (over.mergedAt ?? MERGED_AT));
    hubOpts.workflowRunsByRepo![repo] = { [WORKFLOW_FILE]: [] };
    let nextRun = n * 100_000;

    /** A run, its artifact listing and its zip, registered with the mock. */
    const add = (
      o: AddSpec = {},
    ) => {
      const id = o.run?.id ?? ++nextRun;
      const run = runFixture({
        id,
        repositoryId: gid,
        headRepositoryId: gid,
        startedAt: new Date(START + (id % 100_000) * 1000).toISOString(),
        htmlUrl: `https://github.com/${repo}/actions/runs/${id}`,
        ...o.run,
      });
      hubOpts.workflowRunsByRepo![repo]![WORKFLOW_FILE]!.push(run);
      if (o.artifact !== null) {
        const zip = o.zip ?? resultZip(artifactFixture({ repo, repo_id: gid, run_id: id, ...o.artifact }));
        const artId = id + 5_000_000;
        hubOpts.artifacts![id] = [artifactRef(artId, { digest: o.digest ? digestOf(zip) : null, ...o.ref })];
        hubOpts.zips![artId] = zip;
      }
      return { id, artId: id + 5_000_000, run };
    };
    const importPr = async (number: number) => {
      const [existing] = await pg.handle.db.select().from(t.repos).where(and(eq(t.repos.workspaceId, ws1), eq(t.repos.fullName, repo)));
      const r = existing ?? (await pg.handle.db.insert(t.repos).values({ workspaceId: ws1, owner, name, fullName: repo }).returning())[0]!;
      const [pr] = await pg.handle.db
        .insert(t.pullRequests)
        .values({ workspaceId: ws1, repoId: r.id, number, title: 'Imported PR', author: 'ann', branch: 'f', base: 'main', headSha: 'abc123' })
        .returning();
      return pr!;
    };
    const rows = () => pg.handle.db.select().from(t.agentRuns).where(and(eq(t.agentRuns.ciRepoGithubId, gid), eq(t.agentRuns.workspaceId, ws1)));
    const row = async (runId: number, attempt = 1) => (await rows()).find((r) => r.actionsRunId === runId && r.actionsRunAttempt === attempt);
    const seen = () => pg.handle.db.select().from(t.ciSeenRuns).where(and(eq(t.ciSeenRuns.repoGithubId, gid), eq(t.ciSeenRuns.workspaceId, ws1)));
    const callsFor = (method: string) => hubClient.reads.filter((r) => r.method === method && 'repo' in r && r.repo === repo);
    return { repo, gid, installation: created, add, importPr, rows, row, seen, callsFor };
  }

  beforeAll(async () => {
    pg = await startPg();
    ({ ws1, ws2 } = await seedWorkspaces(pg));
    agentId = await newAgent(ws1, 'Security Reviewer');
    otherAgentId = await newAgent(ws1, 'Other Agent');
    foreignAgentId = await newAgent(ws2, 'Foreign Agent');
    installs = new DrizzleInstallationRepository(pg.handle.db);
  }, 180_000);

  afterAll(async () => {
    await pg?.stop();
  });

  afterEach(async () => {
    await app?.close();
    app = undefined;
  });

  const fresh = async () => {
    hubOpts = { workflowRunsByRepo: {}, artifacts: {}, zips: {}, prStates: {}, failures: {} };
    // PR states default to open; repositories from earlier tests still have their installations
    await pg.handle.db.update(t.ciInstallations).set({ status: 'closed' });
  };

  // ------------------------------------------------------------------ AC-35 / NFR-03

  it('AC-35: 25 new runs download 20 first and the other 5 on the next refresh; a known run makes no artifact call', async () => {
    await fresh();
    const s = await scene();
    for (let i = 0; i < 25; i++) s.add();
    await start();
    const first = await refresh();
    const downloads1 = hubClient.reads.filter((r) => r.method === 'downloadArtifactZip');
    // 20 stored, each download capped at 1 MB, the newest 20
    expect([first.status, first.body.stored, downloads1.length]).toEqual([200, 20, 20]);
    expect(downloads1.every((r) => r.method === 'downloadArtifactZip' && r.maxBytes === 1024 * 1024)).toBe(true);
    hubClient.reads.length = 0;
    const second = await refresh();
    // the other 5, listed and downloaded once; nothing for the 20 known
    expect(second.body.stored).toBe(5);
    expect(hubClient.reads.filter((r) => r.method === 'listRunArtifacts')).toHaveLength(5);
    expect(await s.rows()).toHaveLength(25);
    expect(llmCalls()).toBe(0);
  });

  it('AC-35: a failed installation\'s repository makes no GitHub call', async () => {
    await fresh();
    const s = await scene({ status: 'failed' });
    s.add();
    await start();
    const res = await refresh();
    // not polled
    expect(res.body).toMatchObject({ repos_checked: 0, stored: 0 });
    expect(s.callsFor('listCompletedWorkflowRuns')).toEqual([]);
  });

  it('NFR-03: 3 repositories with 30 skipped runs each: first refresh lists runs only, second refresh makes only run listings and PR reads', async () => {
    await fresh();
    const scenes = [await scene({ status: 'pr_open' }), await scene({ status: 'pr_open' }), await scene({ status: 'pr_open' })];
    for (const s of scenes) for (let i = 0; i < 30; i++) s.add({ run: { conclusion: 'skipped' }, artifact: null });
    await start();
    const first = await refresh();
    // 90 seen records, no artifact call for a skipped run
    expect(first.body).toMatchObject({ repos_checked: 3, stored: 0, skipped: 90 });
    expect(hubClient.reads.filter((r) => r.method === 'listRunArtifacts' || r.method === 'downloadArtifactZip')).toEqual([]);
    hubClient.reads.length = 0;
    await refresh();
    // only listings (perPage 30) and PR reads
    const kinds = hubClient.reads.map((r) => r.method).sort();
    expect(kinds).toEqual(['getPullRequestState', 'getPullRequestState', 'getPullRequestState', 'listCompletedWorkflowRuns', 'listCompletedWorkflowRuns', 'listCompletedWorkflowRuns']);
    expect(hubClient.reads.filter((r) => r.method === 'listCompletedWorkflowRuns').every((r) => r.method === 'listCompletedWorkflowRuns' && r.perPage === 30)).toBe(true);
  });

  it('NFR-03: 3 repositories with 30 unseen runs each: at most 30 artifact listings and 20 downloads in one refresh', async () => {
    await fresh();
    const scenes = [await scene(), await scene(), await scene()];
    for (const s of scenes) for (let i = 0; i < 30; i++) s.add();
    await start();
    const res = await refresh();
    // the budgets are shared by the repositories
    expect(res.body.stored).toBe(20);
    expect(hubClient.reads.filter((r) => r.method === 'listRunArtifacts').length).toBeLessThanOrEqual(30);
    expect(hubClient.reads.filter((r) => r.method === 'downloadArtifactZip')).toHaveLength(20);
    expect(hubClient.reads.filter((r) => r.method === 'listCompletedWorkflowRuns')).toHaveLength(3);
  });

  // ------------------------------------------------------------------ AC-36 / AC-37 / AC-103

  it('AC-36: the all-good result is accepted, also after the agent was renamed (the stored slug decides)', async () => {
    await fresh();
    const s = await scene();
    const good = s.add({ artifact: { agent: 'Some Older Name' } });
    await pg.handle.db.update(t.agents).set({ name: 'Renamed Agent' }).where(eq(t.agents.id, agentId));
    await start();
    const res = await refresh();
    // stored as a done CI run with the artifact's own agent name snapshot
    expect(res.body).toMatchObject({ stored: 1, rejected: 0 });
    expect(await s.row(good.id)).toMatchObject({ status: 'done', source: 'ci', agentName: 'Some Older Name' });
    await pg.handle.db.update(t.agents).set({ name: 'Security Reviewer' }).where(eq(t.agents.id, agentId));
  });

  const rejectCases: [string, AddSpec, string][] = [
    ['repository id of the run', { run: { repositoryId: 1 } }, 'repository id does not match the installation'],
    ['head repository of the run', { run: { headRepositoryId: 1 } }, 'head repository differs from the repository'],
    ['event of the run', { run: { event: 'workflow_dispatch' } }, 'event is not pull_request'],
    ['workflow path of the run', { run: { path: '.github/workflows/other.yml' } }, 'workflow path is not the DevDigest workflow'],
    ['commit SHA of the artifact', { artifact: { commit_sha: 'ffff' } }, 'commit SHA does not match the run'],
    ['repository id of the artifact', { artifact: { repo_id: 1 } }, 'artifact repository id does not match the run'],
    ['run id of the artifact', { artifact: { run_id: 77 } }, 'artifact run id does not match the run'],
    ['attempt of the artifact', { artifact: { run_attempt: 5 } }, 'artifact attempt does not match the run'],
    ['agent slug of the artifact', { artifact: { agent_slug: 'someone-else' } }, 'agent slug does not match the installation'],
    ['schema of the artifact', { artifact: { score: 'high' as never } }, 'result does not match the schema'],
    ['PR number outside the run list (AC-103)', { run: { pullNumbers: [7] }, artifact: { pr_number: 8 } }, 'pull request is not one of the run'],
  ];
  it.each(rejectCases)('AC-36: a wrong %s is rejected as a failed row, with no review and no findings, and not downloaded again', async (_n, spec, rule) => {
    await fresh();
    const s = await scene();
    await s.importPr(7);
    const bad = s.add(spec);
    await start();
    const res = await refresh();
    const row = await s.row(bad.id);
    const reviews = await pg.handle.db.select().from(t.reviews).where(eq(t.reviews.runId, row!.id));
    // AC-37: failed, the first broken rule, nothing else stored
    expect(res.body.rejected).toBe(1);
    expect(res.body.rejects).toEqual([{ repo: s.repo, actions_run_id: bad.id, reason: rule }]);
    expect(row).toMatchObject({ status: 'failed', error: `Rejected by ingest: ${rule}`, source: 'ci' });
    expect(reviews).toEqual([]);
    hubClient.reads.length = 0;
    const again = await refresh();
    // a second refresh makes no download and stores nothing new
    expect(again.body).toMatchObject({ stored: 0, rejected: 0 });
    expect(hubClient.reads.filter((r) => r.method === 'downloadArtifactZip')).toEqual([]);
    expect(await s.rows()).toHaveLength(1);
  });

  it('AC-103: an empty pull request list lets the artifact\'s number through', async () => {
    await fresh();
    const s = await scene();
    const r = s.add({ run: { pullNumbers: [] }, artifact: { pr_number: 8 } });
    await start();
    const res = await refresh();
    // accepted with the artifact's PR number
    expect(res.body.stored).toBe(1);
    expect((await s.row(r.id))?.externalPrNumber).toBe(8);
  });

  it('AC-37: a rejected run with an empty PR list has a null PR number', async () => {
    await fresh();
    const s = await scene();
    const r = s.add({ run: { pullNumbers: [] }, artifact: { commit_sha: 'ffff' } });
    await start();
    await refresh();
    // nothing to show for the PR
    expect(await s.row(r.id)).toMatchObject({ status: 'failed', externalPrNumber: null });
  });

  // ------------------------------------------------------------------ AC-38 / AC-101 / AC-39 / AC-87

  it('AC-38 / AC-101: a matching digest is accepted, a mismatch is rejected, no digest is accepted with the log line', async () => {
    await fresh();
    const s = await scene();
    const match = s.add({ digest: true });
    const mismatch = s.add({ ref: { digest: 'sha256:' + '0'.repeat(64) } });
    const none = s.add();
    await start();
    const res = await refresh();
    const logOf = async (runId: number) => {
      const row = await s.row(runId);
      const [tr] = await pg.handle.db.select().from(t.runTraces).where(eq(t.runTraces.runId, row!.id));
      return RunTrace.parse(tr!.trace).log.map((l) => l.msg);
    };
    // the mismatch is the only reject; the missing digest is noted in the trace log
    expect(res.body.rejects).toEqual([{ repo: s.repo, actions_run_id: mismatch.id, reason: 'digest does not match the download' }]);
    expect(await logOf(match.id)).not.toContain('digest unavailable');
    expect(await logOf(none.id)).toContain('digest unavailable');
  });

  it('AC-39 / NFR-04: a zip over 1 MB and a bomb that declares a small size are rejected', async () => {
    await fresh();
    const s = await scene();
    const big = s.add({ zip: new Uint8Array(1024 * 1024 + 10) });
    const bomb = s.add({ zip: declareSize(zipOf({ [RESULT_FILE]: ' '.repeat(3 * 1024 * 1024) }), 50) });
    await start();
    const res = await refresh();
    // both rejected, by size and by real inflated bytes
    expect(res.body.rejects).toEqual(
      expect.arrayContaining([
        { repo: s.repo, actions_run_id: big.id, reason: 'zip is larger than 1 MB' },
        { repo: s.repo, actions_run_id: bomb.id, reason: 'result is larger than 2 MB' },
      ]),
    );
    expect(res.body.rejected).toBe(2);
  });

  it('AC-87: an extra file, two entries, a nested path and a renamed entry are rejected', async () => {
    await fresh();
    const s = await scene();
    const json = JSON.stringify(artifactFixture());
    const specs = [
      s.add({ zip: zipOf({ [RESULT_FILE]: json, 'extra.txt': 'x' }) }),
      s.add({ zip: zipOf({ [RESULT_FILE]: json, 'second.json': json }) }),
      s.add({ zip: zipOf({ [`nested/${RESULT_FILE}`]: json }) }),
      s.add({ zip: zipOf({ 'renamed.json': json }) }),
    ];
    await start();
    const res = await refresh();
    // all four fail the layout rule
    expect(res.body.rejected).toBe(4);
    expect(new Set(res.body.rejects.map((r: { reason: string }) => r.reason))).toEqual(new Set(['zip must hold only devdigest-result.json']));
    expect(res.body.rejects.map((r: { actions_run_id: number }) => r.actions_run_id).sort()).toEqual(specs.map((x) => x.id).sort());
  });

  // ------------------------------------------------------------------ AC-40 / AC-41 / AC-94 / AC-88 / AC-42 / AC-43

  it('AC-40 / AC-41: an accepted result for an imported PR stores the run, one review and one finding per artifact finding', async () => {
    await fresh();
    const s = await scene();
    const pr = await s.importPr(7);
    const ok = s.add();
    await start();
    await refresh();
    const row = await s.row(ok.id);
    const [review] = await pg.handle.db.select().from(t.reviews).where(eq(t.reviews.runId, row!.id));
    const found = await pg.handle.db.select().from(t.findings).where(eq(t.findings.reviewId, review!.id));
    // the run row (fields of AC-40) and the review of the imported PR
    expect(row).toMatchObject({
      source: 'ci', status: 'done', multiRunId: null, agentId, ciInstallationId: s.installation.id,
      ciRepo: s.repo, ciRepoGithubId: s.gid, externalPrNumber: 7, prId: pr.id, commitSha: 'abc123',
      actionsRunAttempt: 1, runnerVersion: '1.2.3', verdict: 'request_changes', score: 70, blockers: 1, findingsCount: 2,
    });
    expect(review).toMatchObject({ prId: pr.id, kind: 'review', verdict: 'request_changes', score: 70 });
    expect(found).toHaveLength(2);
    expect(llmCalls()).toBe(0);
  });

  it('AC-94: a PR that is not imported gets the run row with counts and no review, also when it is imported later', async () => {
    await fresh();
    const s = await scene();
    const ok = s.add();
    await start();
    await refresh();
    const row = await s.row(ok.id);
    await s.importPr(7);
    await refresh();
    // the review stays absent; the severity counts are kept in the trace stats
    expect(await pg.handle.db.select().from(t.reviews).where(eq(t.reviews.runId, row!.id))).toEqual([]);
    expect(row).toMatchObject({ prId: null, findingsCount: 2 });
  });

  it('AC-88: the job link is the run\'s html_url on github.com; a metadata link on another host and an artifact link are never stored', async () => {
    await fresh();
    const s = await scene();
    const good = s.add();
    const foreign = s.add({ run: { htmlUrl: 'https://evil.example/actions/runs/1' } });
    const smuggled = s.add({ artifact: { repo: 'javascript:alert(1)' } });
    await start();
    await refresh();
    // only github.com links are stored, and always the metadata one
    expect((await s.row(good.id))?.actionsJobUrl).toBe(`https://github.com/${s.repo}/actions/runs/${good.id}`);
    expect((await s.row(foreign.id))?.actionsJobUrl).toBeNull();
    expect((await s.row(smuggled.id))?.actionsJobUrl).toBe(`https://github.com/${s.repo}/actions/runs/${smuggled.id}`);
  });

  it('AC-42: a finding title with NUL and a lone surrogate is stored cleaned without a store error', async () => {
    await fresh();
    const s = await scene();
    await s.importPr(7);
    const base = artifactFixture();
    const ok = s.add({ artifact: { findings: [{ ...base.findings[0]!, title: 'bad\u0000 title\ud83d' }], findings_count: 1 } });
    await start();
    // the zip carries the escapes as JSON text, which parse into the characters
    const res = await refresh();
    const row = await s.row(ok.id);
    const [review] = await pg.handle.db.select().from(t.reviews).where(eq(t.reviews.runId, row!.id));
    const [finding] = await pg.handle.db.select().from(t.findings).where(eq(t.findings.reviewId, review!.id));
    // cleaned title, no error in the result
    expect(res.body.errors).toEqual([]);
    expect(finding!.title).toBe('bad title\ufffd');
  });

  it('AC-43: GET /runs/:id/trace of a CI run parses as RunTrace with source ci, the fields and empty prompt sections', async () => {
    await fresh();
    const s = await scene();
    const ok = s.add();
    await start();
    await refresh();
    const row = await s.row(ok.id);
    const res = await app!.inject({ method: 'GET', url: `/runs/${row!.id}/trace` });
    const trace = RunTrace.parse(res.json());
    // configuration and stats are filled, the prompt data is empty
    expect(trace.config).toMatchObject({ source: 'ci', agent: 'Security Reviewer', version: '3', provider: 'openrouter', model: 'deepseek/deepseek-v4-flash', pr: 7, commit_sha: 'abc123', dependencies: { 'agent-runner': '1.2.3' } });
    expect(trace.stats).toMatchObject({ duration_ms: 8000, tokens_in: 1200, tokens_out: 300, cost_usd: 0.004, findings: 2 });
    expect(trace).toMatchObject({ prompt_assembly: { system: '', user: '' }, tool_calls: [], raw_output: '', memory_pulled: [], specs_read: [] });
  });

  // ------------------------------------------------------------------ AC-44 / AC-45 / AC-86 / AC-46 / AC-84

  it('AC-44: two refreshes add no row, a re-run attempt adds one, a rejected run and a run without artifact are not duplicated', async () => {
    await fresh();
    const s = await scene();
    const ok = s.add();
    s.add({ artifact: { commit_sha: 'ffff' } });
    s.add({ run: { conclusion: 'failure' }, artifact: null });
    await start();
    await refresh();
    await refresh();
    const afterTwo = await s.rows();
    // 3 rows after two refreshes
    expect(afterTwo).toHaveLength(3);
    hubOpts.workflowRunsByRepo![s.repo]![WORKFLOW_FILE]!.push(runFixture({ id: ok.id, attempt: 2, repositoryId: s.gid, headRepositoryId: s.gid, startedAt: new Date(START + 999_000).toISOString() }));
    hubOpts.artifacts![ok.id] = [artifactRef(ok.artId + 1_000_000)];
    hubOpts.zips![ok.artId + 1_000_000] = resultZip(artifactFixture({ repo: s.repo, repo_id: s.gid, run_id: ok.id, run_attempt: 2 }));
    await refresh();
    // the new attempt is a new row
    expect(await s.rows()).toHaveLength(4);
    expect((await s.row(ok.id, 2))?.status).toBe('done');
  });

  it('AC-45: failure and timed_out without an artifact are failed rows with the conclusion, PR number null for an empty list', async () => {
    await fresh();
    const s = await scene();
    const f = s.add({ run: { conclusion: 'failure', pullNumbers: [] }, artifact: null });
    const to = s.add({ run: { conclusion: 'timed_out' }, artifact: null });
    await start();
    const res = await refresh();
    // failed rows linked to the installation
    expect(res.body.stored).toBe(2);
    expect(await s.row(f.id)).toMatchObject({ status: 'failed', error: 'No result artifact (conclusion: failure)', externalPrNumber: null, ciInstallationId: s.installation.id });
    expect(await s.row(to.id)).toMatchObject({ status: 'failed', error: 'No result artifact (conclusion: timed_out)', externalPrNumber: 7 });
  });

  it('AC-86: skipped makes no artifact listing, success and cancelled without an artifact are seen records, the next refresh calls nothing for them', async () => {
    await fresh();
    const s = await scene();
    s.add({ run: { conclusion: 'skipped' }, artifact: null });
    s.add({ run: { conclusion: 'success' }, artifact: null });
    s.add({ run: { conclusion: 'cancelled' }, artifact: null });
    await start();
    const res = await refresh();
    // three seen records and no CI run; the skipped run was never listed
    expect(res.body).toMatchObject({ stored: 0, skipped: 3 });
    expect((await s.seen()).map((x) => x.conclusion).sort()).toEqual(['cancelled', 'skipped', 'success']);
    expect(await s.rows()).toEqual([]);
    expect(s.callsFor('listRunArtifacts')).toHaveLength(2);
    hubClient.reads.length = 0;
    await refresh();
    expect(hubClient.reads.filter((r) => r.method !== 'listCompletedWorkflowRuns')).toEqual([]);
  });

  it('AC-46: a run in progress is absent; after it completes the next refresh stores it', async () => {
    await fresh();
    const s = await scene();
    const r = s.add({ run: { conclusion: null } });
    await start();
    const first = await refresh();
    // nothing considered while in progress
    expect(first.body).toMatchObject({ stored: 0, skipped: 0, rejected: 0 });
    hubOpts.workflowRunsByRepo![s.repo]![WORKFLOW_FILE]![0] = { ...hubOpts.workflowRunsByRepo![s.repo]![WORKFLOW_FILE]![0]!, conclusion: 'success' };
    const second = await refresh();
    expect(second.body.stored).toBe(1);
    expect((await s.row(r.id))?.status).toBe('done');
  });

  it('AC-51: the route takes no body, an empty JSON request and a `{}` body alike, and answers the result shape', async () => {
    await fresh();
    await start();
    const empty = await app!.inject({ method: 'POST', url: '/ci/refresh', headers: { 'content-type': 'application/json', 'content-length': '0' } });
    const object = await app!.inject({ method: 'POST', url: '/ci/refresh', payload: {} });
    // both are 200 with the six result fields
    expect([empty.statusCode, object.statusCode]).toEqual([200, 200]);
    expect(Object.keys(empty.json()).sort()).toEqual(['errors', 'rejected', 'rejects', 'repos_checked', 'skipped', 'stored']);
  });

  it('AC-84: a 404 on the runs listing is "no runs yet": no error, nothing stored', async () => {
    await fresh();
    const s = await scene({ status: 'pr_open' });
    delete hubOpts.workflowRunsByRepo![s.repo];
    await start();
    const res = await refresh();
    // checked, no error entry
    expect(res.body).toEqual({ repos_checked: 1, stored: 0, skipped: 0, rejected: 0, rejects: [], errors: [] });
  });

  // ------------------------------------------------------------------ AC-47 / AC-27 / AC-50

  it('AC-47: a merged export PR becomes merged with GitHub\'s time, a closed one closed; a merged one is not read again', async () => {
    await fresh();
    const merging = await scene({ status: 'pr_open', prNumber: 11 });
    const closing = await scene({ status: 'pr_open', prNumber: 12 });
    const settled = await scene({ status: 'merged', prNumber: 13 });
    hubOpts.prStates![`${merging.repo}#11`] = { state: 'closed', merged: true, mergedAt: '2026-12-25T08:30:00Z' };
    hubOpts.prStates![`${closing.repo}#12`] = { state: 'closed', merged: false, mergedAt: null };
    await start();
    await refresh();
    const status = async (id: string) => installs.getById(ws1, id);
    // statuses follow the PRs; only pr_open installations cost a PR read
    expect(await status(merging.installation.id)).toMatchObject({ status: 'merged', mergedAt: new Date('2026-12-25T08:30:00Z') });
    expect((await status(closing.installation.id))?.status).toBe('closed');
    expect((await status(settled.installation.id))?.status).toBe('merged');
    expect(hubClient.reads.filter((r) => r.method === 'getPullRequestState')).toHaveLength(2);
  });

  it('AC-27 / AC-50: two exports of one repository: a run after the second merge links to version 2, a run before any merge is rejected', async () => {
    await fresh();
    const s = await scene({ status: 'pr_open', prNumber: 31, mergedAt: null });
    const v2 = await installs.create(ws1, {
      agentId: otherAgentId, repo: s.repo, repoGithubId: s.gid, agentSlug: 'second', status: 'pr_open',
      prUrl: `https://github.com/${s.repo}/pull/32`, prNumber: 32, branch: 'devdigest/ci', postAs: 'github_review',
      triggers: ['opened'], failOn: 'critical', agentVersion: 1, error: null,
    });
    hubOpts.prStates![`${s.repo}#31`] = { state: 'closed', merged: true, mergedAt: '2026-12-20T00:00:00Z' };
    hubOpts.prStates![`${s.repo}#32`] = { state: 'closed', merged: true, mergedAt: '2026-12-25T09:00:00Z' };
    // between the merges, after the second merge, and before any merge
    const between = s.add({ run: { startedAt: '2026-12-22T00:00:00Z' } });
    const after = s.add({ artifact: { agent_slug: 'second' }, run: { startedAt: '2026-12-25T10:00:00Z' } });
    const before = s.add({ run: { startedAt: '2026-12-19T00:00:00Z' } });
    await start();
    const res = await refresh();
    // the early run is rejected; the other two are linked to the export merged last before them
    expect(res.body.rejects).toEqual([{ repo: s.repo, actions_run_id: before.id, reason: 'no matching installation' }]);
    expect((await s.row(between.id))?.ciInstallationId).toBe(s.installation.id);
    expect((await s.row(after.id))?.ciInstallationId).toBe(v2.id);
    // AC-27: the first agent's export is replaced by the other agent's merge
    expect((await installs.getById(ws1, s.installation.id))?.status).toBe('replaced');
    expect((await installs.getById(ws1, v2.id))?.status).toBe('merged');
  });

  // ------------------------------------------------------------------ AC-48 / AC-49 / AC-51

  it('AC-48: one repository fails (403) and is named with the Actions read permission; the other is still stored; stored data is kept', async () => {
    await fresh();
    const bad = await scene();
    const good = await scene();
    bad.add();
    const stored = good.add();
    hubOpts.failures!.listCompletedWorkflowRuns = (repo) => (repo === bad.repo ? new Error('Resource not accessible by personal access token') : undefined);
    await start();
    const res = await refresh();
    // the error is per repository and mentions the permission; the other repository is stored
    expect(res.body.errors).toHaveLength(1);
    expect(res.body.errors[0].repo).toBe(bad.repo);
    expect(res.body.errors[0].message).toContain('Actions (read) permission');
    expect(res.body.stored).toBe(1);
    expect((await good.row(stored.id))?.status).toBe('done');
    expect(await bad.rows()).toEqual([]);
  });

  it('AC-49 / AC-51: an expired artifact (flag) and a 410 are skipped, listed as "artifact expired", stored as seen records and not as runs', async () => {
    await fresh();
    const s = await scene();
    const flagged = s.add({ ref: { expired: true } });
    const gone = s.add();
    hubOpts.failures!.downloadArtifactZip = () => new GitHubArtifactError('expired');
    await start();
    const res = await refresh();
    // response shape: counts and rejects[] entries
    expect(res.body).toMatchObject({ repos_checked: 1, stored: 0, skipped: 2, rejected: 0, errors: [] });
    expect(res.body.rejects).toEqual(
      expect.arrayContaining([
        { repo: s.repo, actions_run_id: flagged.id, reason: 'artifact expired' },
        { repo: s.repo, actions_run_id: gone.id, reason: 'artifact expired' },
      ]),
    );
    expect(await s.rows()).toEqual([]);
    expect(await s.seen()).toHaveLength(2);
  });

  // ------------------------------------------------------------------ AC-102 / AC-77 / AC-75

  it('AC-102: two concurrent refreshes give one set of GitHub calls and equal responses', async () => {
    await fresh();
    const s = await scene();
    for (let i = 0; i < 3; i++) s.add();
    await start();
    const [a, b] = await Promise.all([refresh(), refresh()]);
    // equal answers; one listing and three downloads in total
    expect(a.body).toEqual(b.body);
    expect(a.body.stored).toBe(3);
    expect(hubClient.reads.filter((r) => r.method === 'listCompletedWorkflowRuns')).toHaveLength(1);
    expect(hubClient.reads.filter((r) => r.method === 'downloadArtifactZip')).toHaveLength(3);
  });

  it('AC-77: a refresh only polls the installations of its own workspace', async () => {
    await fresh();
    const mine = await scene();
    mine.add();
    const foreignRepo = `acme/foreign${++counter}`;
    const foreign = await installs.create(ws2, {
      agentId: foreignAgentId, repo: foreignRepo, repoGithubId: 777_001, agentSlug: 'reviewer', status: 'pr_open',
      prUrl: `https://github.com/${foreignRepo}/pull/1`, prNumber: 1, branch: 'devdigest/ci', postAs: 'none',
      triggers: ['opened'], failOn: 'critical', agentVersion: 1, error: null,
    });
    await installs.markMerged(ws2, foreign.id, MERGED_AT);
    hubOpts.workflowRunsByRepo![foreignRepo] = { [WORKFLOW_FILE]: [runFixture({ id: 4, repositoryId: 777_001, headRepositoryId: 777_001 })] };
    await start();
    const res = await refresh();
    // the other workspace's repository is never listed, nothing of it is stored here
    expect(res.body.repos_checked).toBe(1);
    expect(hubClient.reads.some((r) => 'repo' in r && r.repo === foreignRepo)).toBe(false);
  });

  it('AC-75: the run is stored in a shape the CI Runs list reads: source ci, status done, run start as ran_at', async () => {
    await fresh();
    const s = await scene();
    const r = s.add({ run: { startedAt: '2026-12-25T10:15:00Z' } });
    await start();
    await refresh();
    // the same values the Actions run shows
    const row = await s.row(r.id);
    expect(row).toMatchObject({ source: 'ci', status: 'done', ciRepo: s.repo, commitSha: 'abc123' });
    expect(row!.ranAt.toISOString()).toBe('2026-12-25T10:15:00.000Z');
  });

  // ------------------------------------------------------------------ NFR-01 / NFR-07 / NFR-08

  it('NFR-01 / NFR-07 / NFR-08: no model call, one log line per repository with counts, no token or finding text in any log', async () => {
    await fresh();
    const s = await scene();
    s.add();
    s.add({ artifact: { commit_sha: 'ffff' } });
    await start();
    await refresh();
    const lines = logger.lines.filter((l) => l.msg === 'ci refresh: repository checked');
    // one line for the repository, counts and reason names only
    expect(lines).toHaveLength(1);
    expect(lines[0]!.obj).toMatchObject({ repo: s.repo, listed: 2, stored: 1, skipped: 0, rejected: 1, rejects: ['commit SHA does not match the run'] });
    expect(typeof (lines[0]!.obj as { durationMs: unknown }).durationMs).toBe('number');
    const text = JSON.stringify(logger.lines);
    expect(text).not.toContain(TOKEN);
    expect(text).not.toContain('SQL injection');
    expect(llmCalls()).toBe(0);
  });
});
