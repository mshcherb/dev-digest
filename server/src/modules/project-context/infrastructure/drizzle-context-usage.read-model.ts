import { and, eq } from 'drizzle-orm';
import type { Db } from '../../../db/client.js';
import * as t from '../../../db/schema.js';
import type { ContextUsageReader, DocumentUsage } from '../application/ports.js';

/**
 * Same rule as the effective documents of an agent: M = distinct enabled skills
 * of the workspace attaching the path; N = distinct agents attaching it directly
 * or through a linked AND enabled skill that attaches it (each agent once).
 */
export class DrizzleContextUsageReadModel implements ContextUsageReader {
  constructor(private readonly db: Db) {}

  async usage(workspaceId: string, repoId: string): Promise<Map<string, DocumentUsage>> {
    const [skillRows, directRows, viaSkillRows] = await Promise.all([
      this.db
        .select({ path: t.skillContextDocuments.path, skillId: t.skillContextDocuments.skillId })
        .from(t.skillContextDocuments)
        .innerJoin(t.skills, eq(t.skills.id, t.skillContextDocuments.skillId))
        .where(
          and(
            eq(t.skillContextDocuments.workspaceId, workspaceId),
            eq(t.skillContextDocuments.repoId, repoId),
            eq(t.skills.workspaceId, workspaceId),
            eq(t.skills.enabled, true),
          ),
        ),
      this.db
        .select({ path: t.agentContextDocuments.path, agentId: t.agentContextDocuments.agentId })
        .from(t.agentContextDocuments)
        .innerJoin(t.agents, eq(t.agents.id, t.agentContextDocuments.agentId))
        .where(
          and(
            eq(t.agentContextDocuments.workspaceId, workspaceId),
            eq(t.agentContextDocuments.repoId, repoId),
            eq(t.agents.workspaceId, workspaceId),
          ),
        ),
      this.db
        .select({ path: t.skillContextDocuments.path, agentId: t.agentSkills.agentId })
        .from(t.skillContextDocuments)
        .innerJoin(t.skills, eq(t.skills.id, t.skillContextDocuments.skillId))
        .innerJoin(t.agentSkills, eq(t.agentSkills.skillId, t.skills.id))
        .innerJoin(t.agents, eq(t.agents.id, t.agentSkills.agentId))
        .where(
          and(
            eq(t.skillContextDocuments.workspaceId, workspaceId),
            eq(t.skillContextDocuments.repoId, repoId),
            eq(t.skills.workspaceId, workspaceId),
            eq(t.skills.enabled, true),
            eq(t.agents.workspaceId, workspaceId),
          ),
        ),
    ]);

    const skillsByPath = new Map<string, Set<string>>();
    for (const r of skillRows) add(skillsByPath, r.path, r.skillId);
    const agentsByPath = new Map<string, Set<string>>();
    for (const r of [...directRows, ...viaSkillRows]) add(agentsByPath, r.path, r.agentId);

    const out = new Map<string, DocumentUsage>();
    for (const path of new Set([...skillsByPath.keys(), ...agentsByPath.keys()])) {
      out.set(path, {
        agents: agentsByPath.get(path)?.size ?? 0,
        skills: skillsByPath.get(path)?.size ?? 0,
      });
    }
    return out;
  }
}

function add(map: Map<string, Set<string>>, key: string, value: string): void {
  const set = map.get(key) ?? new Set<string>();
  set.add(value);
  map.set(key, set);
}
