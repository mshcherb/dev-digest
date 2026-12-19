import { NotFoundError } from '../../../kernel/errors.js';
import { countCases, withEdit, type LatestWithEdit } from '../domain/case-status.js';
import type { AgentReader, CaseListItem, EvalReadModel } from './ports.js';

export interface AgentCaseRow extends CaseListItem {
  /** Latest result from any run that is not `running`; null = never run. */
  latest: LatestWithEdit | null;
}

export interface AgentCaseList {
  cases: AgentCaseRow[];
  /** Y of "Eval cases · X/Y passing". */
  confirmed: number;
  /** X: confirmed, latest result passed, content unchanged since (AC-66, AC-68). */
  passing: number;
}

export class ListAgentCases {
  constructor(private readonly deps: { agents: AgentReader; reads: EvalReadModel }) {}

  async execute(workspaceId: string, agentId: string): Promise<AgentCaseList> {
    const { agents, reads } = this.deps;
    if (!(await agents.find(workspaceId, agentId))) throw new NotFoundError('Agent not found');
    const [items, results] = await Promise.all([reads.caseList(workspaceId, agentId), reads.latestResults(workspaceId, agentId)]);
    const joined = items.map((c) => ({ c, result: results.get(c.id) ?? null }));
    const { confirmed, passing } = countCases(joined.map(({ c, result }) => ({ ...c, latest: result })));
    return { cases: joined.map(({ c, result }) => ({ ...c, latest: withEdit(c, result) })), confirmed, passing };
  }
}
