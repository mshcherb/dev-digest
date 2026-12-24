// Covers:
// - EC-27: after migration 0018 a run of an existing agent carries that agent's name as agent_name snapshot
// - EC-27: runs whose agent is deleted or was never set keep agent_name NULL (no invented name)
// - E-1: agent_runs.agent_version and multi_agent_runs.finished_at exist and are nullable, agent_runs.agent_name too
// - E-2: agent_runs.multi_run_id is a foreign key to multi_agent_runs with ON DELETE SET NULL
// - E-3: the index agent_runs_multi_run_idx exists on agent_runs.multi_run_id
// - E-4: the migration leaves existing rows of other columns untouched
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
 * Migration 0018 (multi-agent review: multi_run_id, agent_name snapshot, agent_version, finished_at)
 * is applied to a database that already holds runs created before it.
 */
describe.skipIf(!hasDocker)('migration 0018: multi-agent run tables', () => {
  let container: StartedPostgreSqlContainer;
  let sql: postgres.Sql;
  const before = mkdtempSync(join(tmpdir(), 'multi-agent-migrations-'));

  let workspaceId: string;
  let prId: string;
  let run1: string; // agent 1, still exists
  let run2: string; // agent 2, deleted before the migration
  let run3: string; // no agent at all
  let multiRunId: string;
  let runsBefore: unknown[];

  async function insertRun(agentId: string | null): Promise<string> {
    const [row] = await sql`INSERT INTO agent_runs (workspace_id, agent_id, pr_id, provider, model, status)
      VALUES (${workspaceId}, ${agentId}, ${prId}, 'openai', 'm', 'done') RETURNING id`;
    return row!.id as string;
  }

  beforeAll(async () => {
    container = await new PostgreSqlContainer('pgvector/pgvector:pg16').start();
    sql = postgres(container.getConnectionUri(), { max: 1 });
    await sql`CREATE EXTENSION IF NOT EXISTS vector`;
    // A copy of the migrations whose journal stops before 0018.
    cpSync(MIGRATIONS, before, { recursive: true });
    const journalPath = join(before, 'meta', '_journal.json');
    const journal = JSON.parse(readFileSync(journalPath, 'utf8')) as { entries: { idx: number }[] };
    journal.entries = journal.entries.filter((e) => e.idx < 18);
    writeFileSync(journalPath, JSON.stringify(journal));
    await migrate(drizzle(sql), { migrationsFolder: before });

    const [w] = await sql`INSERT INTO workspaces (name) VALUES ('w') RETURNING id`;
    workspaceId = w!.id;
    const [a1] = await sql`INSERT INTO agents (workspace_id, name, provider, model, system_prompt)
      VALUES (${workspaceId}, 'Agent One', 'openai', 'm', 'prompt') RETURNING id`;
    const [a2] = await sql`INSERT INTO agents (workspace_id, name, provider, model, system_prompt)
      VALUES (${workspaceId}, 'Agent Two', 'openai', 'm', 'prompt') RETURNING id`;
    const [r] = await sql`INSERT INTO repos (workspace_id, owner, name, full_name)
      VALUES (${workspaceId}, 'o', 'n', 'o/n') RETURNING id`;
    const [pr] = await sql`INSERT INTO pull_requests (workspace_id, repo_id, number, title, author, branch, base, head_sha)
      VALUES (${workspaceId}, ${r!.id}, 1, 'PR', 'me', 'b', 'main', 'abc') RETURNING id`;
    prId = pr!.id;

    run1 = await insertRun(a1!.id);
    run2 = await insertRun(a2!.id);
    run3 = await insertRun(null);
    // The existing FK sets agent_id to NULL when the agent is deleted.
    await sql`DELETE FROM agents WHERE id = ${a2!.id}`;
    const [m] = await sql`INSERT INTO multi_agent_runs (workspace_id, pr_id) VALUES (${workspaceId}, ${prId}) RETURNING id`;
    multiRunId = m!.id;

    runsBefore = await sql`SELECT id, agent_id, pr_id, provider, model, status, ran_at FROM agent_runs ORDER BY id`;
    await migrate(drizzle(sql), { migrationsFolder: MIGRATIONS });
  }, 120_000);

  afterAll(async () => {
    await sql?.end({ timeout: 5 });
    await container?.stop();
    rmSync(before, { recursive: true, force: true });
  });

  async function agentName(runId: string): Promise<string | null> {
    const [row] = await sql`SELECT agent_name FROM agent_runs WHERE id = ${runId}`;
    return row!.agent_name as string | null;
  }

  it('EC-27: a run of an existing agent is backfilled with the current agent name', async () => {
    expect(await agentName(run1)).toBe('Agent One');
  });

  it('EC-27: runs of a deleted agent and runs without an agent keep agent_name NULL', async () => {
    // Guards the fixture: agent 2 really was deleted, so its run has no agent.
    const [r2] = await sql`SELECT agent_id FROM agent_runs WHERE id = ${run2}`;
    expect(r2!.agent_id).toBeNull();
    expect(await agentName(run2)).toBeNull();
    expect(await agentName(run3)).toBeNull();
  });

  it('E-1: agent_name, agent_version and finished_at exist and are nullable with the right types', async () => {
    const cols = await sql`SELECT table_name, column_name, is_nullable, data_type FROM information_schema.columns
      WHERE (table_name = 'agent_runs' AND column_name IN ('agent_name', 'agent_version', 'multi_run_id'))
         OR (table_name = 'multi_agent_runs' AND column_name = 'finished_at')
      ORDER BY table_name, column_name`;
    expect(cols.map((c) => [c.table_name, c.column_name, c.is_nullable, c.data_type])).toEqual([
      ['agent_runs', 'agent_name', 'YES', 'text'],
      ['agent_runs', 'agent_version', 'YES', 'integer'],
      ['agent_runs', 'multi_run_id', 'YES', 'uuid'],
      ['multi_agent_runs', 'finished_at', 'YES', 'timestamp with time zone'],
    ]);
    // New columns start empty for existing rows (except the backfilled name).
    const [row] = await sql`SELECT agent_version, multi_run_id FROM agent_runs WHERE id = ${run1}`;
    expect(row).toEqual({ agent_version: null, multi_run_id: null });
    const [m] = await sql`SELECT finished_at FROM multi_agent_runs WHERE id = ${multiRunId}`;
    expect(m!.finished_at).toBeNull();
  });

  it('E-2: deleting the multi-agent run sets multi_run_id of its runs to NULL and keeps the runs', async () => {
    const [con] = await sql`SELECT confdeltype, confrelid::regclass::text AS target FROM pg_constraint
      WHERE conrelid = 'agent_runs'::regclass AND contype = 'f'
        AND conkey = ARRAY[(SELECT attnum FROM pg_attribute WHERE attrelid = 'agent_runs'::regclass AND attname = 'multi_run_id')]`;
    expect(con).toEqual({ confdeltype: 'n', target: 'multi_agent_runs' });

    await sql`UPDATE agent_runs SET multi_run_id = ${multiRunId} WHERE id = ${run1}`;
    const [linked] = await sql`SELECT multi_run_id FROM agent_runs WHERE id = ${run1}`;
    expect(linked!.multi_run_id).toBe(multiRunId);

    await sql`DELETE FROM multi_agent_runs WHERE id = ${multiRunId}`;
    const [after] = await sql`SELECT multi_run_id, agent_name FROM agent_runs WHERE id = ${run1}`;
    expect(after).toEqual({ multi_run_id: null, agent_name: 'Agent One' });

    // A run cannot point at a multi-agent run that does not exist.
    await expect(
      sql`UPDATE agent_runs SET multi_run_id = gen_random_uuid() WHERE id = ${run1}`,
    ).rejects.toMatchObject({ code: '23503' });
  });

  it('E-3: the index agent_runs_multi_run_idx covers agent_runs.multi_run_id', async () => {
    const rows = await sql`SELECT indexdef FROM pg_indexes
      WHERE tablename = 'agent_runs' AND indexname = 'agent_runs_multi_run_idx'`;
    expect(rows).toHaveLength(1);
    expect(rows[0]!.indexdef).toContain('(multi_run_id)');
  });

  it('E-4: the migration leaves the other columns of existing runs byte for byte unchanged', async () => {
    const after = await sql`SELECT id, agent_id, pr_id, provider, model, status, ran_at FROM agent_runs ORDER BY id`;
    expect(runsBefore).toHaveLength(3);
    expect(after).toEqual(runsBefore);
  });
});
