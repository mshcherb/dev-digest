// Drizzle store of CI installations. `ci_installations` has no workspace column: every query joins `agents`
// on `agents.workspace_id` (AC-77).
import { and, desc, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import type { Db } from '../../../db/client.js';
import * as t from '../../../db/schema.js';
import { NotFoundError } from '../../../kernel/errors.js';
import { nextWorkflowVersion, type Installation } from '../domain/installation.js';
import type { InstallationRepository, NewInstallation } from '../application/ports.js';
import { CiStoreError } from './ci-store.error.js';
import { toInsert, toInstallation } from './installation.mapper.js';

type Row = typeof t.ciInstallations.$inferSelect;

const mapRows = (rows: { row: Row }[]): Installation[] =>
  rows.flatMap(({ row }) => {
    const mapped = toInstallation(row);
    return mapped ? [mapped] : [];
  });

export class DrizzleInstallationRepository implements InstallationRepository {
  constructor(private readonly db: Db) {}

  async create(workspaceId: string, draft: NewInstallation): Promise<Installation> {
    try {
      return await this.db.transaction(async (tx) => {
        // One export at a time per repository: two parallel exports cannot read the same highest version.
        await tx.execute(
          sql`select pg_advisory_xact_lock(hashtext(${workspaceId}::text || ${String(draft.repoGithubId)}::text))`,
        );
        const [agent] = await tx
          .select({ id: t.agents.id })
          .from(t.agents)
          .where(and(eq(t.agents.id, draft.agentId), eq(t.agents.workspaceId, workspaceId)));
        if (!agent) throw new NotFoundError('Agent not found');
        const versions = await tx
          .select({ version: t.ciInstallations.workflowVersion })
          .from(t.ciInstallations)
          .innerJoin(t.agents, eq(t.agents.id, t.ciInstallations.agentId))
          .where(
            and(
              eq(t.agents.workspaceId, workspaceId),
              eq(t.ciInstallations.repoGithubId, draft.repoGithubId),
            ),
          );
        const next = nextWorkflowVersion(versions.flatMap((v) => (v.version === null ? [] : [v.version])));
        const [row] = await tx.insert(t.ciInstallations).values(toInsert(draft, next)).returning();
        const mapped = row ? toInstallation(row) : null;
        if (!mapped) throw new CiStoreError(null);
        return mapped;
      });
    } catch (err) {
      if (err instanceof NotFoundError || err instanceof CiStoreError) throw err;
      throw new CiStoreError(err);
    }
  }

  async listByAgent(workspaceId: string, agentId: string): Promise<Installation[]> {
    return this.read(and(eq(t.agents.workspaceId, workspaceId), eq(t.ciInstallations.agentId, agentId)));
  }

  async listByRepo(workspaceId: string, repo: string): Promise<Installation[]> {
    return this.read(and(eq(t.agents.workspaceId, workspaceId), eq(t.ciInstallations.repo, repo)));
  }

  async getById(workspaceId: string, id: string): Promise<Installation | null> {
    const [first] = await this.read(and(eq(t.agents.workspaceId, workspaceId), eq(t.ciInstallations.id, id)));
    return first ?? null;
  }

  async markFailed(workspaceId: string, id: string, error: string): Promise<void> {
    try {
      const owned = this.db
        .select({ id: t.agents.id })
        .from(t.agents)
        .where(eq(t.agents.workspaceId, workspaceId));
      await this.db
        .update(t.ciInstallations)
        .set({ status: 'failed', error })
        .where(and(eq(t.ciInstallations.id, id), inArray(t.ciInstallations.agentId, owned)));
    } catch (err) {
      throw new CiStoreError(err);
    }
  }

  async listPolled(workspaceId: string): Promise<Installation[]> {
    return this.read(
      and(eq(t.agents.workspaceId, workspaceId), inArray(t.ciInstallations.status, ['pr_open', 'merged'])),
    );
  }

  async markMerged(workspaceId: string, id: string, mergedAt: Date): Promise<void> {
    await this.update(workspaceId, [id], 'pr_open', { status: 'merged', mergedAt });
  }

  async markClosed(workspaceId: string, id: string): Promise<void> {
    await this.update(workspaceId, [id], 'pr_open', { status: 'closed' });
  }

  async markReplaced(workspaceId: string, ids: readonly string[]): Promise<void> {
    if (ids.length === 0) return;
    await this.update(workspaceId, ids, 'merged', { status: 'replaced' });
  }

  async listLinkable(workspaceId: string, repoGithubId: number): Promise<Installation[]> {
    return this.read(
      and(
        eq(t.agents.workspaceId, workspaceId),
        eq(t.ciInstallations.repoGithubId, repoGithubId),
        isNotNull(t.ciInstallations.mergedAt),
      ),
    );
  }

  async touchSynced(workspaceId: string, id: string, at: Date): Promise<void> {
    await this.update(workspaceId, [id], null, { lastSyncedAt: at });
  }

  /** One scoped update: only rows of the workspace's agents, optionally only from one status. */
  private async update(
    workspaceId: string,
    ids: readonly string[],
    fromStatus: string | null,
    set: Partial<typeof t.ciInstallations.$inferInsert>,
  ): Promise<void> {
    try {
      const owned = this.db
        .select({ id: t.agents.id })
        .from(t.agents)
        .where(eq(t.agents.workspaceId, workspaceId));
      await this.db
        .update(t.ciInstallations)
        .set(set)
        .where(
          and(
            inArray(t.ciInstallations.id, [...ids]),
            inArray(t.ciInstallations.agentId, owned),
            fromStatus === null ? undefined : eq(t.ciInstallations.status, fromStatus),
          ),
        );
    } catch (err) {
      throw new CiStoreError(err);
    }
  }

  private async read(where: ReturnType<typeof and>): Promise<Installation[]> {
    try {
      const rows = await this.db
        .select({ row: t.ciInstallations })
        .from(t.ciInstallations)
        .innerJoin(t.agents, eq(t.agents.id, t.ciInstallations.agentId))
        .where(where)
        .orderBy(desc(t.ciInstallations.installedAt), desc(t.ciInstallations.workflowVersion));
      return mapRows(rows);
    } catch (err) {
      throw new CiStoreError(err);
    }
  }
}
