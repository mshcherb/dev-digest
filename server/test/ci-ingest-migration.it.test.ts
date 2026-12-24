// Covers:
// - AC-22: ci_installations gains the export record columns (repo_github_id, agent_slug, status, workflow_version, pr_url, pr_number, branch, post_as, triggers, fail_on, agent_version, error, last_synced_at), all nullable
// - AC-22: a ci_installations row that existed before migration 0019 survives with the new columns NULL
// - AC-35: agent_runs gains the CI ingest columns (ci_installation_id, ci_repo, ci_repo_github_id, external_pr_number, actions_run_id, actions_run_attempt, actions_job_url, commit_sha, runner_version, verdict), all nullable
// - AC-35: local agent_runs that existed before the migration survive with the new columns NULL and many local runs with NULL keys coexist
// - AC-44: a run attempt is stored at most once per (workspace, repo GitHub id, Actions run id, attempt); a different attempt is allowed
// - AC-86: ci_seen_runs exists, is unique on (workspace, repo GitHub id, Actions run id, attempt) and keeps a different attempt
// - AC-86: deleting the workspace cascades its ci_seen_runs rows
// - SR-1: agent_runs has the index agent_runs_ci_installation_idx on (ci_installation_id)
// - AC-50: deleting a ci_installations row sets agent_runs.ci_installation_id to NULL and keeps the run
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { dockerAvailable } from './helpers/pg.js';

const MIGRATIONS = fileURLToPath(new URL('../src/db/migrations', import.meta.url));
const hasDocker = await dockerAvailable();

/**
 * Migration 0019 (CI ingest: agent_runs CI columns, ci_installations export columns, ci_seen_runs)
 * is applied to a database that already holds local runs and an installation created before it.
 */
describe.skipIf(!hasDocker)('migration 0019: CI ingest columns and seen runs', () => {
  let container: StartedPostgreSqlContainer;
  let sql: postgres.Sql;
  const before = mkdtempSync(join(tmpdir(), 'ci-ingest-migrations-'));

  let workspaceId: string;
  let prId: string;
  let agentId: string;
  let installationId: string;
  let localRun1: string;
  let localRun2: string;
  let installationBefore: Record<string, unknown>;
  let runsBefore: unknown[];

  async function insertLocalRun(): Promise<string> {
    const [row] = await sql`INSERT INTO agent_runs (workspace_id, agent_id, pr_id, provider, model, status)
      VALUES (${workspaceId}, ${agentId}, ${prId}, 'openai', 'm', 'done') RETURNING id`;
    return row!.id as string;
  }

  async function insertCiRun(
    ws: string,
    repoGithubId: number,
    actionsRunId: number,
    attempt: number,
    installation: string | null = null,
  ): Promise<string> {
    const [row] = await sql`INSERT INTO agent_runs
      (workspace_id, agent_id, pr_id, provider, model, status, source,
       ci_installation_id, ci_repo_github_id, actions_run_id, actions_run_attempt)
      VALUES (${ws}, ${agentId}, ${prId}, 'openai', 'm', 'done', 'ci',
       ${installation}, ${repoGithubId}, ${actionsRunId}, ${attempt}) RETURNING id`;
    return row!.id as string;
  }

  async function insertSeen(ws: string, repoGithubId: number, runId: number, attempt: number): Promise<void> {
    await sql`INSERT INTO ci_seen_runs (workspace_id, repo_github_id, actions_run_id, actions_run_attempt, conclusion, reason)
      VALUES (${ws}, ${repoGithubId}, ${runId}, ${attempt}, 'success', 'no result')`;
  }

  beforeAll(async () => {
    container = await new PostgreSqlContainer('pgvector/pgvector:pg16').start();
    sql = postgres(container.getConnectionUri(), { max: 1 });
    await sql`CREATE EXTENSION IF NOT EXISTS vector`;
    // A copy of the migrations whose journal stops before 0019.
    cpSync(MIGRATIONS, before, { recursive: true });
    const journalPath = join(before, 'meta', '_journal.json');
    const journal = JSON.parse(readFileSync(journalPath, 'utf8')) as { entries: { idx: number }[] };
    journal.entries = journal.entries.filter((e) => e.idx < 19);
    writeFileSync(journalPath, JSON.stringify(journal));
    await migrate(drizzle(sql), { migrationsFolder: before });

    const [w] = await sql`INSERT INTO workspaces (name) VALUES ('w') RETURNING id`;
    workspaceId = w!.id;
    const [a] = await sql`INSERT INTO agents (workspace_id, name, provider, model, system_prompt)
      VALUES (${workspaceId}, 'Agent One', 'openai', 'm', 'prompt') RETURNING id`;
    agentId = a!.id;
    const [r] = await sql`INSERT INTO repos (workspace_id, owner, name, full_name)
      VALUES (${workspaceId}, 'o', 'n', 'o/n') RETURNING id`;
    const [pr] = await sql`INSERT INTO pull_requests (workspace_id, repo_id, number, title, author, branch, base, head_sha)
      VALUES (${workspaceId}, ${r!.id}, 1, 'PR', 'me', 'b', 'main', 'abc') RETURNING id`;
    prId = pr!.id;
    const [inst] = await sql`INSERT INTO ci_installations (agent_id, repo, target_type)
      VALUES (${agentId}, 'o/n', 'gha') RETURNING id`;
    installationId = inst!.id;

    localRun1 = await insertLocalRun();
    localRun2 = await insertLocalRun();

    [installationBefore] = await sql`SELECT id, agent_id, repo, target_type, installed_at FROM ci_installations`;
    runsBefore = await sql`SELECT id, agent_id, pr_id, provider, model, status, source, ran_at FROM agent_runs ORDER BY id`;
    await migrate(drizzle(sql), { migrationsFolder: MIGRATIONS });
  }, 120_000);

  afterAll(async () => {
    await sql?.end({ timeout: 5 });
    await container?.stop();
    rmSync(before, { recursive: true, force: true });
  });

  async function columns(table: string, names: string[]) {
    const rows = await sql`SELECT column_name, is_nullable, data_type FROM information_schema.columns
      WHERE table_name = ${table} AND column_name IN ${sql(names)} ORDER BY column_name`;
    return rows.map((c) => [c.column_name, c.is_nullable, c.data_type]);
  }

  it('AC-22: ci_installations has the export columns, all nullable, with the right types', async () => {
    const got = await columns('ci_installations', [
      'repo_github_id', 'agent_slug', 'status', 'workflow_version', 'pr_url', 'pr_number', 'branch',
      'post_as', 'triggers', 'fail_on', 'agent_version', 'error', 'last_synced_at',
    ]);
    expect(got).toEqual([
      ['agent_slug', 'YES', 'text'],
      ['agent_version', 'YES', 'integer'],
      ['branch', 'YES', 'text'],
      ['error', 'YES', 'text'],
      ['fail_on', 'YES', 'text'],
      ['last_synced_at', 'YES', 'timestamp with time zone'],
      ['post_as', 'YES', 'text'],
      ['pr_number', 'YES', 'integer'],
      ['pr_url', 'YES', 'text'],
      ['repo_github_id', 'YES', 'bigint'],
      ['status', 'YES', 'text'],
      ['triggers', 'YES', 'jsonb'],
      ['workflow_version', 'YES', 'integer'],
    ]);
  });

  it('AC-22: an installation from before the migration survives with the new columns NULL', async () => {
    const [row] = await sql`SELECT * FROM ci_installations WHERE id = ${installationId}`;
    expect(row).toMatchObject({
      id: installationBefore.id,
      agent_id: installationBefore.agent_id,
      repo: installationBefore.repo,
      target_type: installationBefore.target_type,
      installed_at: installationBefore.installed_at,
      repo_github_id: null,
      agent_slug: null,
      status: null,
      workflow_version: null,
      pr_url: null,
      pr_number: null,
      branch: null,
      post_as: null,
      triggers: null,
      fail_on: null,
      agent_version: null,
      error: null,
      last_synced_at: null,
    });
  });

  it('AC-35: agent_runs has the CI ingest columns, all nullable, with the right types', async () => {
    const got = await columns('agent_runs', [
      'ci_installation_id', 'ci_repo', 'ci_repo_github_id', 'external_pr_number', 'actions_run_id',
      'actions_run_attempt', 'actions_job_url', 'commit_sha', 'runner_version', 'verdict',
    ]);
    expect(got).toEqual([
      ['actions_job_url', 'YES', 'text'],
      ['actions_run_attempt', 'YES', 'integer'],
      ['actions_run_id', 'YES', 'bigint'],
      ['ci_installation_id', 'YES', 'uuid'],
      ['ci_repo', 'YES', 'text'],
      ['ci_repo_github_id', 'YES', 'bigint'],
      ['commit_sha', 'YES', 'text'],
      ['external_pr_number', 'YES', 'integer'],
      ['runner_version', 'YES', 'text'],
      ['verdict', 'YES', 'text'],
    ]);
  });

  it('AC-35: local runs from before the migration survive unchanged with the CI columns NULL', async () => {
    const after = await sql`SELECT id, agent_id, pr_id, provider, model, status, source, ran_at FROM agent_runs
      WHERE id IN ${sql([localRun1, localRun2])} ORDER BY id`;
    expect(runsBefore).toHaveLength(2);
    expect(after).toEqual(runsBefore);
    const rows = await sql`SELECT ci_installation_id, ci_repo, ci_repo_github_id, external_pr_number, actions_run_id,
      actions_run_attempt, actions_job_url, commit_sha, runner_version, verdict FROM agent_runs WHERE id = ${localRun1}`;
    expect(rows[0]).toEqual({
      ci_installation_id: null, ci_repo: null, ci_repo_github_id: null, external_pr_number: null,
      actions_run_id: null, actions_run_attempt: null, actions_job_url: null, commit_sha: null,
      runner_version: null, verdict: null,
    });
  });

  it('AC-35: many local runs with NULL CI keys coexist under the unique index', async () => {
    await insertLocalRun();
    await insertLocalRun();
    await insertLocalRun();
    const [count] = await sql`SELECT count(*)::int AS n FROM agent_runs
      WHERE workspace_id = ${workspaceId} AND actions_run_id IS NULL`;
    expect(count!.n).toBeGreaterThanOrEqual(5);
    const idx = await sql`SELECT indexdef FROM pg_indexes WHERE tablename = 'agent_runs' AND indexname = 'agent_runs_ci_run_uq'`;
    expect(idx).toHaveLength(1);
    expect(idx[0]!.indexdef).toContain('UNIQUE');
    expect(idx[0]!.indexdef).toContain('(workspace_id, ci_repo_github_id, actions_run_id, actions_run_attempt)');
  });

  it('AC-44: the same (workspace, repo GitHub id, Actions run id, attempt) cannot be stored twice', async () => {
    await insertCiRun(workspaceId, 1001, 5001, 1);
    await expect(insertCiRun(workspaceId, 1001, 5001, 1)).rejects.toMatchObject({ code: '23505' });
  });

  it('AC-44: a different attempt, run id, repository or workspace is a different key', async () => {
    await insertCiRun(workspaceId, 1002, 5002, 1);
    await expect(insertCiRun(workspaceId, 1002, 5002, 2)).resolves.toEqual(expect.any(String));
    await expect(insertCiRun(workspaceId, 1002, 5003, 1)).resolves.toEqual(expect.any(String));
    await expect(insertCiRun(workspaceId, 1003, 5002, 1)).resolves.toEqual(expect.any(String));
    const [w2] = await sql`INSERT INTO workspaces (name) VALUES ('w-other') RETURNING id`;
    await expect(insertCiRun(w2!.id, 1002, 5002, 1)).resolves.toEqual(expect.any(String));
  });

  it('AC-86: ci_seen_runs has the expected columns and is unique on the first four', async () => {
    const got = await columns('ci_seen_runs', [
      'workspace_id', 'repo_github_id', 'actions_run_id', 'actions_run_attempt', 'conclusion', 'reason', 'seen_at',
    ]);
    expect(got).toEqual([
      ['actions_run_attempt', 'NO', 'integer'],
      ['actions_run_id', 'NO', 'bigint'],
      ['conclusion', 'YES', 'text'],
      ['reason', 'YES', 'text'],
      ['repo_github_id', 'NO', 'bigint'],
      ['seen_at', 'NO', 'timestamp with time zone'],
      ['workspace_id', 'NO', 'uuid'],
    ]);
    const idx = await sql`SELECT indexdef FROM pg_indexes WHERE tablename = 'ci_seen_runs' AND indexname = 'ci_seen_runs_uq'`;
    expect(idx).toHaveLength(1);
    expect(idx[0]!.indexdef).toContain('UNIQUE');
    expect(idx[0]!.indexdef).toContain('(workspace_id, repo_github_id, actions_run_id, actions_run_attempt)');

    await insertSeen(workspaceId, 2001, 6001, 1);
    await expect(insertSeen(workspaceId, 2001, 6001, 1)).rejects.toMatchObject({ code: '23505' });
    // A different attempt of the same run is a separate record.
    await expect(insertSeen(workspaceId, 2001, 6001, 2)).resolves.toBeUndefined();
  });

  it('AC-86: deleting the workspace cascades its ci_seen_runs rows and leaves others', async () => {
    const [w] = await sql`INSERT INTO workspaces (name) VALUES ('w-seen') RETURNING id`;
    await insertSeen(w!.id, 3001, 7001, 1);
    await insertSeen(w!.id, 3001, 7002, 1);
    const [keep] = await sql`SELECT count(*)::int AS n FROM ci_seen_runs WHERE workspace_id = ${workspaceId}`;
    expect(keep!.n).toBeGreaterThan(0);

    await sql`DELETE FROM workspaces WHERE id = ${w!.id}`;
    const [gone] = await sql`SELECT count(*)::int AS n FROM ci_seen_runs WHERE workspace_id = ${w!.id}`;
    expect(gone!.n).toBe(0);
    const [still] = await sql`SELECT count(*)::int AS n FROM ci_seen_runs WHERE workspace_id = ${workspaceId}`;
    expect(still!.n).toBe(keep!.n);
  });

  it('SR-1: agent_runs has a plain index agent_runs_ci_installation_idx on (ci_installation_id) for the FK', async () => {
    const idx = await sql`SELECT indexdef FROM pg_indexes WHERE tablename = 'agent_runs' AND indexname = 'agent_runs_ci_installation_idx'`;
    expect(idx).toHaveLength(1);
    expect(idx[0]!.indexdef).toContain('(ci_installation_id)');
    expect(idx[0]!.indexdef).not.toContain('UNIQUE');
  });

  it('AC-50: deleting a ci_installations row sets ci_installation_id of its runs to NULL and keeps them', async () => {
    const [con] = await sql`SELECT confdeltype, confrelid::regclass::text AS target FROM pg_constraint
      WHERE conrelid = 'agent_runs'::regclass AND contype = 'f'
        AND conkey = ARRAY[(SELECT attnum FROM pg_attribute WHERE attrelid = 'agent_runs'::regclass AND attname = 'ci_installation_id')]`;
    expect(con).toEqual({ confdeltype: 'n', target: 'ci_installations' });

    const runId = await insertCiRun(workspaceId, 4001, 8001, 1, installationId);
    const [linked] = await sql`SELECT ci_installation_id FROM agent_runs WHERE id = ${runId}`;
    expect(linked!.ci_installation_id).toBe(installationId);

    await sql`DELETE FROM ci_installations WHERE id = ${installationId}`;
    const [after] = await sql`SELECT ci_installation_id, actions_run_id::text AS actions_run_id FROM agent_runs WHERE id = ${runId}`;
    expect(after).toEqual({ ci_installation_id: null, actions_run_id: '8001' });
  });
});
