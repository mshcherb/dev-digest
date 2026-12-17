import { NotFoundError } from '../../../kernel/errors.js';
import { compareRuns, orderByStart, type Comparison } from '../domain/comparison.js';
import { runNotComparable } from '../domain/errors.js';
import { isUsable } from '../domain/run-status.js';
import type { ComparisonSide, EvalReadModel, RunSummary } from './ports.js';

export interface RunComparison extends Comparison {
  /** The earlier start. */
  old: RunSummary;
  new: RunSummary;
}

export class CompareRuns {
  constructor(private readonly deps: { reads: EvalReadModel }) {}

  /** The order of the two ids does not matter: the run that started first is `old` (AC-56). */
  async execute(workspaceId: string, runIdA: string, runIdB: string): Promise<RunComparison> {
    const { reads } = this.deps;
    const [a, b] = await Promise.all([reads.run(workspaceId, runIdA), reads.run(workspaceId, runIdB)]);
    if (!a || !b) throw new NotFoundError('Eval run not found');
    if (a.id === b.id || a.agentId !== b.agentId || !isUsable(a) || !isUsable(b)) throw runNotComparable();

    const [sa, sb] = await Promise.all([reads.comparisonSide(workspaceId, a.id), reads.comparisonSide(workspaceId, b.id)]);
    if (!sa || !sb) throw new NotFoundError('Eval run not found');
    const comparison = compareRuns(toCompared(sa), toCompared(sb));
    const { old, new: next } = orderByStart(a, b);
    return { ...comparison, old, new: next };
  }
}

function toCompared(side: ComparisonSide) {
  return {
    id: side.run.id,
    startedAt: side.run.startedAt,
    fingerprint: side.run.fingerprint,
    datasetVersion: side.run.datasetVersion,
    config: side.config,
    results: side.results,
  };
}
