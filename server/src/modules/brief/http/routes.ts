import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { PrBriefResponse } from '@devdigest/shared';
import { getContext } from '../../_shared/context.js';
import { IdParams } from '../../_shared/schemas.js';
import type { GeneratePrBrief } from '../application/generate-pr-brief.js';
import type { GetPrBrief } from '../application/get-pr-brief.js';
import { toBriefDto } from './dto.js';

export interface BriefUseCases {
  get: GetPrBrief;
  generate: GeneratePrBrief;
}

const schema = { params: IdParams, response: { 200: PrBriefResponse } };

export default function briefRoutes(appBase: FastifyInstance, useCases: BriefUseCases): void {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const context = (req: Parameters<typeof getContext>[1]) => getContext(app.container, req);

  // Reads the stored brief and the stale flag; never calls a model.
  app.get('/pulls/:id/brief', { schema }, async (req) => {
    const { workspaceId } = await context(req);
    const { brief, stale } = await useCases.get.execute({ workspaceId, prId: req.params.id });
    return { brief: brief ? toBriefDto(brief) : null, stale };
  });

  // One model call; replaces the stored brief.
  app.post(
    '/pulls/:id/brief',
    { schema, config: { rateLimit: { max: 5, timeWindow: '1 minute' } } },
    async (req) => {
      const { workspaceId } = await context(req);
      const { brief, stale } = await useCases.generate.execute({
        workspaceId,
        prId: req.params.id,
      });
      return { brief: toBriefDto(brief), stale };
    },
  );
}
