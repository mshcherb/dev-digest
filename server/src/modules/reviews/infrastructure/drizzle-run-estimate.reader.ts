import { and, eq, lte, sql } from 'drizzle-orm';
import type { Db } from '../../../db/client.js';
import * as t from '../../../db/schema.js';
import type { EstimateRunRecord, RunEstimateReader } from '../application/ports.js';

export class DrizzleRunEstimateReader implements RunEstimateReader {
  constructor(private readonly db: Db) {}

  async lastDoneLocalRuns(workspaceId: string, limit: number): Promise<EstimateRunRecord[]> {
    const ranked = this.db
      .select({
        agentId: t.agentRuns.agentId,
        durationMs: t.agentRuns.durationMs,
        costUsd: t.agentRuns.costUsd,
        rn: sql<number>`row_number() over (partition by ${t.agentRuns.agentId} order by ${t.agentRuns.ranAt} desc, ${t.agentRuns.id} desc)`.as(
          'rn',
        ),
      })
      .from(t.agentRuns)
      .innerJoin(t.agents, eq(t.agents.id, t.agentRuns.agentId))
      .where(
        and(
          eq(t.agentRuns.workspaceId, workspaceId),
          eq(t.agents.workspaceId, workspaceId),
          eq(t.agentRuns.source, 'local'),
          eq(t.agentRuns.status, 'done'),
        ),
      )
      .as('ranked');
    const rows = await this.db
      .select({ agentId: ranked.agentId, durationMs: ranked.durationMs, costUsd: ranked.costUsd })
      .from(ranked)
      .where(lte(ranked.rn, limit));
    return rows.map((r) => ({ agentId: r.agentId!, durationMs: r.durationMs, costUsd: r.costUsd }));
  }
}
