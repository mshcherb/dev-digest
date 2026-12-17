import { and, asc, desc, eq, inArray, ne, sql } from 'drizzle-orm';
import type { Db } from '../../../db/client.js';
import * as t from '../../../db/schema.js';
import type { LatestResult } from '../domain/case-status.js';
import type { ComparedResult } from '../domain/comparison.js';
import type { RunStatus } from '../domain/run-status.js';
import type {
  CaseListItem,
  ComparisonSide,
  DashboardAgent,
  EvalReadModel,
  RunDetail,
  RunSummary,
  RunView,
} from '../application/ports.js';
import { EvalStoreError } from './eval-store.error.js';
import { parseExpectations, parseProvenance } from './eval.mapper.js';
import { parseSkills, toCaseView, toRunSummary } from './eval-read.mapper.js';

const USABLE = ['completed', 'completed_with_errors'] as const;

/**
 * Columns of a run summary: the counters and metrics, never `system_prompt` or `skills`. `agentExists`
 * comes from a left join on `agents` in the same workspace; `done` counts results that left `pending`.
 */
const summary = {
  id: t.evalRuns.id,
  agentId: t.evalRuns.agentId,
  agentName: t.evalRuns.agentName,
  agentVersion: t.evalRuns.agentVersion,
  fingerprint: t.evalRuns.fingerprint,
  scope: t.evalRuns.scope,
  status: t.evalRuns.status,
  failReason: t.evalRuns.failReason,
  provider: t.evalRuns.provider,
  model: t.evalRuns.model,
  strategy: t.evalRuns.strategy,
  datasetVersion: t.evalRuns.datasetVersion,
  caseCount: t.evalRuns.caseCount,
  tp: t.evalRuns.tp,
  mustFindTotal: t.evalRuns.mustFindTotal,
  fp: t.evalRuns.fp,
  kept: t.evalRuns.kept,
  dropped: t.evalRuns.dropped,
  duplicates: t.evalRuns.duplicates,
  unlabelled: t.evalRuns.unlabelled,
  passed: t.evalRuns.passed,
  scored: t.evalRuns.scored,
  errors: t.evalRuns.errors,
  recall: t.evalRuns.recall,
  precision: t.evalRuns.precision,
  grounding: t.evalRuns.grounding,
  tokensIn: t.evalRuns.tokensIn,
  tokensOut: t.evalRuns.tokensOut,
  costUsd: t.evalRuns.costUsd,
  costComplete: t.evalRuns.costComplete,
  durationMs: t.evalRuns.durationMs,
  startedAt: t.evalRuns.startedAt,
  finishedAt: t.evalRuns.finishedAt,
  agentExists: sql<boolean>`${t.agents.id} is not null`,
  done: sql<number>`(select count(*)::int from ${t.evalRunResults} where ${t.evalRunResults.runId} = ${t.evalRuns.id} and ${t.evalRunResults.status} <> 'pending')`,
};

/** Result columns shared by both views. */
const resultBase = {
  caseId: t.evalRunResults.caseId,
  position: t.evalRunResults.position,
  caseName: t.evalRunResults.caseName,
  caseKind: t.evalRunResults.caseKind,
  contentHash: t.evalRunResults.contentHash,
  expectations: t.evalRunResults.expectations,
  status: t.evalRunResults.status,
  errorReason: t.evalRunResults.errorReason,
  passed: t.evalRunResults.passed,
  expected: t.evalRunResults.expected,
  got: t.evalRunResults.got,
  outcomes: t.evalRunResults.outcomes,
  kept: t.evalRunResults.kept,
  dropped: t.evalRunResults.dropped,
  durationMs: t.evalRunResults.durationMs,
  tokensIn: t.evalRunResults.tokensIn,
  tokensOut: t.evalRunResults.tokensOut,
  costUsd: t.evalRunResults.costUsd,
};
/** Only the `full` view reads the frozen input. */
const resultFrozenInput = {
  prNumber: t.evalRunResults.prNumber,
  prTitle: t.evalRunResults.prTitle,
  prAuthor: t.evalRunResults.prAuthor,
  prBody: t.evalRunResults.prBody,
  diff: t.evalRunResults.diff,
};

const newestFirst = [desc(t.evalRuns.startedAt), desc(t.evalRuns.id)] as const;

/** Read side of runs and cases. A failed query is an `EvalStoreError` without parameters (NFR-08). */
export class DrizzleEvalReadModel implements EvalReadModel {
  constructor(private readonly db: Db) {}

  private runSummaries() {
    return this.db
      .select(summary)
      .from(t.evalRuns)
      .leftJoin(t.agents, and(eq(t.agents.id, t.evalRuns.agentId), eq(t.agents.workspaceId, t.evalRuns.workspaceId)));
  }

  async caseList(workspaceId: string, agentId: string): Promise<CaseListItem[]> {
    return guard(async () => {
      const rows = await this.db
        .select({
          id: t.evalCases.id,
          agentId: t.evalCases.agentId,
          name: t.evalCases.name,
          kind: t.evalCases.kind,
          state: t.evalCases.state,
          note: t.evalCases.note,
          prNumber: t.evalCases.prNumber,
          prTitle: t.evalCases.prTitle,
          prAuthor: t.evalCases.prAuthor,
          expectations: t.evalCases.expectations,
          provenance: t.evalCases.provenance,
          contentHash: t.evalCases.contentHash,
          createdAt: t.evalCases.createdAt,
          updatedAt: t.evalCases.updatedAt,
        })
        .from(t.evalCases)
        .where(and(eq(t.evalCases.workspaceId, workspaceId), eq(t.evalCases.agentId, agentId)))
        .orderBy(asc(t.evalCases.createdAt), asc(t.evalCases.id));
      return rows.map((r) => ({ ...r, expectations: parseExpectations(r.expectations), provenance: parseProvenance(r.provenance) }));
    });
  }

  async latestResults(workspaceId: string, agentId: string): Promise<Map<string, LatestResult>> {
    return guard(async () => {
      const rows = await this.db
        .selectDistinctOn([t.evalRunResults.caseId], {
          caseId: t.evalRunResults.caseId,
          runId: t.evalRunResults.runId,
          status: t.evalRunResults.status,
          errorReason: t.evalRunResults.errorReason,
          passed: t.evalRunResults.passed,
          expected: t.evalRunResults.expected,
          got: t.evalRunResults.got,
          contentHash: t.evalRunResults.contentHash,
          startedAt: t.evalRuns.startedAt,
        })
        .from(t.evalRunResults)
        .innerJoin(t.evalRuns, eq(t.evalRuns.id, t.evalRunResults.runId))
        .where(
          and(
            eq(t.evalRuns.workspaceId, workspaceId),
            eq(t.evalRuns.agentId, agentId),
            ne(t.evalRuns.status, 'running'),
            ne(t.evalRunResults.status, 'pending'),
            inArray(
              t.evalRunResults.caseId,
              this.db
                .select({ id: t.evalCases.id })
                .from(t.evalCases)
                .where(and(eq(t.evalCases.workspaceId, workspaceId), eq(t.evalCases.agentId, agentId))),
            ),
          ),
        )
        .orderBy(t.evalRunResults.caseId, ...newestFirst);
      const out = new Map<string, LatestResult>();
      for (const r of rows) {
        // `pending` was filtered out above; narrow for the type.
        if (r.status === 'pending') continue;
        out.set(r.caseId, {
          runId: r.runId,
          status: r.status,
          errorReason: r.errorReason,
          passed: r.passed,
          expected: r.expected,
          got: r.got,
          contentHash: r.contentHash,
          startedAt: r.startedAt,
        });
      }
      return out;
    });
  }

  async runs(workspaceId: string, agentId: string, limit: number): Promise<RunSummary[]> {
    return guard(async () => {
      const rows = await this.runSummaries()
        .where(and(eq(t.evalRuns.workspaceId, workspaceId), eq(t.evalRuns.agentId, agentId)))
        .orderBy(...newestFirst)
        .limit(limit);
      return rows.map(toRunSummary);
    });
  }

  async usableRuns(workspaceId: string, agentId: string, limit: number): Promise<RunSummary[]> {
    return guard(async () => {
      const rows = await this.runSummaries()
        .where(
          and(
            eq(t.evalRuns.workspaceId, workspaceId),
            eq(t.evalRuns.agentId, agentId),
            eq(t.evalRuns.scope, 'full'),
            inArray(t.evalRuns.status, [...USABLE]),
          ),
        )
        .orderBy(...newestFirst)
        .limit(limit);
      return rows.map(toRunSummary);
    });
  }

  async newestFullRun(workspaceId: string, agentId: string): Promise<{ id: string; status: RunStatus } | null> {
    return guard(async () => {
      const [row] = await this.db
        .select({ id: t.evalRuns.id, status: t.evalRuns.status })
        .from(t.evalRuns)
        .where(and(eq(t.evalRuns.workspaceId, workspaceId), eq(t.evalRuns.agentId, agentId), eq(t.evalRuns.scope, 'full')))
        .orderBy(...newestFirst)
        .limit(1);
      return row ?? null;
    });
  }

  async run(workspaceId: string, runId: string): Promise<RunSummary | null> {
    return guard(async () => {
      const [row] = await this.runSummaries().where(and(eq(t.evalRuns.workspaceId, workspaceId), eq(t.evalRuns.id, runId)));
      return row ? toRunSummary(row) : null;
    });
  }

  async runDetail(workspaceId: string, runId: string, view: RunView): Promise<RunDetail | null> {
    return guard(async () => {
      const run = await this.run(workspaceId, runId);
      if (!run) return null;
      const where = eq(t.evalRunResults.runId, runId);
      const order = asc(t.evalRunResults.position);
      let snapshot: RunDetail['snapshot'] = null;
      let rows;
      if (view === 'full') {
        rows = await this.db.select({ ...resultBase, ...resultFrozenInput }).from(t.evalRunResults).where(where).orderBy(order);
        const [config] = await this.db
          .select({ systemPrompt: t.evalRuns.systemPrompt, skills: t.evalRuns.skills })
          .from(t.evalRuns)
          .where(and(eq(t.evalRuns.id, runId), eq(t.evalRuns.workspaceId, workspaceId)));
        if (config) snapshot = { systemPrompt: config.systemPrompt, skills: parseSkills(config.skills) };
      } else {
        rows = await this.db.select(resultBase).from(t.evalRunResults).where(where).orderBy(order);
      }
      return { run, snapshot, cases: rows.map((r) => toCaseView(r, view)) };
    });
  }

  async comparisonSide(workspaceId: string, runId: string): Promise<ComparisonSide | null> {
    return guard(async () => {
      const run = await this.run(workspaceId, runId);
      if (!run) return null;
      const [config] = await this.db
        .select({ systemPrompt: t.evalRuns.systemPrompt, skills: t.evalRuns.skills })
        .from(t.evalRuns)
        .where(and(eq(t.evalRuns.id, runId), eq(t.evalRuns.workspaceId, workspaceId)));
      if (!config) return null;
      // Counts only: finding texts, diffs and expectations stay in the database.
      const rows = await this.db
        .select({
          caseId: t.evalRunResults.caseId,
          contentHash: t.evalRunResults.contentHash,
          kind: t.evalRunResults.caseKind,
          status: t.evalRunResults.status,
          passed: t.evalRunResults.passed,
          expected: t.evalRunResults.expected,
          matched: t.evalRunResults.matched,
          violated: t.evalRunResults.violated,
          duplicates: t.evalRunResults.duplicates,
          unlabelled: t.evalRunResults.unlabelled,
          keptCount: sql<number>`jsonb_array_length(${t.evalRunResults.kept})::int`,
          droppedCount: sql<number>`jsonb_array_length(${t.evalRunResults.dropped})::int`,
          tokensIn: t.evalRunResults.tokensIn,
          tokensOut: t.evalRunResults.tokensOut,
          costUsd: t.evalRunResults.costUsd,
        })
        .from(t.evalRunResults)
        .where(eq(t.evalRunResults.runId, runId))
        .orderBy(asc(t.evalRunResults.position));
      const results: ComparedResult[] = rows.map((r) => ({
        caseId: r.caseId,
        contentHash: r.contentHash,
        kind: r.kind,
        status: r.status,
        score:
          r.status === 'scored'
            ? {
                outcomes: [],
                labels: [],
                expectedCount: r.expected ?? 0,
                matched: r.matched,
                violated: r.violated,
                duplicates: r.duplicates,
                unlabelled: r.unlabelled,
                keptCount: r.keptCount,
                droppedCount: r.droppedCount,
                passed: r.passed === true,
              }
            : null,
        tokensIn: r.tokensIn,
        tokensOut: r.tokensOut,
        costUsd: r.costUsd,
      }));
      return {
        run,
        config: {
          provider: run.provider,
          model: run.model,
          strategy: run.strategy,
          systemPrompt: config.systemPrompt,
          skills: parseSkills(config.skills).map((s) => ({ id: s.id, name: s.name, text: s.text })),
        },
        results,
      };
    });
  }

  async dashboardAgents(workspaceId: string): Promise<DashboardAgent[]> {
    return guard(() =>
      this.db
        .select({ id: t.agents.id, name: t.agents.name, provider: t.agents.provider, model: t.agents.model })
        .from(t.agents)
        .where(eq(t.agents.workspaceId, workspaceId))
        .orderBy(asc(t.agents.name), asc(t.agents.id)),
    );
  }

  async latestUsableByAgent(workspaceId: string): Promise<Map<string, RunSummary>> {
    return guard(async () => {
      // One row per agent: the newest usable run id, then its summary.
      const ids = await this.db
        .selectDistinctOn([t.evalRuns.agentId], { id: t.evalRuns.id })
        .from(t.evalRuns)
        .where(and(eq(t.evalRuns.workspaceId, workspaceId), eq(t.evalRuns.scope, 'full'), inArray(t.evalRuns.status, [...USABLE])))
        .orderBy(t.evalRuns.agentId, ...newestFirst);
      if (ids.length === 0) return new Map();
      const rows = await this.runSummaries().where(
        and(eq(t.evalRuns.workspaceId, workspaceId), inArray(t.evalRuns.id, ids.map((r) => r.id))),
      );
      return new Map(rows.map((r) => [r.agentId, toRunSummary(r)]));
    });
  }

  async newestFullByAgent(workspaceId: string): Promise<Map<string, { id: string; status: RunStatus }>> {
    return guard(async () => {
      const rows = await this.db
        .selectDistinctOn([t.evalRuns.agentId], { agentId: t.evalRuns.agentId, id: t.evalRuns.id, status: t.evalRuns.status })
        .from(t.evalRuns)
        .where(and(eq(t.evalRuns.workspaceId, workspaceId), eq(t.evalRuns.scope, 'full')))
        .orderBy(t.evalRuns.agentId, ...newestFirst);
      return new Map(rows.map((r) => [r.agentId, { id: r.id, status: r.status }]));
    });
  }

  async recentRuns(workspaceId: string, limit: number): Promise<RunSummary[]> {
    return guard(async () => {
      const rows = await this.runSummaries()
        .where(eq(t.evalRuns.workspaceId, workspaceId))
        .orderBy(...newestFirst)
        .limit(limit);
      return rows.map(toRunSummary);
    });
  }
}

/** Any failure becomes an `EvalStoreError`: Drizzle's own error carries the statement parameters. */
async function guard<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    throw err instanceof EvalStoreError ? err : new EvalStoreError(err);
  }
}
