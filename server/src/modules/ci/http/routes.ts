import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { CiExport, CiFilesResponse, CiInstallation, CiRefreshResult, CiRunDetail, CiRunsPage } from '@devdigest/shared';
import { AppError } from '../../../kernel/errors.js';
import { getContext } from '../../_shared/context.js';
import { IdParams } from '../../_shared/schemas.js';
import type { ExportCi } from '../application/export-ci.js';
import type { GetCiRun } from '../application/get-ci-run.js';
import type { GenerateCiFiles } from '../application/generate-files.js';
import type { ListAgentInstallations, ListRepoInstallations } from '../application/list-installations.js';
import type { ListCiRuns } from '../application/list-ci-runs.js';
import type { RefreshCiRuns } from '../application/refresh-ci-runs.js';
import { toFileDto, toFilesDto, toInstallationDto, toRunDetailDto, toRunDto } from './dto.js';
import { ExportBody, FilesBody, RepoQuery, RunsQuery } from './schemas.js';

export interface CiUseCases {
  generate: GenerateCiFiles;
  exportCi: ExportCi;
  listAgentInstallations: ListAgentInstallations;
  listRepoInstallations: ListRepoInstallations;
  refreshCiRuns: RefreshCiRuns;
  listCiRuns: ListCiRuns;
  getCiRun: GetCiRun;
}

/** Only GitHub Actions is built (AC-14). */
function assertTarget(target: string): void {
  if (target !== 'gha') throw new AppError('ci_target_unsupported', `Export target "${target}" is not supported`);
}

export default function ciRoutes(appBase: FastifyInstance, uc: CiUseCases): void {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const workspace = async (req: Parameters<typeof getContext>[1]) => (await getContext(app.container, req)).workspaceId;

  app.post(
    '/agents/:id/ci-files',
    { schema: { params: IdParams, body: FilesBody, response: { 200: CiFilesResponse } } },
    async (req) => {
      const b = req.body;
      assertTarget(b.target);
      return toFilesDto(
        await uc.generate.execute(await workspace(req), req.params.id, {
          repo: b.repo,
          triggers: b.triggers,
          postAs: b.post_as,
          workflowOverride: b.workflow_override,
        }),
      );
    },
  );

  // `response` covers the JSON branch; the zip branch sends a Buffer, which Fastify does not serialize.
  app.post(
    '/agents/:id/export-ci',
    { schema: { params: IdParams, body: ExportBody, response: { 200: CiExport } } },
    async (req, reply) => {
      const b = req.body;
      assertTarget(b.target);
      const result = await uc.exportCi.execute(await workspace(req), req.params.id, {
        repo: b.repo,
        action: b.action,
        postAs: b.post_as,
        triggers: b.triggers,
        base: b.base,
        workflowOverride: b.workflow_override,
        confirmReplace: b.confirm_replace,
      });
      if (result.kind === 'zip') {
        return reply
          .type('application/zip')
          .header('content-disposition', `attachment; filename="${result.filename}"`)
          // The typed reply only knows the JSON shape; a Buffer is sent as it is (see test/ci-routes-smoke.test.ts).
          .send(Buffer.from(result.bytes) as never);
      }
      return { installation: toInstallationDto(result.installation), files: result.files.map(toFileDto), pr_url: result.prUrl };
    },
  );

  app.get(
    '/agents/:id/ci-installations',
    { schema: { params: IdParams, response: { 200: z.array(CiInstallation) } } },
    async (req) => (await uc.listAgentInstallations.execute(await workspace(req), req.params.id)).map(toInstallationDto),
  );

  app.get(
    '/ci/installations',
    { schema: { querystring: RepoQuery, response: { 200: z.array(CiInstallation) } } },
    async (req) => (await uc.listRepoInstallations.execute(await workspace(req), req.query.repo)).map(toInstallationDto),
  );

  // The body is optional (`nullish`: Fastify hands an absent body to the validator as null). A client that sends
  // `content-type: application/json` with no bytes would get Fastify's 400 for an empty JSON body, so the header is
  // dropped for an empty request.
  app.post(
    '/ci/refresh',
    {
      schema: { body: z.object({}).nullish(), response: { 200: CiRefreshResult } },
      onRequest: async (req) => {
        if (req.headers['content-length'] === '0') delete req.headers['content-type'];
      },
    },
    async (req) => uc.refreshCiRuns.execute(await workspace(req)),
  );

  app.get(
    '/ci/runs',
    { schema: { querystring: RunsQuery, response: { 200: CiRunsPage } } },
    async (req) => {
      const q = req.query;
      const page = await uc.listCiRuns.execute(await workspace(req), {
        ...(q.since ? { since: new Date(q.since) } : {}),
        ...(q.agent ? { agentId: q.agent } : {}),
        ...(q.repo ? { repo: q.repo } : {}),
        ...(q.status ? { status: q.status } : {}),
        ...(q.cursor ? { cursor: q.cursor } : {}),
      });
      return { rows: page.rows.map(toRunDto), next_cursor: page.nextCursor };
    },
  );

  app.get(
    '/ci/runs/:id',
    { schema: { params: IdParams, response: { 200: CiRunDetail } } },
    async (req) => toRunDetailDto(await uc.getCiRun.execute(await workspace(req), req.params.id)),
  );
}
