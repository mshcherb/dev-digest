import { z } from 'zod';
import type * as t from '../../../db/schema.js';
import type { RunMetrics } from '../domain/metrics.js';
import type { Expectation, ExpectationOutcome } from '../domain/types.js';
import type { DroppedReviewedFinding, LabelledReviewedFinding, RunCaseView, RunSkill, RunSummary, RunView } from '../application/ports.js';
import { parseExpectations } from './eval.mapper.js';

type RunRow = typeof t.evalRuns.$inferSelect;
type ResultRow = typeof t.evalRunResults.$inferSelect;

/** Columns of a run summary. Never the system prompt or the skill texts. */
export type RunSummaryRow = Pick<
  RunRow,
  | 'id' | 'agentId' | 'agentName' | 'agentVersion' | 'fingerprint' | 'scope' | 'status' | 'failReason' | 'provider' | 'model'
  | 'strategy' | 'datasetVersion' | 'caseCount' | 'tp' | 'mustFindTotal' | 'fp' | 'kept' | 'dropped' | 'duplicates'
  | 'unlabelled' | 'passed' | 'scored' | 'errors' | 'recall' | 'precision' | 'grounding' | 'tokensIn' | 'tokensOut'
  | 'costUsd' | 'costComplete' | 'durationMs' | 'startedAt' | 'finishedAt'
> & { agentExists: boolean; done: number };

export function toRunSummary(row: RunSummaryRow): RunSummary {
  const metrics: RunMetrics | null =
    row.status === 'running'
      ? null
      : {
          recall: row.recall,
          precision: row.precision,
          grounding: row.grounding,
          tp: row.tp,
          mustFindTotal: row.mustFindTotal,
          fp: row.fp,
          kept: row.kept,
          dropped: row.dropped,
          duplicates: row.duplicates,
          unlabelled: row.unlabelled,
          passed: row.passed,
          scored: row.scored,
          errors: row.errors,
          total: row.caseCount,
        };
  return {
    id: row.id,
    agentId: row.agentId,
    agentName: row.agentName,
    agentDeleted: !row.agentExists,
    agentVersion: row.agentVersion,
    fingerprint: row.fingerprint,
    scope: row.scope,
    status: row.status,
    failReason: row.failReason,
    provider: row.provider,
    model: row.model,
    strategy: row.strategy,
    datasetVersion: row.datasetVersion,
    caseCount: row.caseCount,
    metrics,
    done: row.done,
    tokensIn: row.tokensIn,
    tokensOut: row.tokensOut,
    costUsd: row.costUsd,
    costComplete: row.costComplete,
    durationMs: row.durationMs,
    startedAt: row.startedAt,
    finishedAt: row.finishedAt,
  };
}

const findingShape = {
  file: z.string(),
  startLine: z.number().int(),
  endLine: z.number().int(),
  severity: z.string(),
  category: z.string(),
  title: z.string(),
  rationale: z.string(),
  suggestion: z.string().nullable(),
  confidence: z.number(),
};
const keptSchema = z.array(
  z.object({
    ...findingShape,
    label: z.enum(['matched', 'violation', 'duplicate', 'unlabelled']),
    expectationIndex: z.number().int().nullable(),
  }),
);
const droppedSchema = z.array(z.object({ ...findingShape, reason: z.string() }));
const outcomesSchema = z.array(z.enum(['matched', 'missed', 'clean', 'violated'])).nullable();
const skillsSchema = z.array(
  z.object({ id: z.string(), name: z.string(), version: z.number().int(), order: z.number().int(), text: z.string() }),
);

export const parseSkills = (value: unknown): RunSkill[] => skillsSchema.parse(value);

/** Columns of a result in the `progress` view: no diff, no PR texts. */
export type ProgressResultRow = Pick<
  ResultRow,
  | 'caseId' | 'position' | 'caseName' | 'caseKind' | 'contentHash' | 'expectations' | 'status' | 'errorReason' | 'passed'
  | 'expected' | 'got' | 'outcomes' | 'kept' | 'dropped' | 'durationMs' | 'tokensIn' | 'tokensOut' | 'costUsd'
>;
export type FullResultRow = ProgressResultRow & Pick<ResultRow, 'prNumber' | 'prTitle' | 'prAuthor' | 'prBody' | 'diff'>;

export function toCaseView(row: ProgressResultRow | FullResultRow, view: RunView): RunCaseView {
  const expectations: Expectation[] = parseExpectations(row.expectations);
  const outcomes: ExpectationOutcome[] | null = outcomesSchema.parse(row.outcomes);
  const full = view === 'full' ? (row as FullResultRow) : null;
  return {
    caseId: row.caseId,
    name: row.caseName,
    kind: row.caseKind,
    position: row.position,
    contentHash: row.contentHash,
    pr: full ? { number: full.prNumber, title: full.prTitle, author: full.prAuthor, body: full.prBody } : null,
    diff: full ? full.diff : null,
    expectations: expectations.map((e, i) => ({ ...e, outcome: outcomes?.[i] ?? null })),
    status: row.status,
    errorReason: row.errorReason,
    passed: row.passed,
    expected: row.expected,
    got: row.got,
    kept: keptSchema.parse(row.kept),
    dropped: droppedSchema.parse(row.dropped),
    durationMs: row.durationMs,
    tokensIn: row.tokensIn,
    tokensOut: row.tokensOut,
    costUsd: row.costUsd,
  };
}
