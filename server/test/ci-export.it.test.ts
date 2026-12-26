/**
 * The export routes against a real Postgres (Testcontainers) through `buildApp` and `inject`: preview, PR install,
 * zip, replacement, failure paths and workspace scope. GitHub is `MockGitHubClient`, the runner build is a temporary
 * directory, no real key and no model call (AC-05, AC-06, AC-15, AC-17, AC-20 .. AC-27, AC-77, AC-90, AC-96, AC-97,
 * AC-104, NFR-01, NFR-08, NFR-09).
 */
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { unzipSync } from 'fflate';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { dockerAvailable, startPg, type PgFixture } from './helpers/pg.js';
import { ThrowingLlm, seedWorkspaces } from './helpers/evals-harness.js';
import { RecordingLogger } from './helpers/evals-fakes.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { MockEmbedder, MockGitClient, MockGitHubClient, MockSecretsProvider, type MockGitHubOptions } from '../src/adapters/mocks.js';
import { ExternalServiceError } from '../src/kernel/errors.js';
import * as t from '../src/db/schema.js';
import { DrizzleInstallationRepository } from '../src/modules/ci/infrastructure/drizzle-installation.repository.js';
import { buildGhaWorkflowYaml } from '../src/modules/ci/domain/workflow.js';

const d = (await dockerAvailable()) ? describe : describe.skip;

const TOKEN = 'ghp_SECRETTOKENSECRETTOKENSECRETTOKEN12';
const WORKFLOW_PATH = '.github/workflows/devdigest-review.yml';

d('CI export routes (integration)', () => {
  let pg: PgFixture;
  let ws1: string;
  let ws2: string;
  let runnerDir: string;
  let agentId: string;
  let otherAgentId: string;
  let openaiAgentId: string;
  let foreignAgentId: string;
  let installs: DrizzleInstallationRepository;

  let app: FastifyInstance;
  let github: MockGitHubClient;
  let logger: RecordingLogger;
  let llm: { openai: ThrowingLlm; anthropic: ThrowingLlm; openrouter: ThrowingLlm };

  async function newAgent(workspaceId: string, name: string, provider: 'openrouter' | 'openai' = 'openrouter') {
    const [a] = await pg.handle.db
      .insert(t.agents)
      .values({ workspaceId, name, provider, model: 'deepseek/deepseek-v4-flash', systemPrompt: 'Review carefully.' })
      .returning();
    return a!.id;
  }

  async function start(opts: { github?: MockGitHubOptions; runnerDir?: string } = {}) {
    github = new MockGitHubClient(opts.github);
    logger = new RecordingLogger();
    llm = { openai: new ThrowingLlm('openai'), anthropic: new ThrowingLlm('anthropic'), openrouter: new ThrowingLlm('openrouter') };
    app = await buildApp({
      config: loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv),
      db: pg.handle.db,
      overrides: {
        embedder: new MockEmbedder(),
        git: new MockGitClient({ cloneRoot: '/nonexistent-ci-clones' }),
        github,
        secrets: new MockSecretsProvider({ GITHUB_TOKEN: TOKEN }),
        llm,
        ci: { runnerDir: opts.runnerDir ?? runnerDir, logger },
      },
    });
    await app.ready();
  }

  const body = (over: Record<string, unknown> = {}) => ({ repo: 'acme/api', action: 'open_pr', ...over });
  const exportCi = (id: string, over: Record<string, unknown> = {}) =>
    app.inject({ method: 'POST', url: `/agents/${id}/export-ci`, payload: body(over) });
  const preview = (id: string, over: Record<string, unknown> = {}) =>
    app.inject({ method: 'POST', url: `/agents/${id}/ci-files`, payload: { repo: 'acme/api', ...over } });
  const installationsOf = async (id: string) => (await app.inject({ method: 'GET', url: `/agents/${id}/ci-installations` })).json();
  const errorOf = (res: { json(): any }) => res.json().error;

  beforeAll(async () => {
    pg = await startPg();
    ({ ws1, ws2 } = await seedWorkspaces(pg));
    runnerDir = await mkdtemp(join(tmpdir(), 'ci-it-runner-'));
    await writeFile(join(runnerDir, 'index.js'), 'console.log("runner")');
    await writeFile(join(runnerDir, '300.index.js'), 'exports.chunk = 1');
    await writeFile(join(runnerDir, 'package.json'), '{"type":"commonjs"}');
    agentId = await newAgent(ws1, 'Security Reviewer');
    otherAgentId = await newAgent(ws1, 'Old Agent');
    openaiAgentId = await newAgent(ws1, 'OpenAI Agent', 'openai');
    foreignAgentId = await newAgent(ws2, 'Foreign Agent');
    await pg.handle.db.insert(t.repos).values({ workspaceId: ws1, owner: 'acme', name: 'api', fullName: 'acme/api' });
    installs = new DrizzleInstallationRepository(pg.handle.db);
  }, 180_000);

  afterAll(async () => {
    await rm(runnerDir, { recursive: true, force: true });
    await pg?.stop();
  });

  beforeEach(async () => {
    await pg.handle.db.delete(t.ciInstallations);
    await start();
  });

  afterEach(async () => {
    await app.close();
  });

  const llmCalls = () => llm.openai.calls.length + llm.anthropic.calls.length + llm.openrouter.calls.length;

  // ------------------------------------------------------------------ preview

  it('AC-05: the preview lists the generated files and every runner build file with its size', async () => {
    const res = await preview(agentId);
    const json = res.json();
    // manifest, memory and workflow as files; index.js, the chunk and package.json as runner files with sizes
    expect({
      status: res.statusCode,
      files: json.files.map((f: { path: string; editable: boolean }) => [f.path, f.editable]),
      runner: json.runner_files,
    }).toEqual({
      status: 200,
      files: [
        ['.devdigest/agents/security-reviewer.yaml', false],
        ['.devdigest/memory.jsonl', false],
        [WORKFLOW_PATH, true],
      ],
      runner: [
        { path: '.devdigest/runner/300.index.js', size_bytes: 17 },
        { path: '.devdigest/runner/index.js', size_bytes: 21 },
        { path: '.devdigest/runner/package.json', size_bytes: 19 },
      ],
    });
  });

  it('AC-90: without a runner build the preview, the install and the zip answer 409 ci_runner_bundle_missing', async () => {
    await app.close();
    await start({ runnerDir: join(runnerDir, 'not-built') });
    const answers = [
      await preview(agentId),
      await exportCi(agentId),
      await exportCi(agentId, { action: 'zip' }),
    ];
    // the same envelope with the build hint on all three routes
    expect(answers.map((r) => [r.statusCode, errorOf(r).code, errorOf(r).message])).toEqual(
      Array(3).fill([409, 'ci_runner_bundle_missing', 'Runner bundle not built: run `pnpm build` in agent-runner']),
    );
    // and nothing was written
    expect(github.writes).toEqual([]);
  });

  it('AC-06: an agent that is not on OpenRouter is refused on preview, install and zip with 400', async () => {
    const answers = [
      await preview(openaiAgentId),
      await exportCi(openaiAgentId),
      await exportCi(openaiAgentId, { action: 'zip' }),
    ];
    // the provider code on all three
    expect(answers.map((r) => [r.statusCode, errorOf(r).code])).toEqual(Array(3).fill([400, 'ci_provider_unsupported']));
    // no write to GitHub
    expect(github.writes).toEqual([]);
  });

  // ------------------------------------------------------------------ install

  it('AC-20: the install makes one commit on devdigest/ci, opens one PR to the default branch and writes nothing else', async () => {
    const res = await exportCi(agentId);
    const json = res.json();
    // one commit with the files and the runner, one PR, no other write method
    expect({
      status: res.statusCode,
      branch: github.committed.map((c) => [c.branch, c.base]),
      committed: github.committed[0]!.files.map((f) => f.path),
      pr: github.openedPrs.map((p) => [p.title, p.head, p.base]),
      writes: github.writes.map((w) => w.method),
      prUrl: json.pr_url,
    }).toEqual({
      status: 200,
      branch: [['devdigest/ci', 'main']],
      committed: [
        '.devdigest/agents/security-reviewer.yaml',
        '.devdigest/memory.jsonl',
        WORKFLOW_PATH,
        '.devdigest/runner/300.index.js',
        '.devdigest/runner/index.js',
        '.devdigest/runner/package.json',
      ],
      pr: [['Add DevDigest CI review', 'devdigest/ci', 'main']],
      writes: ['commitFiles', 'openPullRequest'],
      prUrl: 'https://github.com/mock/mock/pull/1',
    });
  });

  it('AC-20: a base that is not the default branch is refused with 422 and nothing is written', async () => {
    const res = await exportCi(agentId, { base: 'develop' });
    // the server decides the base
    expect([res.statusCode, errorOf(res).code]).toEqual([422, 'validation_error']);
    expect(github.writes).toEqual([]);
  });

  it('AC-22: the installation row and GET /agents/:id/ci-installations hold every field', async () => {
    await exportCi(agentId, { triggers: ['opened'], post_as: 'pr_comment' });
    const list = await installationsOf(agentId);
    // one pr_open installation with the snapshot of the export
    expect(list).toEqual([
      {
        id: expect.any(String),
        agent_id: agentId,
        repo: 'acme/api',
        target_type: 'gha',
        installed_at: expect.any(String),
        status: 'pr_open',
        workflow_version: 1,
        repo_github_id: 1,
        agent_slug: 'security-reviewer',
        pr_url: 'https://github.com/mock/mock/pull/1',
        pr_number: 1,
        branch: 'devdigest/ci',
        post_as: 'pr_comment',
        triggers: ['opened'],
        fail_on: 'critical',
        agent_version: 1,
        error: null,
        last_synced_at: null,
      },
    ]);
    await exportCi(agentId);
    // the second export to the repository is workflow version 2, newest first
    expect((await installationsOf(agentId)).map((i: { workflow_version: number }) => i.workflow_version)).toEqual([2, 1]);
  });

  it('AC-21: with an open PR on devdigest/ci a new commit is added without a reset and the same PR is returned', async () => {
    await app.close();
    await start({ github: { openPrs: { 'devdigest/ci': { url: 'https://github.com/acme/api/pull/5', number: 5 } } } });
    const res = await exportCi(agentId);
    // no reset, no new PR, the existing PR in the answer and in the row
    expect({
      reset: github.committed[0]!.resetToBase ?? false,
      opened: github.openedPrs.length,
      prUrl: res.json().pr_url,
      stored: (await installationsOf(agentId))[0].pr_number,
    }).toEqual({ reset: false, opened: 0, prUrl: 'https://github.com/acme/api/pull/5', stored: 5 });
  });

  it('AC-96: without an open PR the branch is reset to the base and a new PR is opened', async () => {
    await exportCi(agentId);
    // reset requested, one PR
    expect([github.committed[0]!.resetToBase, github.openedPrs.length]).toEqual([true, 1]);
  });

  it('AC-24: the zip holds exactly the files of the PR, records no installation and makes no GitHub write', async () => {
    const pr = await exportCi(agentId);
    expect(pr.statusCode).toBe(200);
    const prPaths = github.committed[0]!.files.map((f) => f.path);
    await pg.handle.db.delete(t.ciInstallations);
    const writesBefore = github.writes.length;
    const zip = await exportCi(agentId, { action: 'zip' });
    // a real zip with the headers of a download
    expect({ status: zip.statusCode, type: zip.headers['content-type'], disposition: zip.headers['content-disposition'] }).toEqual({
      status: 200,
      type: 'application/zip',
      disposition: 'attachment; filename="devdigest-ci-api.zip"',
    });
    // same entries as the commit of the PR
    expect(Object.keys(unzipSync(new Uint8Array(zip.rawPayload)))).toEqual(prPaths);
    // no row and no new write
    expect({ rows: await installationsOf(agentId), writes: github.writes.length }).toEqual({ rows: [], writes: writesBefore });
  });

  it('AC-25: a GitHub 403 on the commit answers 400 github_permission_missing and stores nothing', async () => {
    await app.close();
    await start({ github: { failures: { commitFiles: () => Object.assign(new Error('Forbidden'), { status: 403 }) } } });
    const res = await exportCi(agentId);
    // the PAT permissions are named
    expect([res.statusCode, errorOf(res).code, errorOf(res).message]).toEqual([
      400,
      'github_permission_missing',
      'GitHub refused the export. The fine-grained PAT needs: Contents read and write, Pull requests read and write, Workflows read and write, Metadata read',
    ]);
    // no installation
    expect(await installationsOf(agentId)).toEqual([]);
  });

  it('AC-26: an unreachable GitHub before the commit stores nothing and the error is not a success', async () => {
    await app.close();
    await start({ github: { failures: { getRepository: () => new ExternalServiceError('GitHub is unreachable') } } });
    const res = await exportCi(agentId);
    // an error answer, no commit, no row
    expect({ ok: res.statusCode < 400, commits: github.committed.length, rows: await installationsOf(agentId) }).toEqual({
      ok: false,
      commits: 0,
      rows: [],
    });
  });

  it('AC-97: a failed PR call after the commit stores a failed installation, and the next export retries', async () => {
    await app.close();
    let failPr = true;
    await start({
      github: {
        failures: { openPullRequest: () => (failPr ? Object.assign(new Error('Unprocessable'), { status: 422 }) : undefined) },
      },
    });
    const first = await exportCi(agentId);
    // the commit happened, the answer is the permission error, the row is failed without a PR
    expect({ status: first.statusCode, commits: github.committed.length, rows: (await installationsOf(agentId)).map((i: any) => [i.status, i.pr_url, typeof i.error]) }).toEqual({
      status: 400,
      commits: 1,
      rows: [['failed', null, 'string']],
    });
    failPr = false;
    const retry = await exportCi(agentId);
    // the retry opens the PR and is version 2
    expect({ status: retry.statusCode, rows: (await installationsOf(agentId)).map((i: any) => [i.workflow_version, i.status]) }).toEqual({
      status: 200,
      rows: [
        [2, 'pr_open'],
        [1, 'failed'],
      ],
    });
  });

  // ------------------------------------------------------------------ replacement

  it('AC-15: another agent merged on the repository needs confirm_replace; with it AC-27 removes that manifest', async () => {
    await pg.handle.db.insert(t.ciInstallations).values({
      agentId: otherAgentId,
      repo: 'acme/api',
      targetType: 'gha',
      repoGithubId: 1,
      agentSlug: 'old-agent',
      status: 'merged',
      workflowVersion: 1,
      prUrl: 'https://github.com/acme/api/pull/1',
      prNumber: 1,
      branch: 'devdigest/ci',
      postAs: 'github_review',
      triggers: ['opened'],
      failOn: 'critical',
      agentVersion: 1,
    });
    const refused = await exportCi(agentId);
    // refused without confirmation, nothing written
    expect([refused.statusCode, errorOf(refused).message, github.writes.length]).toEqual([422, 'confirm_replace required', 0]);
    const lookup = await app.inject({ method: 'GET', url: '/ci/installations?repo=acme/api' });
    // the replacement notice reads the other agent's installation
    expect(lookup.json().map((i: { agent_slug: string }) => i.agent_slug)).toEqual(['old-agent']);
    const confirmed = await exportCi(agentId, { confirm_replace: true });
    // the commit removes the old manifest
    expect([confirmed.statusCode, github.committed[0]!.deletePaths]).toEqual([200, ['.devdigest/agents/old-agent.yaml']]);
  });

  // ------------------------------------------------------------------ workflow edits

  it('AC-17: an unsafe workflow_override is refused with 422 ci_workflow_invalid on preview, install and zip', async () => {
    const unsafe = buildGhaWorkflowYaml({}).replace('pull_request:', 'pull_request_target:');
    const answers = [
      await preview(agentId, { workflow_override: unsafe }),
      await exportCi(agentId, { workflow_override: unsafe }),
      await exportCi(agentId, { action: 'zip', workflow_override: unsafe }),
    ];
    // all three answer the rule list, even though the UI was bypassed
    expect(answers.map((r) => [r.statusCode, errorOf(r).code, errorOf(r).details.rules.map((x: { id: string }) => x.id).includes('forbidden_trigger')])).toEqual(
      Array(3).fill([422, 'ci_workflow_invalid', true]),
    );
    // and nothing reached GitHub
    expect(github.writes).toEqual([]);
  });

  it('AC-17: a valid edit is committed as typed', async () => {
    const edited = `${buildGhaWorkflowYaml({})}\n# edited by hand\n`;
    await exportCi(agentId, { workflow_override: edited });
    // the committed workflow equals the edit
    expect(github.committed[0]!.files.find((f) => f.path === WORKFLOW_PATH)!.contents).toBe(edited);
  });

  // ------------------------------------------------------------------ fail-on, scope, logs

  it('AC-104: changing the agent fail-on leaves the installation and the GitHub writes as they were', async () => {
    await exportCi(agentId);
    const before = await installationsOf(agentId);
    const writes = github.writes.length;
    const put = await app.inject({ method: 'PUT', url: `/agents/${agentId}`, payload: { ci_fail_on: 'never' } });
    // the agent update itself succeeded
    expect([put.statusCode, put.json().ci_fail_on]).toEqual([200, 'never']);
    // the installation still says critical and no new GitHub write happened
    expect({ rows: await installationsOf(agentId), writes: github.writes.length }).toEqual({ rows: before, writes });
    expect(before[0].fail_on).toBe('critical');
  });

  it('AC-77: an agent of another workspace is 404 on every CI route, and its installations are not listed', async () => {
    const foreign = await installs.create(ws2, {
      agentId: foreignAgentId,
      repo: 'acme/api',
      repoGithubId: 1,
      agentSlug: 'foreign',
      status: 'pr_open',
      prUrl: null,
      prNumber: null,
      branch: 'devdigest/ci',
      postAs: 'none',
      triggers: ['opened'],
      failOn: 'never',
      agentVersion: 1,
      error: null,
    });
    const answers = [
      await preview(foreignAgentId),
      await exportCi(foreignAgentId),
      await exportCi(foreignAgentId, { action: 'zip' }),
      await app.inject({ method: 'GET', url: `/agents/${foreignAgentId}/ci-installations` }),
    ];
    // all four are not found
    expect(answers.map((r) => [r.statusCode, errorOf(r).code])).toEqual(Array(4).fill([404, 'not_found']));
    const byRepo = await app.inject({ method: 'GET', url: '/ci/installations?repo=acme/api' });
    // the repo lookup shows only this workspace's rows, never the foreign one
    expect(byRepo.json().map((i: { id: string }) => i.id)).not.toContain(foreign.id);
    // nothing was written to GitHub
    expect(github.writes).toEqual([]);
  });

  it('AC-77: a repository of the workspace is required: an unknown repo is 404', async () => {
    const res = await exportCi(agentId, { repo: 'acme/unknown' });
    // not imported here, so not found
    expect([res.statusCode, errorOf(res).code]).toEqual([404, 'not_found']);
  });

  it('NFR-01: preview, install and zip make no model call', async () => {
    await preview(agentId);
    await exportCi(agentId);
    await exportCi(agentId, { action: 'zip' });
    // every provider double stayed unused
    expect(llmCalls()).toBe(0);
  });

  it('NFR-08: the "ci export" log line holds ids and the PR URL, and no token or file text', async () => {
    await exportCi(agentId);
    const lines = logger.lines.filter((l) => l.msg === 'ci export');
    // one line with the allowed fields
    expect(lines.map((l) => Object.keys(l.obj).sort())).toEqual([['agentId', 'prUrl', 'repo', 'workflowVersion']]);
    // the secret and the file contents appear nowhere in the captured logs
    expect(JSON.stringify(logger.lines)).not.toMatch(new RegExp(`${TOKEN}|Review carefully|console\\.log`));
  });

  it('NFR-09: an install makes two GitHub writes: one commit and one PR', async () => {
    await exportCi(agentId);
    // the budget of the route is the commit (one tree, one commit, one ref) plus the PR
    expect(github.writes.map((w) => w.method)).toEqual(['commitFiles', 'openPullRequest']);
  });
});
