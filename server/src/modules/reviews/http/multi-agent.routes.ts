import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { AgentRunEstimate, MultiAgentRun, MultiAgentRunLatest } from '@devdigest/shared';
import { getContext } from '../../_shared/context.js';
import type { GetLatestMultiAgentRun } from '../application/get-latest-multi-agent-run.js';
import type { GetMultiAgentRun } from '../application/get-multi-agent-run.js';
import type { GetRunEstimates } from '../application/get-run-estimates.js';
import { toEstimateDto, toLatestDto, toMultiAgentRunDto } from './multi-agent.dto.js';

export default function multiAgentRoutes(
  appBase: FastifyInstance,
  useCases: { getRun: GetMultiAgentRun; getLatest: GetLatestMultiAgentRun; getEstimates: GetRunEstimates },
): void {
  const app = appBase.withTypeProvider<ZodTypeProvider>();

  // `latest` is a static segment: it wins over `:id`.
  app.get(
    '/multi-agent-runs/latest',
    { schema: { response: { 200: MultiAgentRunLatest } } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return toLatestDto(await useCases.getLatest.execute({ workspaceId }));
    },
  );

  // A plain string: a non-uuid id is a 404 from the use case, not a 422 from the schema.
  app.get(
    '/multi-agent-runs/:id',
    { schema: { params: z.object({ id: z.string() }), response: { 200: MultiAgentRun } } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return toMultiAgentRunDto(await useCases.getRun.execute({ workspaceId, id: req.params.id }));
    },
  );

  app.get(
    '/run-estimates',
    { schema: { response: { 200: z.array(AgentRunEstimate) } } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return (await useCases.getEstimates.execute({ workspaceId })).map(toEstimateDto);
    },
  );
}
