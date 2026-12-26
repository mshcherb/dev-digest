import { NotFoundError } from '../../../kernel/errors.js';
import { parseRepoSlug } from '../domain/helpers.js';
import type { Installation } from '../domain/installation.js';
import type { AgentSource, InstallationRepository } from './ports.js';

/** Export history of one agent, newest first (AC-65, AC-69). A foreign agent is a 404 (AC-77). */
export class ListAgentInstallations {
  constructor(private readonly deps: { agents: AgentSource; installations: InstallationRepository }) {}

  async execute(workspaceId: string, agentId: string): Promise<Installation[]> {
    if (!(await this.deps.agents.get(workspaceId, agentId))) throw new NotFoundError('Agent not found');
    return this.deps.installations.listByAgent(workspaceId, agentId);
  }
}

/** Installations of every agent on one repository (the replacement notice of AC-15). */
export class ListRepoInstallations {
  constructor(private readonly deps: { installations: InstallationRepository }) {}

  async execute(workspaceId: string, repo: string): Promise<Installation[]> {
    const { owner, name } = parseRepoSlug(repo);
    return this.deps.installations.listByRepo(workspaceId, `${owner}/${name}`);
  }
}
