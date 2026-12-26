import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import type { Db } from '../../../db/client.js';
import * as t from '../../../db/schema.js';
import type { MultiAgentRunHeader, MultiAgentRunReader } from '../application/ports.js';
import { toRunRecord } from './multi-agent-run.mapper.js';

export class DrizzleMultiAgentRunReader implements MultiAgentRunReader {
  constructor(private readonly db: Db) {}

  async get(workspaceId: string, id: string): Promise<MultiAgentRunHeader | null> {
    const [head] = await this.db
      .select({
        id: t.multiAgentRuns.id,
        prId: t.multiAgentRuns.prId,
        ranAt: t.multiAgentRuns.ranAt,
        finishedAt: t.multiAgentRuns.finishedAt,
        prNumber: t.pullRequests.number,
        prTitle: t.pullRequests.title,
      })
      .from(t.multiAgentRuns)
      .innerJoin(t.pullRequests, eq(t.pullRequests.id, t.multiAgentRuns.prId))
      .where(and(eq(t.multiAgentRuns.id, id), eq(t.multiAgentRuns.workspaceId, workspaceId)));
    if (!head) return null;

    const runRows = await this.db
      .select({ run: t.agentRuns, currentName: t.agents.name })
      .from(t.agentRuns)
      .leftJoin(t.agents, eq(t.agents.id, t.agentRuns.agentId))
      .where(and(eq(t.agentRuns.multiRunId, id), eq(t.agentRuns.workspaceId, workspaceId)))
      .orderBy(asc(t.agentRuns.ranAt), asc(t.agentRuns.id));
    const runIds = runRows.map((r) => r.run.id);

    // Review and findings of a run are joined by `reviews.run_id` (no FK), kind 'review' only.
    const reviews = runIds.length
      ? await this.db
          .select({
            id: t.reviews.id,
            runId: t.reviews.runId,
            verdict: t.reviews.verdict,
            score: t.reviews.score,
            summary: t.reviews.summary,
          })
          .from(t.reviews)
          .where(
            and(
              eq(t.reviews.workspaceId, workspaceId),
              eq(t.reviews.kind, 'review'),
              inArray(t.reviews.runId, runIds),
            ),
          )
          .orderBy(desc(t.reviews.createdAt), asc(t.reviews.id))
      : [];
    // Newest review wins when a run somehow has two.
    const reviewByRun = new Map<string, (typeof reviews)[number]>();
    for (const review of reviews) if (review.runId && !reviewByRun.has(review.runId)) reviewByRun.set(review.runId, review);
    const used = [...reviewByRun.values()];
    const findings = used.length
      ? await this.db
          .select()
          .from(t.findings)
          .where(inArray(t.findings.reviewId, used.map((r) => r.id)))
          .orderBy(asc(t.findings.file), asc(t.findings.startLine), asc(t.findings.id))
      : [];

    return {
      id: head.id,
      prId: head.prId,
      prNumber: head.prNumber,
      prTitle: head.prTitle,
      ranAt: head.ranAt,
      finishedAt: head.finishedAt,
      runs: runRows.map(({ run, currentName }) => {
        const review = reviewByRun.get(run.id);
        return toRunRecord(run, currentName, review, review ? findings.filter((f) => f.reviewId === review.id) : []);
      }),
    };
  }

  async latest(workspaceId: string): Promise<{ id: string; prId: string; prNumber: number } | null> {
    const [row] = await this.db
      .select({ id: t.multiAgentRuns.id, prId: t.multiAgentRuns.prId, prNumber: t.pullRequests.number })
      .from(t.multiAgentRuns)
      .innerJoin(t.pullRequests, eq(t.pullRequests.id, t.multiAgentRuns.prId))
      .where(eq(t.multiAgentRuns.workspaceId, workspaceId))
      .orderBy(desc(t.multiAgentRuns.ranAt), desc(t.multiAgentRuns.id))
      .limit(1);
    return row ?? null;
  }
}
