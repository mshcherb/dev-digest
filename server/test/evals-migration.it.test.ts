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

/** Tables whose rows must be untouched by the eval migrations. */
const OTHER_TABLES = ['workspaces', 'agents', 'repos', 'pull_requests', 'reviews', 'findings'] as const;

const EXPECTATIONS = JSON.stringify([
  { file: 'src/a.ts', start_line: 1, end_line: 2, severity: null, category: null, title: null },
]);

/**
 * Migrations 0016 (drop the unused eval placeholders) and 0017 (the eval pipeline tables) are
 * applied to a database that already holds data, also rows in the two old tables.
 */
describe.skipIf(!hasDocker)('migrations 0016 and 0017: eval pipeline tables', () => {
  let container: StartedPostgreSqlContainer;
  let sql: postgres.Sql;
  const before = mkdtempSync(join(tmpdir(), 'evals-migrations-'));

  let workspaceId: string;
  let agentId: string;
  let findingId: string;
  let snapshotBefore: Record<string, unknown[]>;

  async function snapshotOthers(): Promise<Record<string, unknown[]>> {
    const out: Record<string, unknown[]> = {};
    for (const t of OTHER_TABLES) {
      out[t] = await sql.unsafe(`SELECT to_jsonb(t) AS row FROM ${t} t ORDER BY t.id`);
    }
    return out;
  }

  async function insertCase(agent: string, name: string, sourceFinding: string | null) {
    await sql`INSERT INTO eval_cases
      (workspace_id, agent_id, name, kind, state, pr_title, diff, expectations, content_hash, source_finding_id)
      VALUES (${workspaceId}, ${agent}, ${name}, 'must_find', 'confirmed', 'PR', 'diff', ${EXPECTATIONS}::jsonb, 'h', ${sourceFinding})`;
  }

  async function insertRun(agent: string, status: string) {
    const [row] = await sql`INSERT INTO eval_runs
      (workspace_id, agent_id, agent_name, agent_version, scope, status, provider, model, strategy,
       system_prompt, skills, fingerprint, dataset_version, case_count)
      VALUES (${workspaceId}, ${agent}, 'Agent', 1, 'full', ${status}, 'openai', 'm', 'single-pass',
       'prompt', '[]'::jsonb, 'fp', 'ds', 1) RETURNING id`;
    return row!.id as string;
  }

  beforeAll(async () => {
    container = await new PostgreSqlContainer('pgvector/pgvector:pg16').start();
    sql = postgres(container.getConnectionUri(), { max: 1 });
    await sql`CREATE EXTENSION IF NOT EXISTS vector`;
    // A copy of the migrations whose journal stops before 0016.
    cpSync(MIGRATIONS, before, { recursive: true });
    const journalPath = join(before, 'meta', '_journal.json');
    const journal = JSON.parse(readFileSync(journalPath, 'utf8')) as { entries: { idx: number }[] };
    journal.entries = journal.entries.filter((e) => e.idx < 16);
    writeFileSync(journalPath, JSON.stringify(journal));
    await migrate(drizzle(sql), { migrationsFolder: before });

    const [w] = await sql`INSERT INTO workspaces (name) VALUES ('w') RETURNING id`;
    workspaceId = w!.id;
    const [a] = await sql`INSERT INTO agents (workspace_id, name, provider, model, system_prompt)
      VALUES (${workspaceId}, 'Agent', 'openai', 'm', 'prompt') RETURNING id`;
    agentId = a!.id;
    const [r] = await sql`INSERT INTO repos (workspace_id, owner, name, full_name)
      VALUES (${workspaceId}, 'o', 'n', 'o/n') RETURNING id`;
    const [pr] = await sql`INSERT INTO pull_requests (workspace_id, repo_id, number, title, author, branch, base, head_sha)
      VALUES (${workspaceId}, ${r!.id}, 1, 'PR', 'me', 'b', 'main', 'abc') RETURNING id`;
    const [rev] = await sql`INSERT INTO reviews (workspace_id, pr_id, agent_id, kind)
      VALUES (${workspaceId}, ${pr!.id}, ${agentId}, 'review') RETURNING id`;
    const [f] = await sql`INSERT INTO findings
      (review_id, file, start_line, end_line, severity, category, title, rationale, confidence)
      VALUES (${rev!.id}, 'src/a.ts', 1, 2, 'warning', 'bug', 't', 'r', 0.5) RETURNING id`;
    findingId = f!.id;

    // One old case with one old run: no code ever wrote them, the migration drops them.
    const [oldCase] = await sql`INSERT INTO eval_cases (workspace_id, owner_kind, owner_id, name)
      VALUES (${workspaceId}, 'agent', ${agentId}, 'old case') RETURNING id`;
    await sql`INSERT INTO eval_runs (case_id, pass) VALUES (${oldCase!.id}, true)`;

    snapshotBefore = await snapshotOthers();
    await migrate(drizzle(sql), { migrationsFolder: MIGRATIONS });
  }, 120_000);

  afterAll(async () => {
    await sql?.end({ timeout: 5 });
    await container?.stop();
    rmSync(before, { recursive: true, force: true });
  });

  it('AC-78: the three eval tables exist, the old columns are gone and other tables are unchanged', async () => {
    // The old rows existed before the migration (guards the fixture itself).
    expect(Object.values(snapshotBefore).every((rows) => rows.length === 1)).toBe(true);

    const tables = await sql`SELECT table_name FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name LIKE 'eval\_%' ORDER BY table_name`;
    expect(tables.map((t) => t.table_name)).toEqual(['eval_cases', 'eval_run_results', 'eval_runs']);

    const columns = async (table: string) =>
      (await sql`SELECT column_name FROM information_schema.columns WHERE table_name = ${table}`).map(
        (c) => c.column_name as string,
      );
    const caseColumns = await columns('eval_cases');
    expect(caseColumns).toEqual(
      expect.arrayContaining(['agent_id', 'kind', 'state', 'expectations', 'content_hash', 'source_finding_id', 'provenance']),
    );
    expect(caseColumns).not.toContain('owner_kind');
    expect(caseColumns).not.toContain('input_diff');
    const runColumns = await columns('eval_runs');
    expect(runColumns).toEqual(
      expect.arrayContaining(['agent_id', 'status', 'fingerprint', 'dataset_version', 'system_prompt', 'skills']),
    );
    for (const old of ['case_id', 'ran_at', 'actual_output', 'citation_accuracy']) {
      expect(runColumns).not.toContain(old);
    }

    // Old rows are dropped on purpose; every other table keeps its rows byte for byte.
    const [counts] = await sql`SELECT
      (SELECT count(*) FROM eval_cases)::int AS cases, (SELECT count(*) FROM eval_runs)::int AS runs,
      (SELECT count(*) FROM eval_run_results)::int AS results`;
    expect(counts).toEqual({ cases: 0, runs: 0, results: 0 });
    expect(await snapshotOthers()).toEqual(snapshotBefore);
  });

  it('AC-31: a second running run of one agent violates the partial unique index, finished ones do not', async () => {
    const first = await insertRun(agentId, 'running');
    await expect(insertRun(agentId, 'running')).rejects.toMatchObject({
      code: '23505',
      constraint_name: 'eval_runs_agent_running_uq',
    });
    // Another agent may run at the same time.
    const [other] = await sql`INSERT INTO agents (workspace_id, name, provider, model, system_prompt)
      VALUES (${workspaceId}, 'Other', 'openai', 'm', 'p') RETURNING id`;
    await insertRun(other!.id, 'running');
    // Finished runs of the agent are unlimited, and a new one may start once the first ended.
    await insertRun(agentId, 'completed');
    await insertRun(agentId, 'failed');
    await sql`UPDATE eval_runs SET status = 'completed' WHERE id = ${first}`;
    await insertRun(agentId, 'running');
    await sql`DELETE FROM eval_runs WHERE agent_id IN (${agentId}, ${other!.id})`;
  });

  it('AC-12: a second case of one finding violates the unique index, manual cases do not', async () => {
    await insertCase(agentId, 'from finding', findingId);
    await expect(insertCase(agentId, 'again', findingId)).rejects.toMatchObject({
      code: '23505',
      constraint_name: 'eval_cases_source_finding_uq',
    });
    await insertCase(agentId, 'manual 1', null);
    await insertCase(agentId, 'manual 2', null);
    await sql`DELETE FROM eval_cases WHERE agent_id = ${agentId}`;
  });

  it('AC-22: deleting the agent removes its cases and keeps its runs and results', async () => {
    const [victim] = await sql`INSERT INTO agents (workspace_id, name, provider, model, system_prompt)
      VALUES (${workspaceId}, 'Victim', 'openai', 'm', 'p') RETURNING id`;
    await insertCase(victim!.id, 'c1', null);
    await insertCase(victim!.id, 'c2', null);
    const runId = await insertRun(victim!.id, 'completed');
    await sql`INSERT INTO eval_run_results
      (run_id, case_id, position, case_name, case_kind, content_hash, pr_title, diff, expectations)
      VALUES (${runId}, gen_random_uuid(), 0, 'c1', 'must_find', 'h', 'PR', 'diff', ${EXPECTATIONS}::jsonb)`;

    await sql`DELETE FROM agents WHERE id = ${victim!.id}`;

    const [after] = await sql`SELECT
      (SELECT count(*) FROM eval_cases WHERE agent_id = ${victim!.id})::int AS cases,
      (SELECT count(*) FROM eval_runs WHERE agent_id = ${victim!.id})::int AS runs,
      (SELECT count(*) FROM eval_run_results WHERE run_id = ${runId})::int AS results`;
    expect(after).toEqual({ cases: 0, runs: 1, results: 1 });
  });

  it('AC-21: deleting a case keeps the results of earlier runs', async () => {
    await insertCase(agentId, 'to delete', null);
    const [c] = await sql`SELECT id FROM eval_cases WHERE name = 'to delete'`;
    const runId = await insertRun(agentId, 'completed');
    await sql`INSERT INTO eval_run_results
      (run_id, case_id, position, case_name, case_kind, content_hash, pr_title, diff, expectations)
      VALUES (${runId}, ${c!.id}, 0, 'to delete', 'must_find', 'h', 'PR', 'diff', ${EXPECTATIONS}::jsonb)`;
    await sql`DELETE FROM eval_cases WHERE id = ${c!.id}`;
    const [after] = await sql`SELECT count(*)::int AS n FROM eval_run_results WHERE run_id = ${runId}`;
    expect(after!.n).toBe(1);
    // The unique pair (run, case) holds.
    await expect(
      sql`INSERT INTO eval_run_results
        (run_id, case_id, position, case_name, case_kind, content_hash, pr_title, diff, expectations)
        VALUES (${runId}, ${c!.id}, 1, 'x', 'must_find', 'h', 'PR', 'diff', ${EXPECTATIONS}::jsonb)`,
    ).rejects.toMatchObject({ code: '23505' });
  });
});
