import type { FastifyInstance, FastifyPluginAsync } from 'fastify';
import type { Db } from '../../db/client.js';
import { GetAgentContext, SetAgentContext } from './application/agent-context.js';
import { CollectRunContext, type RunContext } from './application/collect-run-context.js';
import {
  CollectWorkspaceDocuments,
  type WorkspaceDocuments,
} from './application/collect-workspace-documents.js';
import { GetProjectDocument } from './application/get-document.js';
import { ListProjectDocuments } from './application/list-documents.js';
import type {
  AgentLookup,
  CloneLocator,
  RepoLookup,
  SkillOwnership,
  TokenCounter,
} from './application/ports.js';
import { RescanProjectDocuments } from './application/rescan-documents.js';
import { GetSkillContext, SetSkillContext } from './application/skill-context.js';
import projectContextRoutes, { type ProjectContextUseCases } from './http/routes.js';
import { CachedDocumentTokens } from './infrastructure/cached-document-tokens.js';
import { DrizzleContextAttachmentRepository } from './infrastructure/drizzle-context-attachments.repository.js';
import { DrizzleContextUsageReadModel } from './infrastructure/drizzle-context-usage.read-model.js';
import { FsDocumentSource } from './infrastructure/fs-document.source.js';
import { ReviewerCoreContextSerializer } from './infrastructure/reviewer-core-context.serializer.js';

/** What other modules (reviews) may ask of project-context. */
export interface ProjectContextFacade {
  /**
   * Documents attached to any enabled agent (or its enabled linked skills) of this repository,
   * agents in name order, each path once. No budget, no model.
   */
  collectForWorkspace(workspaceId: string, repoId: string): Promise<WorkspaceDocuments>;
  /** Documents of one run: own + linked enabled skills' attachments of this repository. */
  collectForRun(
    workspaceId: string,
    input: { agentId: string; repoId: string },
  ): Promise<RunContext>;
}

export interface ProjectContextModule {
  routes: FastifyPluginAsync;
  facade: ProjectContextFacade;
}

export type { WorkspaceDocuments } from './application/collect-workspace-documents.js';
export type { RunContext } from './application/collect-run-context.js';

export function createProjectContextModule(deps: {
  db: Db;
  repos: RepoLookup;
  agents: AgentLookup;
  skills: SkillOwnership;
  clones: CloneLocator;
  tokenizer: TokenCounter;
}): ProjectContextModule {
  const { repos, agents, skills, clones } = deps;
  const source = new FsDocumentSource();
  const tokens = new CachedDocumentTokens(deps.tokenizer);
  const attachments = new DrizzleContextAttachmentRepository(deps.db);
  const usage = new DrizzleContextUsageReadModel(deps.db);
  const serializer = new ReviewerCoreContextSerializer();

  const list = new ListProjectDocuments({ repos, clones, source, tokens, usage });
  const shared = { repos, clones, source, tokens, attachments };
  const getAgent = new GetAgentContext({ ...shared, agents });
  const getSkill = new GetSkillContext({ ...shared, skills, serializer });

  const useCases: ProjectContextUseCases = {
    list,
    getDocument: new GetProjectDocument({ repos, clones, source, tokens, usage }),
    rescan: new RescanProjectDocuments({ repos, clones, tokens, list }),
    getAgent,
    setAgent: new SetAgentContext({ ...shared, agents, get: getAgent }),
    getSkill,
    setSkill: new SetSkillContext({ ...shared, skills, get: getSkill }),
  };
  const collect = new CollectRunContext({
    repos,
    clones,
    agents,
    attachments,
    source,
    tokens: deps.tokenizer,
  });

  const collectWorkspace = new CollectWorkspaceDocuments({
    repos,
    clones,
    agents,
    attachments,
    source,
  });

  return {
    routes: async (app: FastifyInstance) => projectContextRoutes(app, useCases),
    facade: {
      collectForWorkspace: (workspaceId, repoId) =>
        collectWorkspace.execute({ workspaceId, repoId }),
      collectForRun: (workspaceId, input) => collect.execute({ workspaceId, ...input }),
    },
  };
}
