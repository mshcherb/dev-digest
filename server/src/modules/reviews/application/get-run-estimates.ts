import { estimateFor } from '../domain/run-estimate.js';
import type { RunEstimateReader } from './ports.js';

/** How many of an agent's latest done local runs an estimate counts. */
export const ESTIMATE_RUN_LIMIT = 10;

export interface AgentEstimateView {
  agentId: string;
  estDurationMs: number;
  estCostUsd: number | null;
  runsCounted: number;
}

/** One estimate per workspace agent with at least one counted run, ordered by agent id. */
export class GetRunEstimates {
  constructor(private readonly deps: { reader: RunEstimateReader }) {}

  async execute({ workspaceId }: { workspaceId: string }): Promise<AgentEstimateView[]> {
    const rows = await this.deps.reader.lastDoneLocalRuns(workspaceId, ESTIMATE_RUN_LIMIT);
    const byAgent = new Map<string, typeof rows>();
    for (const row of rows) {
      const list = byAgent.get(row.agentId);
      if (list) list.push(row);
      else byAgent.set(row.agentId, [row]);
    }
    const out: AgentEstimateView[] = [];
    for (const [agentId, runs] of byAgent) {
      const estimate = estimateFor(runs);
      if (estimate) out.push({ agentId, ...estimate });
    }
    return out.sort((a, b) => (a.agentId < b.agentId ? -1 : a.agentId > b.agentId ? 1 : 0));
  }
}
