/** Row to record mappers of the multi-agent read side. */
import type * as t from '../../../db/schema.js';
import type { MultiAgentFindingRecord, MultiAgentRunRecord } from '../application/ports.js';

type RunRow = typeof t.agentRuns.$inferSelect;
type ReviewRow = Pick<typeof t.reviews.$inferSelect, 'verdict' | 'score' | 'summary'>;
type FindingRow = typeof t.findings.$inferSelect;

const SEVERITIES = new Set(['CRITICAL', 'WARNING', 'SUGGESTION']);

export function toFindingRecord(row: FindingRow): MultiAgentFindingRecord {
  return {
    id: row.id,
    // Stored as free text; a value outside the enum is shown as the lowest severity.
    severity: SEVERITIES.has(row.severity) ? (row.severity as MultiAgentFindingRecord['severity']) : 'SUGGESTION',
    category: row.category,
    title: row.title,
    file: row.file,
    startLine: row.startLine,
    endLine: row.endLine,
    confidence: row.confidence,
    rationale: row.rationale,
    suggestion: row.suggestion,
    kind: row.kind,
    acceptedAt: row.acceptedAt,
    dismissedAt: row.dismissedAt,
  };
}

export function toRunRecord(
  run: RunRow,
  currentName: string | null,
  review: ReviewRow | undefined,
  findings: FindingRow[],
): MultiAgentRunRecord {
  return {
    runId: run.id,
    agentId: run.agentId,
    snapshotName: run.agentName,
    currentName,
    agentVersion: run.agentVersion,
    status: run.status,
    error: run.error,
    durationMs: run.durationMs,
    tokensIn: run.tokensIn,
    tokensOut: run.tokensOut,
    costUsd: run.costUsd,
    provider: run.provider,
    model: run.model,
    source: run.source,
    verdict: review?.verdict ?? run.verdict,
    score: review?.score ?? run.score,
    summary: review?.summary ?? null,
    findings: findings.map(toFindingRecord),
  };
}
