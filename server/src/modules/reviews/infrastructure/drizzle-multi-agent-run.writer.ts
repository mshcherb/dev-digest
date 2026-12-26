import { and, eq, isNull, sql } from 'drizzle-orm';
import type { Db } from '../../../db/client.js';
import * as t from '../../../db/schema.js';
import type { MultiAgentRunWriter, RunAgentSnapshot } from '../application/ports.js';

/** No linked run is still `running`. */
const noRunningChild = sql`not exists (
  select 1 from ${t.agentRuns}
  where ${t.agentRuns.multiRunId} = ${t.multiAgentRuns.id} and ${t.agentRuns.status} = 'running'
)`;

export class DrizzleMultiAgentRunWriter implements MultiAgentRunWriter {
  constructor(private readonly db: Db) {}

  async createWithRuns(
    workspaceId: string,
    prId: string,
    agents: readonly RunAgentSnapshot[],
  ): Promise<{ multiRunId: string; runIds: string[] }> {
    return this.db.transaction(async (tx) => {
      const [parent] = await tx
        .insert(t.multiAgentRuns)
        .values({ workspaceId, prId })
        .returning({ id: t.multiAgentRuns.id });
      const multiRunId = parent!.id;
      const runIds: string[] = [];
      // One insert per run: `now()` is the same for a whole transaction, and
      // `clock_timestamp()` keeps `ran_at` in request order (column order, ties).
      for (const agent of agents) {
        const [row] = await tx
          .insert(t.agentRuns)
          .values({
            workspaceId,
            agentId: agent.id,
            prId,
            provider: agent.provider,
            model: agent.model,
            status: 'running',
            source: 'local',
            multiRunId,
            agentName: agent.name,
            agentVersion: agent.version,
            ranAt: sql`clock_timestamp()`,
          })
          .returning({ id: t.agentRuns.id });
        runIds.push(row!.id);
      }
      return { multiRunId, runIds };
    });
  }

  async markFinishedIfSettled(workspaceId: string, multiRunId: string): Promise<void> {
    await this.db
      .update(t.multiAgentRuns)
      .set({ finishedAt: sql`now()` })
      .where(
        and(
          eq(t.multiAgentRuns.id, multiRunId),
          eq(t.multiAgentRuns.workspaceId, workspaceId),
          isNull(t.multiAgentRuns.finishedAt),
          noRunningChild,
        ),
      );
  }

  async markReapedFinished(): Promise<number> {
    const rows = await this.db
      .update(t.multiAgentRuns)
      .set({ finishedAt: sql`now()` })
      .where(and(isNull(t.multiAgentRuns.finishedAt), noRunningChild))
      .returning({ id: t.multiAgentRuns.id });
    return rows.length;
  }
}
