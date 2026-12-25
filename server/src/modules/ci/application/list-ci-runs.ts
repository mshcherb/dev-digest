import { NotFoundError, ValidationError } from '../../../kernel/errors.js';
import { decodeCiRunCursor, encodeCiRunCursor } from '../domain/ci-run-cursor.js';
import type { CiRunStatus } from '../domain/ci-run-status.js';
import type { AgentSource, CiRunRow, CiRunsReadModel } from './ports.js';

export interface ListCiRunsInput {
  since?: Date;
  agentId?: string;
  repo?: string;
  status?: CiRunStatus;
  cursor?: string;
}

/** One page of CI runs, newest first (AC-53, AC-54, AC-55, AC-80, AC-107). */
export class ListCiRuns {
  constructor(private readonly deps: { agents: AgentSource; runs: CiRunsReadModel }) {}

  async execute(workspaceId: string, input: ListCiRunsInput): Promise<{ rows: CiRunRow[]; nextCursor: string | null }> {
    const cursor = input.cursor === undefined ? undefined : decodeCiRunCursor(input.cursor);
    if (cursor === null) throw new ValidationError('Invalid cursor');
    // An agent of another workspace is not found, as on every agent route (AC-77).
    if (input.agentId && !(await this.deps.agents.get(workspaceId, input.agentId))) throw new NotFoundError('Agent not found');
    const page = await this.deps.runs.list(workspaceId, {
      ...(input.since ? { since: input.since } : {}),
      ...(input.agentId ? { agentId: input.agentId } : {}),
      ...(input.repo ? { repo: input.repo } : {}),
      ...(input.status ? { status: input.status } : {}),
      ...(cursor ? { cursor } : {}),
    });
    return { rows: page.rows, nextCursor: page.next ? encodeCiRunCursor(page.next) : null };
  }
}
