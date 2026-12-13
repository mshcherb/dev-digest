import { and, asc, eq, inArray } from 'drizzle-orm';
import type { Db } from '../../../db/client.js';
import * as t from '../../../db/schema.js';
import type { ContextAttachmentRepository } from '../application/ports.js';
import { AttachmentStoreError } from './attachment-store.error.js';

/** Every read and write carries the workspace; lists come back ordered by (position, path). */
export class DrizzleContextAttachmentRepository implements ContextAttachmentRepository {
  constructor(private readonly db: Db) {}

  async listForAgent(workspaceId: string, agentId: string, repoId: string): Promise<string[]> {
    const rows = await this.db
      .select({ path: t.agentContextDocuments.path })
      .from(t.agentContextDocuments)
      .where(
        and(
          eq(t.agentContextDocuments.workspaceId, workspaceId),
          eq(t.agentContextDocuments.agentId, agentId),
          eq(t.agentContextDocuments.repoId, repoId),
        ),
      )
      .orderBy(asc(t.agentContextDocuments.position), asc(t.agentContextDocuments.path));
    return rows.map((r) => r.path);
  }

  async listForSkill(workspaceId: string, skillId: string, repoId: string): Promise<string[]> {
    return (await this.listForSkills(workspaceId, [skillId], repoId)).get(skillId) ?? [];
  }

  async listForSkills(
    workspaceId: string,
    skillIds: string[],
    repoId: string,
  ): Promise<Map<string, string[]>> {
    const out = new Map<string, string[]>();
    if (skillIds.length === 0) return out;
    const rows = await this.db
      .select({ skillId: t.skillContextDocuments.skillId, path: t.skillContextDocuments.path })
      .from(t.skillContextDocuments)
      .where(
        and(
          eq(t.skillContextDocuments.workspaceId, workspaceId),
          eq(t.skillContextDocuments.repoId, repoId),
          inArray(t.skillContextDocuments.skillId, skillIds),
        ),
      )
      .orderBy(asc(t.skillContextDocuments.position), asc(t.skillContextDocuments.path));
    for (const row of rows) {
      const list = out.get(row.skillId) ?? [];
      list.push(row.path);
      out.set(row.skillId, list);
    }
    return out;
  }

  async replaceForAgent(
    workspaceId: string,
    agentId: string,
    repoId: string,
    paths: readonly string[],
  ): Promise<boolean> {
    try {
      return await this.db.transaction(async (tx) => {
        // Lock the owner first: two overlapping replaces must not interleave delete + insert.
        const locked = await tx
          .select({ id: t.agents.id })
          .from(t.agents)
          .where(and(eq(t.agents.id, agentId), eq(t.agents.workspaceId, workspaceId)))
          .for('update');
        if (locked.length === 0) return false;
        await tx
          .delete(t.agentContextDocuments)
          .where(
            and(
              eq(t.agentContextDocuments.workspaceId, workspaceId),
              eq(t.agentContextDocuments.agentId, agentId),
              eq(t.agentContextDocuments.repoId, repoId),
            ),
          );
        if (paths.length > 0) {
          await tx
            .insert(t.agentContextDocuments)
            .values(paths.map((path, position) => ({ workspaceId, agentId, repoId, path, position })));
        }
        return true;
      });
    } catch (err) {
      throw new AttachmentStoreError(err);
    }
  }

  async replaceForSkill(
    workspaceId: string,
    skillId: string,
    repoId: string,
    paths: readonly string[],
  ): Promise<boolean> {
    try {
      return await this.db.transaction(async (tx) => {
        const locked = await tx
          .select({ id: t.skills.id })
          .from(t.skills)
          .where(and(eq(t.skills.id, skillId), eq(t.skills.workspaceId, workspaceId)))
          .for('update');
        if (locked.length === 0) return false;
        await tx
          .delete(t.skillContextDocuments)
          .where(
            and(
              eq(t.skillContextDocuments.workspaceId, workspaceId),
              eq(t.skillContextDocuments.skillId, skillId),
              eq(t.skillContextDocuments.repoId, repoId),
            ),
          );
        if (paths.length > 0) {
          await tx
            .insert(t.skillContextDocuments)
            .values(paths.map((path, position) => ({ workspaceId, skillId, repoId, path, position })));
        }
        return true;
      });
    } catch (err) {
      throw new AttachmentStoreError(err);
    }
  }
}
