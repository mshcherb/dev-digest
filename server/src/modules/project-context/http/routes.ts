import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import {
  AgentContext,
  ContextAttachmentsInput,
  ProjectDocumentDetail,
  ProjectDocumentList,
  SkillContext,
} from '@devdigest/shared';
import { getContext } from '../../_shared/context.js';
import { IdParams } from '../../_shared/schemas.js';
import type { GetAgentContext, SetAgentContext } from '../application/agent-context.js';
import type { GetProjectDocument } from '../application/get-document.js';
import type { ListProjectDocuments } from '../application/list-documents.js';
import type { RescanProjectDocuments } from '../application/rescan-documents.js';
import type { GetSkillContext, SetSkillContext } from '../application/skill-context.js';
import {
  toAgentContextDto,
  toDetailDto,
  toListDto,
  toSkillContextDto,
} from './dto.js';
import { FileQuery, RepoQuery } from './schemas.js';

export interface ProjectContextUseCases {
  list: ListProjectDocuments;
  getDocument: GetProjectDocument;
  rescan: RescanProjectDocuments;
  getAgent: GetAgentContext;
  setAgent: SetAgentContext;
  getSkill: GetSkillContext;
  setSkill: SetSkillContext;
}

export default function projectContextRoutes(
  appBase: FastifyInstance,
  useCases: ProjectContextUseCases,
): void {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const context = (req: Parameters<typeof getContext>[1]) => getContext(app.container, req);

  app.get(
    '/repos/:id/context',
    { schema: { params: IdParams, response: { 200: ProjectDocumentList } } },
    async (req) => {
      const { workspaceId } = await context(req);
      return toListDto(await useCases.list.execute({ workspaceId, repoId: req.params.id }));
    },
  );

  app.get(
    '/repos/:id/context/file',
    {
      schema: { params: IdParams, querystring: FileQuery, response: { 200: ProjectDocumentDetail } },
    },
    async (req) => {
      const { workspaceId } = await context(req);
      return toDetailDto(
        await useCases.getDocument.execute({
          workspaceId,
          repoId: req.params.id,
          path: req.query.path,
        }),
      );
    },
  );

  app.post(
    '/repos/:id/context/reindex',
    { schema: { params: IdParams, response: { 200: ProjectDocumentList } } },
    async (req) => {
      const { workspaceId } = await context(req);
      return toListDto(await useCases.rescan.execute({ workspaceId, repoId: req.params.id }));
    },
  );

  app.get(
    '/agents/:id/context',
    {
      schema: { params: IdParams, querystring: RepoQuery, response: { 200: AgentContext } },
    },
    async (req) => {
      const { workspaceId } = await context(req);
      return toAgentContextDto(
        await useCases.getAgent.execute({
          workspaceId,
          agentId: req.params.id,
          repoId: req.query.repo_id,
        }),
      );
    },
  );

  app.put(
    '/agents/:id/context',
    {
      schema: {
        params: IdParams,
        querystring: RepoQuery,
        body: ContextAttachmentsInput,
        response: { 200: AgentContext },
      },
    },
    async (req) => {
      const { workspaceId } = await context(req);
      return toAgentContextDto(
        await useCases.setAgent.execute({
          workspaceId,
          agentId: req.params.id,
          repoId: req.query.repo_id,
          paths: req.body.paths,
        }),
      );
    },
  );

  app.get(
    '/skills/:id/context',
    {
      schema: { params: IdParams, querystring: RepoQuery, response: { 200: SkillContext } },
    },
    async (req) => {
      const { workspaceId } = await context(req);
      return toSkillContextDto(
        await useCases.getSkill.execute({
          workspaceId,
          skillId: req.params.id,
          repoId: req.query.repo_id,
        }),
      );
    },
  );

  app.put(
    '/skills/:id/context',
    {
      schema: {
        params: IdParams,
        querystring: RepoQuery,
        body: ContextAttachmentsInput,
        response: { 200: SkillContext },
      },
    },
    async (req) => {
      const { workspaceId } = await context(req);
      return toSkillContextDto(
        await useCases.setSkill.execute({
          workspaceId,
          skillId: req.params.id,
          repoId: req.query.repo_id,
          paths: req.body.paths,
        }),
      );
    },
  );
}
