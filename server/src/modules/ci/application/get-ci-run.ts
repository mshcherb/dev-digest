import { NotFoundError } from '../../../kernel/errors.js';
import type { CiRunDetailRow, CiRunsReadModel } from './ports.js';

/** One CI run with its findings, dependencies and digest status (AC-59). A foreign or unknown id is a 404 (AC-77). */
export class GetCiRun {
  constructor(private readonly deps: { runs: CiRunsReadModel }) {}

  async execute(workspaceId: string, id: string): Promise<CiRunDetailRow> {
    const run = await this.deps.runs.detail(workspaceId, id);
    if (!run) throw new NotFoundError('CI run not found');
    return run;
  }
}
