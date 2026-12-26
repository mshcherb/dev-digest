import type { MultiAgentRunReader } from './ports.js';

/** Pointer to the newest multi-agent run of the workspace, or null. */
export class GetLatestMultiAgentRun {
  constructor(private readonly deps: { reader: MultiAgentRunReader }) {}

  execute({ workspaceId }: { workspaceId: string }): Promise<{ id: string; prId: string; prNumber: number } | null> {
    return this.deps.reader.latest(workspaceId);
  }
}
