/** Who produced a finding or a column: the stored snapshot of one run (pure). */

export const DELETED_AGENT_NAME = 'Deleted agent';

/** Domain shape of `FindingAttribution`; the http ring maps it to the contract. */
export interface Attribution {
  runId: string;
  agentId: string | null;
  agentName: string;
  agentVersion: number | null;
  source: 'local' | 'ci';
  multiRunId: string | null;
}

/** The stored snapshot name, else the current agent name, else "Deleted agent". */
export function attributionName(
  snapshotName: string | null | undefined,
  currentName: string | null | undefined,
): string {
  if (snapshotName) return snapshotName;
  if (currentName) return currentName;
  return DELETED_AGENT_NAME;
}

export function buildAttribution(
  run: {
    runId: string;
    agentId: string | null;
    snapshotName: string | null;
    currentName: string | null;
    agentVersion: number | null;
    source: 'local' | 'ci';
  },
  multiRunId: string | null,
): Attribution {
  return {
    runId: run.runId,
    agentId: run.agentId,
    agentName: attributionName(run.snapshotName, run.currentName),
    agentVersion: run.agentVersion,
    source: run.source,
    multiRunId,
  };
}
