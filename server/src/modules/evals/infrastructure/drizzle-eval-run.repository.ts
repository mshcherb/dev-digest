import { and, asc, eq, lt } from 'drizzle-orm';
import type { Db } from '../../../db/client.js';
import * as t from '../../../db/schema.js';
import { aggregate, type CaseOutcome } from '../domain/metrics.js';
import { nullMetrics } from '../domain/run-status.js';
import {
  RunningRunConflict,
  type CaseResultWrite,
  type ClosedRun,
  type CloseInterruptedResult,
  type EvalRunRepository,
  type NewEvalRun,
  type RunCaseSnapshot,
  type RunFinish,
  type WriteOutcome,
} from '../application/ports.js';
import { EvalStoreError } from './eval-store.error.js';
import { uniqueViolation } from './unique-violation.js';

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

const RUNNING_UQ = 'eval_runs_agent_running_uq';

/**
 * Runs and their results. `saveResult`, `finish` and `closeInterrupted` each lock the run row
 * (`SELECT … FOR UPDATE`) and check `status = 'running'` first, so a result never lands in a closed run.
 */
export class DrizzleEvalRunRepository implements EvalRunRepository {
  constructor(private readonly db: Db) {}

  async create(workspaceId: string, run: NewEvalRun, results: RunCaseSnapshot[]): Promise<string> {
    try {
      return await this.db.transaction(async (tx) => {
        const [row] = await tx
          .insert(t.evalRuns)
          .values({
            workspaceId,
            agentId: run.agentId,
            agentName: run.agentName,
            agentVersion: run.agentVersion,
            scope: run.scope,
            status: 'running',
            provider: run.provider,
            model: run.model,
            strategy: run.strategy,
            systemPrompt: run.systemPrompt,
            skills: run.skills,
            fingerprint: run.fingerprint,
            datasetVersion: run.datasetVersion,
            caseCount: run.caseCount,
            startedAt: run.startedAt,
          })
          .returning({ id: t.evalRuns.id });
        if (!row) throw new EvalStoreError(null);
        if (results.length > 0) {
          await tx.insert(t.evalRunResults).values(
            results.map((c) => ({
              runId: row.id,
              caseId: c.caseId,
              position: c.position,
              caseName: c.name,
              caseKind: c.kind,
              contentHash: c.contentHash,
              prNumber: c.prNumber,
              prTitle: c.prTitle,
              prAuthor: c.prAuthor,
              prBody: c.prBody,
              diff: c.diff,
              expectations: c.expectations,
              status: 'pending' as const,
            })),
          );
        }
        return row.id;
      });
    } catch (err) {
      if (uniqueViolation(err) === RUNNING_UQ) throw new RunningRunConflict();
      if (err instanceof EvalStoreError) throw err;
      throw new EvalStoreError(err);
    }
  }

  async findRunning(workspaceId: string, agentId: string): Promise<{ id: string } | null> {
    try {
      const [row] = await this.db
        .select({ id: t.evalRuns.id })
        .from(t.evalRuns)
        .where(
          and(eq(t.evalRuns.workspaceId, workspaceId), eq(t.evalRuns.agentId, agentId), eq(t.evalRuns.status, 'running')),
        );
      return row ?? null;
    } catch (err) {
      throw new EvalStoreError(err);
    }
  }

  async saveResult(workspaceId: string, runId: string, result: CaseResultWrite): Promise<WriteOutcome> {
    try {
      return await this.db.transaction(async (tx) => {
        if (!(await this.lockRunning(tx, workspaceId, runId))) return 'run_closed';
        const [target] = await tx
          .select({ kind: t.evalRunResults.caseKind })
          .from(t.evalRunResults)
          .where(and(eq(t.evalRunResults.runId, runId), eq(t.evalRunResults.caseId, result.caseId)));
        if (!target) throw new EvalStoreError(null);
        const s = result.score;
        // "expected N, got M" (AC-67): must_find = expectations and matched, must_not_flag = 0 and violated.
        const expected = s ? (target.kind === 'must_find' ? s.expectedCount : 0) : null;
        const got = s ? (target.kind === 'must_find' ? s.matched : s.violated) : null;
        await tx
          .update(t.evalRunResults)
          .set({
            status: result.status,
            errorReason: result.errorReason,
            passed: s ? s.passed : null,
            expected,
            got,
            outcomes: s ? s.outcomes : null,
            kept: result.kept,
            dropped: result.dropped,
            matched: s?.matched ?? 0,
            violated: s?.violated ?? 0,
            duplicates: s?.duplicates ?? 0,
            unlabelled: s?.unlabelled ?? 0,
            durationMs: result.durationMs,
            tokensIn: result.tokensIn,
            tokensOut: result.tokensOut,
            costUsd: result.costUsd,
          })
          .where(and(eq(t.evalRunResults.runId, runId), eq(t.evalRunResults.caseId, result.caseId)));
        return 'applied';
      });
    } catch (err) {
      throw err instanceof EvalStoreError ? err : new EvalStoreError(err);
    }
  }

  async finish(workspaceId: string, runId: string, end: RunFinish): Promise<WriteOutcome> {
    try {
      return await this.db.transaction(async (tx) => {
        if (!(await this.lockRunning(tx, workspaceId, runId))) return 'run_closed';
        await tx
          .update(t.evalRunResults)
          .set({ status: 'error', errorReason: 'internal' })
          .where(and(eq(t.evalRunResults.runId, runId), eq(t.evalRunResults.status, 'pending')));
        await tx.update(t.evalRuns).set(runEndColumns(end)).where(eq(t.evalRuns.id, runId));
        return 'applied';
      });
    } catch (err) {
      throw err instanceof EvalStoreError ? err : new EvalStoreError(err);
    }
  }

  async closeInterrupted(finishedAt: Date, startedBefore?: Date): Promise<CloseInterruptedResult> {
    let ids: { id: string }[];
    try {
      ids = await this.db
        .select({ id: t.evalRuns.id })
        .from(t.evalRuns)
        .where(
          startedBefore
            ? and(eq(t.evalRuns.status, 'running'), lt(t.evalRuns.startedAt, startedBefore))
            : eq(t.evalRuns.status, 'running'),
        );
    } catch (err) {
      throw new EvalStoreError(err);
    }
    const closed: ClosedRun[] = [];
    const failedRunIds: string[] = [];
    for (const { id } of ids) {
      try {
        const one = await this.db.transaction((tx) => this.closeOne(tx, id, finishedAt));
        if (one) closed.push(one);
      } catch {
        // This run stays `running` and is retried at the next start; the others must still be closed.
        failedRunIds.push(id);
      }
    }
    return { closed, failedRunIds };
  }

  /** Locks the run row of the workspace; true when it is `running`. */
  private async lockRunning(tx: Tx, workspaceId: string, runId: string): Promise<boolean> {
    const [row] = await tx
      .select({ status: t.evalRuns.status })
      .from(t.evalRuns)
      .where(and(eq(t.evalRuns.id, runId), eq(t.evalRuns.workspaceId, workspaceId)))
      .for('update');
    return row?.status === 'running';
  }

  private async closeOne(tx: Tx, runId: string, finishedAt: Date): Promise<ClosedRun | null> {
    const [run] = await tx.select().from(t.evalRuns).where(eq(t.evalRuns.id, runId)).for('update');
    if (!run || run.status !== 'running') return null;

    await tx
      .update(t.evalRunResults)
      .set({ status: 'error', errorReason: 'interrupted' })
      .where(and(eq(t.evalRunResults.runId, runId), eq(t.evalRunResults.status, 'pending')));
    const rows = await tx
      .select({
        kind: t.evalRunResults.caseKind,
        status: t.evalRunResults.status,
        tokensIn: t.evalRunResults.tokensIn,
        tokensOut: t.evalRunResults.tokensOut,
        costUsd: t.evalRunResults.costUsd,
      })
      .from(t.evalRunResults)
      .where(eq(t.evalRunResults.runId, runId))
      .orderBy(asc(t.evalRunResults.position));
    // Only tokens, cost and the status counts are read: the metrics of a failed run are `nullMetrics`.
    // A case that never ended may have been billed, so its cost stays unknown (null).
    const outcomes: CaseOutcome[] = rows.map((r) => ({
      kind: r.kind,
      status: r.status,
      score: null,
      tokensIn: r.tokensIn,
      tokensOut: r.tokensOut,
      costUsd: r.costUsd,
    }));
    const agg = aggregate(outcomes);
    const metrics = nullMetrics(outcomes);
    const durationMs = Math.max(0, finishedAt.getTime() - run.startedAt.getTime());
    await tx
      .update(t.evalRuns)
      .set(
        runEndColumns({
          status: 'failed',
          failReason: 'interrupted',
          metrics,
          tokensIn: agg.tokensIn,
          tokensOut: agg.tokensOut,
          costUsd: agg.costUsd,
          costComplete: agg.costComplete,
          durationMs,
          finishedAt,
        }),
      )
      .where(eq(t.evalRuns.id, runId));
    return {
      runId,
      workspaceId: run.workspaceId,
      agentId: run.agentId,
      scope: run.scope,
      caseCount: run.caseCount,
      scored: metrics.scored,
      errors: metrics.errors,
      tokensIn: agg.tokensIn,
      tokensOut: agg.tokensOut,
      costUsd: agg.costUsd,
      costComplete: agg.costComplete,
      durationMs,
    };
  }
}

function runEndColumns(end: RunFinish): Partial<typeof t.evalRuns.$inferInsert> {
  const m = end.metrics;
  return {
    status: end.status,
    failReason: end.failReason,
    recall: m.recall,
    precision: m.precision,
    grounding: m.grounding,
    tp: m.tp,
    mustFindTotal: m.mustFindTotal,
    fp: m.fp,
    kept: m.kept,
    dropped: m.dropped,
    duplicates: m.duplicates,
    unlabelled: m.unlabelled,
    passed: m.passed,
    scored: m.scored,
    errors: m.errors,
    tokensIn: end.tokensIn,
    tokensOut: end.tokensOut,
    costUsd: end.costUsd,
    costComplete: end.costComplete,
    durationMs: end.durationMs,
    finishedAt: end.finishedAt,
  };
}
