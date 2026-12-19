import { NotFoundError } from '../../../kernel/errors.js';
import { compareRuns, orderByStart, type Comparison } from '../domain/comparison.js';
import { runNotComparable } from '../domain/errors.js';
import type { RunConfig } from '../domain/config-diff.js';
import { promoteState, type PromoteState } from '../domain/promote.js';
import { isUsable } from '../domain/run-status.js';
import type { ComparisonSide, EvalReadModel, RunSnapshotRead, RunSnapshotReader, RunSummary } from './ports.js';

export interface RunComparison extends Comparison {
  /** The earlier start. */
  old: RunSummary;
  new: RunSummary;
  /** Can the run's configuration be saved as the agent's next version (AC-88). */
  promote: { old: PromoteState; new: PromoteState };
  /** The agent's version now, what a promote must name as `expected_version`; null when it was deleted. */
  agentVersion: number | null;
}

export class CompareRuns {
  constructor(private readonly deps: { reads: EvalReadModel; snapshots: RunSnapshotReader }) {}

  /** The order of the two ids does not matter: the run that started first is `old` (AC-56). */
  async execute(workspaceId: string, runIdA: string, runIdB: string): Promise<RunComparison> {
    const { reads, snapshots } = this.deps;
    const [a, b] = await Promise.all([reads.run(workspaceId, runIdA), reads.run(workspaceId, runIdB)]);
    if (!a || !b) throw new NotFoundError('Eval run not found');
    if (a.id === b.id || a.agentId !== b.agentId || !isUsable(a) || !isUsable(b)) throw runNotComparable();

    const [sa, sb] = await Promise.all([reads.comparisonSide(workspaceId, a.id), reads.comparisonSide(workspaceId, b.id)]);
    if (!sa || !sb) throw new NotFoundError('Eval run not found');
    const comparison = compareRuns(toCompared(sa), toCompared(sb));
    const { old, new: next } = orderByStart(a, b);

    // The agent now: null when it was deleted. Read inside the workspace of the request.
    const current = await snapshots.read(workspaceId, a.agentId);
    const now = current ? currentConfig(current) : null;
    const configOf = (id: string): RunConfig => (id === sa.run.id ? sa.config : sb.config);
    return {
      ...comparison,
      old,
      new: next,
      promote: { old: promoteState(configOf(old.id), now), new: promoteState(configOf(next.id), now) },
      agentVersion: current ? current.agent.version : null,
    };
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

function currentConfig(read: RunSnapshotRead): RunConfig {
  const { agent, skills } = read;
  return {
    provider: agent.provider,
    model: agent.model,
    strategy: agent.strategy,
    systemPrompt: agent.systemPrompt,
    skills: skills.map((s) => ({ id: s.id, name: s.name, text: s.text })),
  };
}
