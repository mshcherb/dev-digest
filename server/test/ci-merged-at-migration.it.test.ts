// Covers:
// - AC-50: the migration journal has a 0020 entry (ci_merged_at), so the "before 0020" copy below is a real earlier state
// - AC-50: ci_installations gains merged_at, type timestamp with time zone, nullable
// - AC-50: a ci_installations row that existed before migration 0020 survives with merged_at NULL
// - AC-50: a timestamptz value can be written to merged_at and read back as the same instant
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

type Journal = { entries: { idx: number; tag: string }[] };
const journalOf = (dir: string) =>
  JSON.parse(readFileSync(join(dir, 'meta', '_journal.json'), 'utf8')) as Journal;

/**
 * Migration 0020 (ci_installations.merged_at) is applied to a database that already holds an
 * installation created before it.
 */
describe.skipIf(!hasDocker)('migration 0020: ci_installations.merged_at', () => {
  let container: StartedPostgreSqlContainer;
  let sql: postgres.Sql;
  const before = mkdtempSync(join(tmpdir(), 'ci-merged-at-migrations-'));

  let installationId: string;
  let installationBefore: Record<string, unknown>;

  beforeAll(async () => {
    container = await new PostgreSqlContainer('pgvector/pgvector:pg16').start();
    sql = postgres(container.getConnectionUri(), { max: 1 });
    await sql`CREATE EXTENSION IF NOT EXISTS vector`;
    // A copy of the migrations whose journal stops before 0020.
    cpSync(MIGRATIONS, before, { recursive: true });
    const journalPath = join(before, 'meta', '_journal.json');
    const journal = journalOf(before);
    journal.entries = journal.entries.filter((e) => e.idx < 20);
    writeFileSync(journalPath, JSON.stringify(journal));
    await migrate(drizzle(sql), { migrationsFolder: before });

    const [w] = await sql`INSERT INTO workspaces (name) VALUES ('w') RETURNING id`;
    const [a] = await sql`INSERT INTO agents (workspace_id, name, provider, model, system_prompt)
      VALUES (${w!.id}, 'Agent One', 'openai', 'm', 'prompt') RETURNING id`;
    const [inst] = await sql`INSERT INTO ci_installations (agent_id, repo, target_type)
      VALUES (${a!.id}, 'o/n', 'gha') RETURNING id`;
    installationId = inst!.id;
    [installationBefore] = await sql`SELECT id, agent_id, repo, target_type, installed_at, pr_number, status
      FROM ci_installations`;
    await migrate(drizzle(sql), { migrationsFolder: MIGRATIONS });
  }, 120_000);

  afterAll(async () => {
    await sql?.end({ timeout: 5 });
    await container?.stop();
    rmSync(before, { recursive: true, force: true });
  });

  it('AC-50: the journal has migration 0020 named ci_merged_at', () => {
    const entry = journalOf(MIGRATIONS).entries.find((e) => e.idx === 20);
    expect(entry?.tag).toBe('0020_ci_merged_at');
  });

  it('AC-50: ci_installations.merged_at exists, is timestamp with time zone and nullable', async () => {
    const rows = await sql`SELECT column_name, is_nullable, data_type FROM information_schema.columns
      WHERE table_name = 'ci_installations' AND column_name = 'merged_at'`;
    expect(rows.map((c) => [c.column_name, c.is_nullable, c.data_type])).toEqual([
      ['merged_at', 'YES', 'timestamp with time zone'],
    ]);
  });

  it('AC-50: an installation from before the migration survives with merged_at NULL', async () => {
    const [row] = await sql`SELECT * FROM ci_installations WHERE id = ${installationId}`;
    expect(row).toMatchObject({
      id: installationBefore.id,
      agent_id: installationBefore.agent_id,
      repo: installationBefore.repo,
      target_type: installationBefore.target_type,
      installed_at: installationBefore.installed_at,
    });
    expect(row).toHaveProperty('merged_at', null);
  });

  it('AC-50: a timestamptz value can be written to merged_at and read back as the same instant', async () => {
    await sql`UPDATE ci_installations SET merged_at = ${'2026-12-20T10:00:00Z'}::timestamptz WHERE id = ${installationId}`;
    // Compare in SQL: the driver may return timestamptz as a Date or as a string.
    const [row] = await sql`SELECT merged_at = ${'2026-12-20T10:00:00Z'}::timestamptz AS same,
      to_char(merged_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS iso
      FROM ci_installations WHERE id = ${installationId}`;
    expect(row!.same).toBe(true);
    expect(row!.iso).toBe('2026-12-20T10:00:00Z');
    await sql`UPDATE ci_installations SET merged_at = NULL WHERE id = ${installationId}`;
    const [cleared] = await sql`SELECT merged_at FROM ci_installations WHERE id = ${installationId}`;
    expect(cleared!.merged_at).toBeNull();
  });
});
