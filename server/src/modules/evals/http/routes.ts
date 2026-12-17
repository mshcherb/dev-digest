import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import {
  AgentEvalCase,
  AgentEvalCaseCreate,
  AgentEvalCaseFromFinding,
  AgentEvalCaseList,
  AgentEvalCasePreview,
  AgentEvalCaseUpdate,
  AgentEvalComparison,
  AgentEvalDashboard,
  AgentEvalPrCases,
  AgentEvalRunDetail,
  AgentEvalRunList,
  AgentEvalRunStart,
  AgentEvalRunStarted,
} from '@devdigest/shared';
import { getContext } from '../../_shared/context.js';
import { IdParams } from '../../_shared/schemas.js';
import type { CompareRuns } from '../application/compare-runs.js';
import type { CreateCaseFromFinding, PreviewCaseFromFinding } from '../application/case-from-finding.js';
import type { GetDashboard } from '../application/get-dashboard.js';
import type { CreateManualCase } from '../application/manual-case.js';
import type { ConfirmCase, DeleteCase, GetCase, ListPrCases, UpdateCase } from '../application/manage-cases.js';
import type { ListAgentCases } from '../application/read-cases.js';
import type { GetRun, ListAgentRuns } from '../application/read-runs.js';
import type { StartEvalRun } from '../application/start-eval-run.js';
import {
  toCaseDto,
  toCaseListDto,
  toCasePreviewDto,
  toComparisonDto,
  toDashboardDto,
  toExpectation,
  toPrCasesDto,
  toRunDetailDto,
  toRunListDto,
} from './dto.js';
import { CompareQuery, OkResponse, RunViewQuery } from './schemas.js';

export interface EvalsUseCases {
  previewCase: PreviewCaseFromFinding;
  createCase: CreateCaseFromFinding;
  createManualCase: CreateManualCase;
  listPrCases: ListPrCases;
  listAgentCases: ListAgentCases;
  getCase: GetCase;
  updateCase: UpdateCase;
  confirmCase: ConfirmCase;
  deleteCase: DeleteCase;
  startRun: StartEvalRun;
  listAgentRuns: ListAgentRuns;
  getRun: GetRun;
  compareRuns: CompareRuns;
  getDashboard: GetDashboard;
}

/** A run costs real model calls, so starting one is rate limited like a brief. */
const START_RATE_LIMIT = { max: 10, timeWindow: '1 minute' } as const;

export default function evalsRoutes(appBase: FastifyInstance, uc: EvalsUseCases): void {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const workspace = async (req: Parameters<typeof getContext>[1]) => (await getContext(app.container, req)).workspaceId;

  // ---- Cases from findings ----
  app.get('/findings/:id/eval-case', { schema: { params: IdParams, response: { 200: AgentEvalCasePreview } } }, async (req) =>
    toCasePreviewDto(await uc.previewCase.execute(await workspace(req), req.params.id)),
  );

  app.post(
    '/findings/:id/eval-case',
    { schema: { params: IdParams, body: AgentEvalCaseFromFinding, response: { 201: AgentEvalCase } } },
    async (req, reply) => {
      const saved = await uc.createCase.execute(await workspace(req), req.params.id, {
        name: req.body.name,
        expectations: req.body.expectations.map(toExpectation),
      });
      return reply.status(201).send(toCaseDto(saved));
    },
  );

  app.get('/pulls/:id/eval-cases', { schema: { params: IdParams, response: { 200: AgentEvalPrCases } } }, async (req) =>
    toPrCasesDto(await uc.listPrCases.execute(await workspace(req), req.params.id)),
  );

  app.get('/agents/:id/eval-cases', { schema: { params: IdParams, response: { 200: AgentEvalCaseList } } }, async (req) =>
    toCaseListDto(await uc.listAgentCases.execute(await workspace(req), req.params.id)),
  );

  app.post(
    '/agents/:id/eval-cases',
    { schema: { params: IdParams, body: AgentEvalCaseCreate, response: { 201: AgentEvalCase } } },
    async (req, reply) => {
      const b = req.body;
      const saved = await uc.createManualCase.execute(await workspace(req), req.params.id, {
        name: b.name,
        kind: b.kind,
        diff: b.diff,
        ...(b.pr_title !== undefined ? { prTitle: b.pr_title } : {}),
        ...(b.pr_body !== undefined ? { prBody: b.pr_body } : {}),
        expectations: b.expectations.map(toExpectation),
      });
      return reply.status(201).send(toCaseDto(saved));
    },
  );

  // ---- One case ----
  app.get('/eval-cases/:id', { schema: { params: IdParams, response: { 200: AgentEvalCase } } }, async (req) =>
    toCaseDto(await uc.getCase.execute(await workspace(req), req.params.id)),
  );

  app.patch(
    '/eval-cases/:id',
    { schema: { params: IdParams, body: AgentEvalCaseUpdate, response: { 200: AgentEvalCase } } },
    async (req) => {
      const { name, note, expectations, diff, pr_title: prTitle, pr_body: prBody } = req.body;
      const updated = await uc.updateCase.execute(await workspace(req), req.params.id, {
        ...(name !== undefined ? { name } : {}),
        ...(note !== undefined ? { note } : {}),
        ...(expectations !== undefined ? { expectations: expectations.map(toExpectation) } : {}),
        ...(diff !== undefined ? { diff } : {}),
        ...(prTitle !== undefined ? { prTitle } : {}),
        ...(prBody !== undefined ? { prBody } : {}),
      });
      return toCaseDto(updated);
    },
  );

  app.delete('/eval-cases/:id', { schema: { params: IdParams, response: { 200: OkResponse } } }, async (req) => {
    await uc.deleteCase.execute(await workspace(req), req.params.id);
    return { ok: true as const };
  });

  app.post('/eval-cases/:id/confirm', { schema: { params: IdParams, response: { 200: AgentEvalCase } } }, async (req) =>
    toCaseDto(await uc.confirmCase.execute(await workspace(req), req.params.id)),
  );

  // ---- Runs ----
  app.post(
    '/agents/:id/eval-runs',
    {
      schema: { params: IdParams, body: AgentEvalRunStart.nullish(), response: { 202: AgentEvalRunStarted } },
      config: { rateLimit: START_RATE_LIMIT },
      // The body is optional (`nullish`: Fastify hands an absent body to the validator as null). A client that sends `content-type: application/json` with no bytes
      // would get Fastify's 400 for an empty JSON body, so the header is dropped for an empty request.
      onRequest: async (req) => {
        if (req.headers['content-length'] === '0') delete req.headers['content-type'];
      },
    },
    async (req, reply) => {
      const { runId } = await uc.startRun.execute(await workspace(req), req.params.id, req.body?.case_id);
      return reply.status(202).send({ run_id: runId });
    },
  );

  app.get('/agents/:id/eval-runs', { schema: { params: IdParams, response: { 200: AgentEvalRunList } } }, async (req) =>
    toRunListDto(await uc.listAgentRuns.execute(await workspace(req), req.params.id)),
  );

  // Static segment: find-my-way matches it before `/eval-runs/:id`.
  app.get('/eval-runs/compare', { schema: { querystring: CompareQuery, response: { 200: AgentEvalComparison } } }, async (req) =>
    toComparisonDto(await uc.compareRuns.execute(await workspace(req), req.query.old, req.query.new)),
  );

  app.get(
    '/eval-runs/:id',
    { schema: { params: IdParams, querystring: RunViewQuery, response: { 200: AgentEvalRunDetail } } },
    async (req) => toRunDetailDto(await uc.getRun.execute(await workspace(req), req.params.id, req.query.view)),
  );

  app.get('/eval-dashboard', { schema: { response: { 200: AgentEvalDashboard } } }, async (req) =>
    toDashboardDto(await uc.getDashboard.execute(await workspace(req))),
  );
}
