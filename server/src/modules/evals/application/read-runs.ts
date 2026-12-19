import { NotFoundError } from '../../../kernel/errors.js';
import { newerFullRun, type RunStatus } from '../domain/run-status.js';
import type { AgentReader, EvalReadModel, RunDetail, RunSummary, RunView } from './ports.js';

export const RUN_LIST_LIMIT = 50;
export const USABLE_RUN_LIMIT = 30;

export interface AgentRunList {
  /** Newest 50 runs of any status or scope. */
  runs: RunSummary[];
  /** Newest 30 usable runs: tiles use the first two, the trend all. */
  usable: RunSummary[];
  /** A newer full run that is running or failed (AC-65); null otherwise. */
  newerFull: { id: string; status: RunStatus } | null;
}

/**
 * An agent that was deleted still has its runs (AC-71). An id that is no agent of the workspace and
 * has no run there is a 404 (NFR-07); an existing agent without runs gets empty lists. The agent is
 * only looked up when there are no runs.
 */
export class ListAgentRuns {
  constructor(private readonly deps: { reads: EvalReadModel; agents: AgentReader }) {}

  async execute(workspaceId: string, agentId: string): Promise<AgentRunList> {
    const { reads } = this.deps;
    const [runs, usable, newest] = await Promise.all([
      reads.runs(workspaceId, agentId, RUN_LIST_LIMIT),
      reads.usableRuns(workspaceId, agentId, USABLE_RUN_LIMIT),
      reads.newestFullRun(workspaceId, agentId),
    ]);
    if (runs.length === 0 && !(await this.deps.agents.find(workspaceId, agentId))) {
      throw new NotFoundError('Agent not found');
    }
    return { runs, usable, newerFull: newerFullRun(newest) };
  }
}

export class GetRun {
  constructor(private readonly deps: { reads: EvalReadModel }) {}

  /** `progress` never reads the diffs, PR texts, system prompt or skill texts (AC-48 polling). */
  async execute(workspaceId: string, runId: string, view: RunView = 'full'): Promise<RunDetail> {
    const detail = await this.deps.reads.runDetail(workspaceId, runId, view);
    if (!detail) throw new NotFoundError('Eval run not found');
    return detail;
  }
}
