import { and, asc, eq } from 'drizzle-orm';
import type { Db } from '../../../db/client.js';
import * as t from '../../../db/schema.js';
import type { RunSnapshotRead, RunSnapshotReader, RunSkill } from '../application/ports.js';
import { EvalStoreError } from './eval-store.error.js';
import { toDomainCase } from './eval.mapper.js';

/** How a skill is rendered into the prompt: the reviews facade `promptFormat.formatSkillBlock`. */
export type FormatSkillBlock = (skill: { name: string; type: string; description: string; body: string }) => string;

/**
 * One read model over `agents`, `agent_skills`, `skills` and `eval_cases` (AC-26): one `repeatable
 * read`, read-only transaction, so the agent, its skills and its cases come from the same moment.
 * The agent is the first statement, which fixes the snapshot; skills use the joins and order of
 * `DrizzleAgentSkillsReader.linkedSkills`, filtered to enabled ones.
 */
export class DrizzleRunSnapshotReader implements RunSnapshotReader {
  constructor(
    private readonly db: Db,
    private readonly formatSkillBlock: FormatSkillBlock,
  ) {}

  async read(workspaceId: string, agentId: string, caseId?: string): Promise<RunSnapshotRead | null> {
    try {
      return await this.db.transaction(
        async (tx) => {
          const [agent] = await tx
            .select()
            .from(t.agents)
            .where(and(eq(t.agents.id, agentId), eq(t.agents.workspaceId, workspaceId)));
          if (!agent) return null;

          const linked = await tx
            .select({
              id: t.skills.id,
              version: t.skills.version,
              name: t.skills.name,
              type: t.skills.type,
              description: t.skills.description,
              body: t.skills.body,
              enabled: t.skills.enabled,
            })
            .from(t.agentSkills)
            .innerJoin(t.agents, eq(t.agents.id, t.agentSkills.agentId))
            .innerJoin(
              t.skills,
              and(eq(t.skills.id, t.agentSkills.skillId), eq(t.skills.workspaceId, t.agents.workspaceId)),
            )
            .where(and(eq(t.agents.workspaceId, workspaceId), eq(t.agentSkills.agentId, agentId)))
            .orderBy(asc(t.agentSkills.order), asc(t.skills.name));
          const skills: RunSkill[] = linked
            .filter((s) => s.enabled)
            .map((s, order) => ({
              id: s.id,
              name: s.name,
              version: s.version,
              order,
              text: this.formatSkillBlock(s),
            }));

          const caseWhere = [eq(t.evalCases.workspaceId, workspaceId), eq(t.evalCases.agentId, agentId)];
          caseWhere.push(caseId === undefined ? eq(t.evalCases.state, 'confirmed') : eq(t.evalCases.id, caseId));
          const rows = await tx
            .select()
            .from(t.evalCases)
            .where(and(...caseWhere))
            .orderBy(asc(t.evalCases.createdAt), asc(t.evalCases.id));
          if (caseId !== undefined && rows.length === 0) return null;

          return {
            agent: {
              id: agent.id,
              name: agent.name,
              version: agent.version,
              provider: agent.provider,
              model: agent.model,
              systemPrompt: agent.systemPrompt,
              strategy: agent.strategy,
            },
            skills,
            cases: rows.map(toDomainCase),
          };
        },
        { isolationLevel: 'repeatable read', accessMode: 'read only' },
      );
    } catch (err) {
      throw new EvalStoreError(err);
    }
  }
}
