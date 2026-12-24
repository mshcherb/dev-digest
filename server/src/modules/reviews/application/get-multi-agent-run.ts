import { NotFoundError } from '../../../kernel/errors.js';
import type { Clock } from '../../../kernel/ports.js';
import { buildAttribution } from '../domain/attribution.js';
import { buildFindingGroups, type GroupableFinding } from '../domain/finding-grouping.js';
import { buildLocationRows } from '../domain/location-rows.js';
import { isUuidShape } from '../domain/run-request.js';
import {
  columnStatus,
  liveDurationMs,
  multiRunStatus,
  runTotals,
} from '../domain/multi-agent-status.js';
import type { ColumnView, GroupView, MultiAgentRunView } from '../domain/multi-agent-run-view.js';
import type { MultiAgentRunReader, RunStartTracker } from './ports.js';

const NOT_FOUND = 'Multi-agent run not found';

/**
 * One multi-agent run with its columns, finding groups, location rows and totals.
 * `queued` is derived from the in-process start tracker. The tracker is read right
 * after the database, so a run that ends in between can show `queued` for one
 * 2 s re-read; the next read shows its real status.
 */
export class GetMultiAgentRun {
  constructor(
    private readonly deps: { reader: MultiAgentRunReader; tracker: RunStartTracker; clock: Clock },
  ) {}

  async execute({ workspaceId, id }: { workspaceId: string; id: string }): Promise<MultiAgentRunView> {
    if (!isUuidShape(id)) throw new NotFoundError(NOT_FOUND);
    const record = await this.deps.reader.get(workspaceId, id);
    if (!record) throw new NotFoundError(NOT_FOUND);
    const nowMs = this.deps.clock.now().getTime();

    const columns: ColumnView[] = record.runs.map((run) => {
      const startedAt = this.deps.tracker.startedAt(run.runId);
      const status = columnStatus(run.status, startedAt);
      const attribution = buildAttribution(run, record.id);
      return {
        runId: run.runId,
        agentId: run.agentId,
        agentName: attribution.agentName,
        provider: run.provider,
        model: run.model,
        status,
        verdict: run.verdict,
        score: run.score,
        summary: run.summary,
        durationMs:
          status === 'running' && startedAt !== undefined
            ? liveDurationMs(startedAt, nowMs)
            : status === 'queued'
              ? null
              : run.durationMs,
        costUsd: run.costUsd,
        error: run.error,
        tokensIn: run.tokensIn,
        tokensOut: run.tokensOut,
        agentVersion: run.agentVersion,
        attribution,
        findings: run.findings.map((fd) => ({
          id: fd.id,
          severity: fd.severity,
          category: fd.category,
          title: fd.title,
          file: fd.file,
          startLine: fd.startLine,
          endLine: fd.endLine,
          confidence: fd.confidence,
          rationale: fd.rationale,
          suggestion: fd.suggestion,
          kind: fd.kind,
          acceptedAt: fd.acceptedAt,
          dismissedAt: fd.dismissedAt,
          attribution,
        })),
      };
    });

    const groupable: GroupableFinding[] = columns.flatMap((col, runOrder) =>
      col.findings.map((fd) => ({
        id: fd.id,
        runId: col.runId,
        runOrder,
        file: fd.file,
        startLine: fd.startLine,
        endLine: fd.endLine,
        severity: fd.severity,
        category: fd.category,
        title: fd.title,
        confidence: fd.confidence,
      })),
    );
    const attributionOf = new Map(columns.map((c) => [c.runId, c.attribution]));
    const groups: GroupView[] = buildFindingGroups(groupable).map(({ members, ...group }) => ({
      ...group,
      memberIds: members.map((m) => m.id),
      agents: members.map((m) => attributionOf.get(m.runId)!),
    }));
    const rows = buildLocationRows(
      groupable,
      columns.map((c) => ({ runId: c.runId, agentId: c.agentId, agentName: c.agentName, status: c.status })),
    );

    const totals = runTotals(columns, record.ranAt.getTime(), record.finishedAt?.getTime() ?? null);
    return {
      id: record.id,
      prId: record.prId,
      prNumber: record.prNumber,
      prTitle: record.prTitle,
      ranAt: record.ranAt,
      finishedAt: record.finishedAt,
      agentCount: columns.length,
      status: multiRunStatus(columns.map((c) => c.status)),
      ...totals,
      columns,
      rows,
      groups,
    };
  }
}
