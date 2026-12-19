import { newerFullRun, type RunStatus } from '../domain/run-status.js';
import type { DashboardAgent, EvalReadModel, RunSummary } from './ports.js';

export const DASHBOARD_RUN_LIMIT = 50;

export interface DashboardEntry extends DashboardAgent {
  /** The agent's latest usable run; null = "never run". */
  latest: RunSummary | null;
  newerFull: { id: string; status: RunStatus } | null;
}

export interface Dashboard {
  agents: DashboardEntry[];
  /** The newest 50 runs of all agents, runs of deleted agents included (AC-71). */
  runs: RunSummary[];
}

export class GetDashboard {
  constructor(private readonly deps: { reads: EvalReadModel }) {}

  async execute(workspaceId: string): Promise<Dashboard> {
    const { reads } = this.deps;
    const [agents, latest, newest, runs] = await Promise.all([
      reads.dashboardAgents(workspaceId),
      reads.latestUsableByAgent(workspaceId),
      reads.newestFullByAgent(workspaceId),
      reads.recentRuns(workspaceId, DASHBOARD_RUN_LIMIT),
    ]);
    return {
      agents: agents.map((a) => ({
        ...a,
        latest: latest.get(a.id) ?? null,
        newerFull: newerFullRun(newest.get(a.id) ?? null),
      })),
      runs,
    };
  }
}
