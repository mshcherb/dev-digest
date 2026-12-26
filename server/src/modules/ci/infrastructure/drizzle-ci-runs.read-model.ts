// Read model of the CI Runs page. It reads CI-sourced `agent_runs` rows by keyset on `(ran_at desc, id desc)`
// (index `agent_runs_workspace_ran_at_idx`), 50 rows plus one look-ahead. Severity counts come from the findings of the
// run's review when one exists; otherwise (PR not imported, AC-94) from the counts the trace log recorded.
import { and, asc, desc, eq, gte, inArray, sql, type SQL } from 'drizzle-orm';
import { CiDependencies, RunTrace } from '@devdigest/shared';
import type { Db } from '../../../db/client.js';
import * as t from '../../../db/schema.js';
import type { CiRunCursor } from '../domain/ci-run-cursor.js';
import { deriveCiRunStatus, type CiRunStatus } from '../domain/ci-run-status.js';
import { digestStatusFrom, parseSeverityCounts, type SeverityCounts } from '../domain/ci-trace-log.js';
import type { CiRunDetailRow, CiRunFindingRow, CiRunRow, CiRunsQuery, CiRunsReadModel } from '../application/ports.js';

export const CI_RUNS_PAGE_SIZE = 50;

const RAN_AT_KEY = sql<string>`to_char(${t.agentRuns.ranAt} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;

const noCounts = (): SeverityCounts => ({ critical: 0, warning: 0, suggestion: 0 });

function statusCondition(status: CiRunStatus): SQL {
  const findings = sql`coalesce(${t.agentRuns.findingsCount}, 0)`;
  if (status === 'failed') return eq(t.agentRuns.status, 'failed');
  return and(eq(t.agentRuns.status, 'done'), status === 'succeeded' ? sql`${findings} > 0` : sql`${findings} = 0`)!;
}

export class DrizzleCiRunsReadModel implements CiRunsReadModel {
  constructor(private readonly db: Db) {}

  async list(workspaceId: string, query: CiRunsQuery): Promise<{ rows: CiRunRow[]; next: CiRunCursor | null }> {
    const conditions: (SQL | undefined)[] = [
      eq(t.agentRuns.workspaceId, workspaceId),
      eq(t.agentRuns.source, 'ci'),
      inArray(t.agentRuns.status, ['done', 'failed']),
      query.since ? gte(t.agentRuns.ranAt, query.since) : undefined,
      query.agentId ? eq(t.agentRuns.agentId, query.agentId) : undefined,
      query.repo ? eq(t.agentRuns.ciRepo, query.repo) : undefined,
      query.status ? statusCondition(query.status) : undefined,
      query.cursor
        ? sql`(${t.agentRuns.ranAt}, ${t.agentRuns.id}) < (${query.cursor.ranAt}::timestamptz, ${query.cursor.id}::uuid)`
        : undefined,
    ];
    const found = await this.select(workspaceId, and(...conditions), CI_RUNS_PAGE_SIZE + 1);
    const hasMore = found.length > CI_RUNS_PAGE_SIZE;
    const page = found.slice(0, CI_RUNS_PAGE_SIZE);
    const counts = await this.countsFor(page.map((r) => r.row.id));
    const rows = page.map(({ row }) => ({ ...row, ...(counts.get(row.id) ?? noCounts()) }));
    const last = page[page.length - 1];
    return { rows, next: hasMore && last ? { ranAt: last.ranAtKey, id: last.row.id } : null };
  }

  async detail(workspaceId: string, id: string): Promise<CiRunDetailRow | null> {
    const [found] = await this.select(
      workspaceId,
      and(eq(t.agentRuns.workspaceId, workspaceId), eq(t.agentRuns.source, 'ci'), eq(t.agentRuns.id, id)),
      1,
    );
    if (!found) return null;
    const [counts, findings, extra] = await Promise.all([
      this.countsFor([id]),
      this.findingsOf(id),
      this.traceExtra(id),
    ]);
    return {
      ...found.row,
      ...(counts.get(id) ?? noCounts()),
      dependencies: extra.dependencies,
      digestStatus: extra.digestStatus,
      error: found.error,
      findings,
    };
  }

  /** Rows of `agent_runs` of one workspace with the agent name and PR title, counts still zero. */
  private async select(workspaceId: string, where: SQL | undefined, limit: number) {
    const rows = await this.db
      .select({
        run: t.agentRuns,
        ranAtKey: RAN_AT_KEY,
        currentAgentName: t.agents.name,
        prTitle: t.pullRequests.title,
      })
      .from(t.agentRuns)
      .leftJoin(t.agents, and(eq(t.agents.id, t.agentRuns.agentId), eq(t.agents.workspaceId, workspaceId)))
      .leftJoin(t.pullRequests, and(eq(t.pullRequests.id, t.agentRuns.prId), eq(t.pullRequests.workspaceId, workspaceId)))
      .where(where)
      .orderBy(desc(t.agentRuns.ranAt), desc(t.agentRuns.id))
      .limit(limit);
    return rows.map(({ run, ranAtKey, currentAgentName, prTitle }) => ({
      ranAtKey,
      error: run.error,
      row: {
        id: run.id,
        ciInstallationId: run.ciInstallationId,
        agentId: run.agentId,
        agentName: run.agentName ?? currentAgentName ?? 'Deleted agent',
        agentVersion: run.agentVersion,
        repo: run.ciRepo ?? '',
        prNumber: run.externalPrNumber,
        prId: run.prId,
        prTitle: prTitle ?? null,
        commitSha: run.commitSha ?? '',
        status: deriveCiRunStatus(run.status === 'failed' ? 'failed' : 'done', run.findingsCount),
        verdict: run.verdict,
        score: run.score,
        blockers: run.blockers,
        critical: 0,
        warning: 0,
        suggestion: 0,
        findingsCount: run.findingsCount,
        tokensIn: run.tokensIn,
        tokensOut: run.tokensOut,
        costUsd: run.costUsd,
        durationMs: run.durationMs,
        ranAt: run.ranAt,
        actionsRunId: run.actionsRunId ?? 0,
        actionsRunAttempt: run.actionsRunAttempt ?? 1,
        jobUrl: run.actionsJobUrl,
        runnerVersion: run.runnerVersion ?? '',
        model: run.model ?? '',
      } satisfies CiRunRow,
    }));
  }

  /** Severity counts per run: from the review's findings, else from the trace log. */
  private async countsFor(runIds: string[]): Promise<Map<string, SeverityCounts>> {
    const out = new Map<string, SeverityCounts>();
    if (runIds.length === 0) return out;
    const reviewed = await this.db
      .select({
        runId: t.reviews.runId,
        severity: t.findings.severity,
        n: sql<number>`count(${t.findings.id})::int`,
      })
      .from(t.reviews)
      .leftJoin(t.findings, eq(t.findings.reviewId, t.reviews.id))
      .where(and(inArray(t.reviews.runId, runIds), eq(t.reviews.kind, 'review')))
      .groupBy(t.reviews.runId, t.findings.severity);
    for (const r of reviewed) {
      if (!r.runId) continue;
      const c = out.get(r.runId) ?? noCounts();
      if (r.severity === 'CRITICAL') c.critical += r.n;
      else if (r.severity === 'WARNING') c.warning += r.n;
      else if (r.severity === 'SUGGESTION') c.suggestion += r.n;
      out.set(r.runId, c);
    }
    const unreviewed = runIds.filter((id) => !out.has(id));
    if (unreviewed.length === 0) return out;
    const traces = await this.db
      .select({ runId: t.runTraces.runId, trace: t.runTraces.trace })
      .from(t.runTraces)
      .where(inArray(t.runTraces.runId, unreviewed));
    for (const tr of traces) out.set(tr.runId, parseSeverityCounts(logOf(tr.trace)));
    return out;
  }

  private async findingsOf(runId: string): Promise<CiRunFindingRow[]> {
    const rank = sql`case ${t.findings.severity} when 'CRITICAL' then 0 when 'WARNING' then 1 else 2 end`;
    return this.db
      .select({
        id: t.findings.id,
        severity: t.findings.severity,
        category: t.findings.category,
        title: t.findings.title,
        file: t.findings.file,
        startLine: t.findings.startLine,
        endLine: t.findings.endLine,
        confidence: t.findings.confidence,
        rationale: t.findings.rationale,
        suggestion: t.findings.suggestion,
      })
      .from(t.findings)
      .innerJoin(t.reviews, eq(t.reviews.id, t.findings.reviewId))
      .where(and(eq(t.reviews.runId, runId), eq(t.reviews.kind, 'review')))
      .orderBy(asc(rank), asc(t.findings.file), asc(t.findings.startLine), asc(t.findings.id));
  }

  private async traceExtra(runId: string) {
    const [row] = await this.db.select({ trace: t.runTraces.trace }).from(t.runTraces).where(eq(t.runTraces.runId, runId));
    const parsed = row ? RunTrace.safeParse(row.trace) : null;
    const deps = parsed?.success ? CiDependencies.safeParse(parsed.data.config.dependencies) : null;
    return {
      dependencies: deps?.success ? deps.data : null,
      digestStatus: digestStatusFrom(row ? logOf(row.trace) : []),
    };
  }
}

/** The `msg` of every log line of a stored trace (an unreadable trace has none). */
function logOf(trace: unknown): string[] {
  const log = (trace as { log?: unknown } | null)?.log;
  if (!Array.isArray(log)) return [];
  return log.flatMap((l) => (typeof (l as { msg?: unknown })?.msg === 'string' ? [(l as { msg: string }).msg] : []));
}
