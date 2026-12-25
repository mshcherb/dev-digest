/**
 * The CI installation store against a real Postgres (Testcontainers): workflow versions per repository, serialized
 * parallel creates, workspace scope through the owning agent, and the guards on legacy or odd rows
 * (AC-22, AC-77, AC-97, AC-65, AC-69, AC-104).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { dockerAvailable, startPg, type PgFixture } from './helpers/pg.js';
import { seedWorkspaces } from './helpers/evals-harness.js';
import * as t from '../src/db/schema.js';
import { DrizzleInstallationRepository } from '../src/modules/ci/infrastructure/drizzle-installation.repository.js';
import type { NewInstallation } from '../src/modules/ci/application/ports.js';

const d = (await dockerAvailable()) ? describe : describe.skip;

const draft = (agentId: string, over: Partial<NewInstallation> = {}): NewInstallation => ({
  agentId,
  repo: 'acme/api',
  repoGithubId: 4242,
  agentSlug: 'reviewer',
  status: 'pr_open',
  prUrl: 'https://github.com/acme/api/pull/9',
  prNumber: 9,
  branch: 'devdigest/ci',
  postAs: 'github_review',
  triggers: ['opened', 'synchronize'],
  failOn: 'critical',
  agentVersion: 2,
  error: null,
  ...over,
});

d('DrizzleInstallationRepository (integration)', () => {
  let pg: PgFixture;
  let repo: DrizzleInstallationRepository;
  let ws1: string;
  let ws2: string;
  let agent1: string;
  let agent2: string;
  let foreignAgent: string;

  async function newAgent(workspaceId: string, name: string): Promise<string> {
    const [a] = await pg.handle.db
      .insert(t.agents)
      .values({ workspaceId, name, provider: 'openrouter', model: 'm', systemPrompt: 'p' })
      .returning();
    return a!.id;
  }

  beforeAll(async () => {
    pg = await startPg();
    repo = new DrizzleInstallationRepository(pg.handle.db);
    ({ ws1, ws2 } = await seedWorkspaces(pg));
    agent1 = await newAgent(ws1, 'one');
    agent2 = await newAgent(ws1, 'two');
    foreignAgent = await newAgent(ws2, 'foreign');
  }, 180_000);

  afterAll(async () => {
    await pg?.stop();
  });

  it('AC-22: the first export to a repository is version 1, the next 2, another repository starts at 1', async () => {
    const first = await repo.create(ws1, draft(agent1, { repoGithubId: 1001, repo: 'acme/v' }));
    const second = await repo.create(ws1, draft(agent2, { repoGithubId: 1001, repo: 'acme/v', agentSlug: 'two' }));
    const other = await repo.create(ws1, draft(agent1, { repoGithubId: 1002, repo: 'acme/w' }));
    // versions count per repository, across agents
    expect([first.workflowVersion, second.workflowVersion, other.workflowVersion]).toEqual([1, 2, 1]);
  });

  it('AC-22: the stored row keeps every field of the export', async () => {
    const saved = await repo.create(ws1, draft(agent1, { repoGithubId: 1003, repo: 'acme/f', triggers: ['reopened'], postAs: 'none', failOn: 'any' }));
    const read = await repo.getById(ws1, saved.id);
    // all fields round trip, status pr_open and target gha
    expect(read).toMatchObject({
      agentId: agent1,
      repo: 'acme/f',
      repoGithubId: 1003,
      targetType: 'gha',
      status: 'pr_open',
      workflowVersion: 1,
      agentSlug: 'reviewer',
      prUrl: 'https://github.com/acme/api/pull/9',
      prNumber: 9,
      branch: 'devdigest/ci',
      postAs: 'none',
      triggers: ['reopened'],
      failOn: 'any',
      agentVersion: 2,
      error: null,
    });
  });

  it('AC-22: two overlapping creates for one repository get versions 1 and 2, never the same', async () => {
    const gid = 2001;
    const queuedLocks = async (): Promise<number> => {
      const [row] = await pg.handle.sql`select count(*)::int as n from pg_locks where locktype = 'advisory' and not granted`;
      return row!.n as number;
    };
    // hold the repository lock in a test transaction, queue both creates behind it, then release
    let release!: () => void;
    const held = new Promise<void>((r) => (release = r));
    let locked!: () => void;
    const lockTaken = new Promise<void>((r) => (locked = r));
    const holder = pg.handle.sql.begin(async (tx) => {
      await tx`select pg_advisory_xact_lock(hashtext(${ws1}::text || ${String(gid)}::text))`;
      locked();
      await held;
    });
    await lockTaken;
    const a = repo.create(ws1, draft(agent1, { repoGithubId: gid, repo: 'acme/race' }));
    const b = repo.create(ws1, draft(agent2, { repoGithubId: gid, repo: 'acme/race', agentSlug: 'two' }));
    for (let i = 0; i < 200 && (await queuedLocks()) < 2; i++) await new Promise((r) => setTimeout(r, 25));
    // both writers are waiting on the lock: the overlap is real
    expect(await queuedLocks()).toBe(2);
    release();
    await holder;
    const versions = (await Promise.all([a, b])).map((i) => i.workflowVersion).sort();
    // the versions are distinct: 1 and 2
    expect(versions).toEqual([1, 2]);
  });

  it('AC-77: another workspace sees no installation and cannot create or fail one', async () => {
    const saved = await repo.create(ws1, draft(agent1, { repoGithubId: 3001, repo: 'acme/scope' }));
    // reads in the other workspace come back empty
    expect({
      byAgent: await repo.listByAgent(ws2, agent1),
      byRepo: await repo.listByRepo(ws2, 'acme/scope'),
      byId: await repo.getById(ws2, saved.id),
    }).toEqual({ byAgent: [], byRepo: [], byId: null });
    // an agent of another workspace is not found when creating
    await expect(repo.create(ws1, draft(foreignAgent, { repoGithubId: 3001 }))).rejects.toMatchObject({ code: 'not_found' });
    await repo.markFailed(ws2, saved.id, 'hijack');
    // markFailed from the other workspace changes nothing
    expect((await repo.getById(ws1, saved.id))?.status).toBe('pr_open');
  });

  it('AC-97: markFailed sets status failed and the error text', async () => {
    const saved = await repo.create(ws1, draft(agent1, { repoGithubId: 4001, repo: 'acme/fail' }));
    await repo.markFailed(ws1, saved.id, 'PR call failed');
    // the row is failed and keeps the text
    expect(await repo.getById(ws1, saved.id)).toMatchObject({ status: 'failed', error: 'PR call failed' });
  });

  it('AC-69: lists are newest first', async () => {
    await repo.create(ws1, draft(agent2, { repoGithubId: 5001, repo: 'acme/order', agentSlug: 'a' }));
    await repo.create(ws1, draft(agent2, { repoGithubId: 5001, repo: 'acme/order', agentSlug: 'b' }));
    const list = await repo.listByAgent(ws1, agent2);
    const mine = list.filter((i) => i.repo === 'acme/order');
    // the later export (version 2) comes first
    expect(mine.map((i) => i.workflowVersion)).toEqual([2, 1]);
  });

  it('AC-65: rows made before the CI export, or with odd triggers, are left out of the lists', async () => {
    await pg.handle.db.insert(t.ciInstallations).values({ agentId: agent1, repo: 'acme/legacy', targetType: 'gha' });
    const [odd] = await pg.handle.db
      .insert(t.ciInstallations)
      .values({
        agentId: agent1,
        repo: 'acme/legacy',
        targetType: 'gha',
        repoGithubId: 6001,
        agentSlug: 's',
        status: 'merged',
        workflowVersion: 1,
        branch: 'devdigest/ci',
        postAs: 'none',
        triggers: { not: 'a list' },
        failOn: 'never',
        agentVersion: 1,
      })
      .returning();
    // a legacy row and a row with a broken triggers value are both skipped instead of breaking the list
    expect(await repo.listByRepo(ws1, 'acme/legacy')).toEqual([]);
    await pg.handle.db.delete(t.ciInstallations).where(eq(t.ciInstallations.id, odd!.id));
  });

  it('AC-104: nothing in the store changes when the agent fail-on changes', async () => {
    const saved = await repo.create(ws1, draft(agent1, { repoGithubId: 7001, repo: 'acme/failon', failOn: 'critical' }));
    await pg.handle.db.update(t.agents).set({ ciFailOn: 'never' }).where(eq(t.agents.id, agent1));
    // the installation keeps the fail-on value it was exported with
    expect((await repo.getById(ws1, saved.id))?.failOn).toBe('critical');
  });
  it('AC-35: listPolled returns pr_open and merged rows, never failed, closed or replaced', async () => {
    const gid = 8001;
    const mk = (slug: string) => repo.create(ws1, draft(agent1, { repoGithubId: gid, repo: 'acme/poll', agentSlug: slug }));
    const open = await mk('open');
    const merged = await mk('merged');
    const failed = await mk('failed');
    const closed = await mk('closed');
    const replaced = await mk('replaced');
    await repo.markMerged(ws1, merged.id, new Date('2026-12-20T10:00:00Z'));
    await repo.markFailed(ws1, failed.id, 'x');
    await repo.markClosed(ws1, closed.id);
    await repo.markMerged(ws1, replaced.id, new Date('2026-12-19T10:00:00Z'));
    await repo.markReplaced(ws1, [replaced.id]);
    const polled = (await repo.listPolled(ws1)).filter((i) => i.repo === 'acme/poll');
    // only the open and the merged installation are polled
    expect(polled.map((i) => i.id).sort()).toEqual([open.id, merged.id].sort());
    // another workspace polls nothing of it
    expect((await repo.listPolled(ws2)).filter((i) => i.repo === 'acme/poll')).toEqual([]);
  });

  it('AC-27: markMerged stores merged_at, markReplaced only touches merged rows, other workspaces change nothing', async () => {
    const a = await repo.create(ws1, draft(agent1, { repoGithubId: 8002, repo: 'acme/m' }));
    const b = await repo.create(ws1, draft(agent2, { repoGithubId: 8002, repo: 'acme/m', agentSlug: 'two' }));
    await repo.markMerged(ws2, a.id, new Date('2026-12-20T10:00:00Z'));
    // a foreign workspace cannot merge it
    expect((await repo.getById(ws1, a.id))?.status).toBe('pr_open');
    await repo.markMerged(ws1, a.id, new Date('2026-12-20T10:00:00Z'));
    await repo.markReplaced(ws1, [a.id, b.id]);
    // a is merged then replaced, b was pr_open and stays so
    expect((await repo.getById(ws1, a.id))?.status).toBe('replaced');
    expect((await repo.getById(ws1, a.id))?.mergedAt?.toISOString()).toBe('2026-12-20T10:00:00.000Z');
    expect((await repo.getById(ws1, b.id))?.status).toBe('pr_open');
  });

  it('AC-47: markClosed moves only pr_open rows to closed; a merged row is untouched', async () => {
    const a = await repo.create(ws1, draft(agent1, { repoGithubId: 8003, repo: 'acme/c' }));
    const b = await repo.create(ws1, draft(agent2, { repoGithubId: 8003, repo: 'acme/c', agentSlug: 'two' }));
    await repo.markMerged(ws1, b.id, new Date('2026-12-21T10:00:00Z'));
    await repo.markClosed(ws1, a.id);
    await repo.markClosed(ws1, b.id);
    // a closed, b stays merged
    expect([(await repo.getById(ws1, a.id))?.status, (await repo.getById(ws1, b.id))?.status]).toEqual(['closed', 'merged']);
  });

  it('AC-50: listLinkable returns rows with a merge time in any status, for the repository only', async () => {
    const a = await repo.create(ws1, draft(agent1, { repoGithubId: 8004, repo: 'acme/l' }));
    const b = await repo.create(ws1, draft(agent2, { repoGithubId: 8004, repo: 'acme/l', agentSlug: 'two' }));
    await repo.create(ws1, draft(agent1, { repoGithubId: 8004, repo: 'acme/l', agentSlug: 'never-merged' }));
    await repo.create(ws1, draft(agent1, { repoGithubId: 8005, repo: 'acme/other' }));
    await repo.markMerged(ws1, a.id, new Date('2026-12-20T10:00:00Z'));
    await repo.markMerged(ws1, b.id, new Date('2026-12-21T10:00:00Z'));
    await repo.markReplaced(ws1, [a.id]);
    const linkable = await repo.listLinkable(ws1, 8004);
    // the replaced row stays linkable; the never merged row is not
    expect(linkable.map((i) => i.id).sort()).toEqual([a.id, b.id].sort());
    expect(await repo.listLinkable(ws2, 8004)).toEqual([]);
  });

  it('AC-35: touchSynced sets last_synced_at', async () => {
    const a = await repo.create(ws1, draft(agent1, { repoGithubId: 8006, repo: 'acme/t' }));
    await repo.touchSynced(ws1, a.id, new Date('2026-12-25T12:00:00Z'));
    // the stored time is the one passed in
    expect((await repo.getById(ws1, a.id))?.lastSyncedAt?.toISOString()).toBe('2026-12-25T12:00:00.000Z');
  });
});
