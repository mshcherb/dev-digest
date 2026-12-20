import Fastify, { type FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import { serializerCompiler, validatorCompiler, hasZodFastifySchemaValidationErrors } from 'fastify-type-provider-zod';
import { NotFoundError } from '../src/kernel/errors.js';
import evalsRoutes, { type EvalsUseCases } from '../src/modules/evals/http/routes.js';
import type { RunComparison } from '../src/modules/evals/application/compare-runs.js';

/**
 * The HTTP ring alone: fake use cases (the application ports of the routes), no database, no model.
 * The app-level error handler is reduced to the two cases these tests need.
 */
const ID = '00000000-0000-4000-8000-000000000001';
const OTHER = '00000000-0000-4000-8000-000000000002';

const calls: { name: string; args: unknown[] }[] = [];
const record = (name: string, result: unknown) => async (...args: unknown[]) => {
  calls.push({ name, args });
  return result;
};

function useCases(over: Record<string, unknown> = {}): EvalsUseCases {
  const t = (name: string, result: unknown) => ({ execute: over[name] ?? record(name, result) });
  return {
    previewCase: t('previewCase', {}), createCase: t('createCase', {}), listPrCases: t('listPrCases', { cases: [] }),
    listAgentCases: t('listAgentCases', {}), getCase: t('getCase', {}), updateCase: t('updateCase', {}),
    confirmCase: t('confirmCase', {}), deleteCase: t('deleteCase', undefined),
    startRun: t('startRun', { runId: ID }), listAgentRuns: t('listAgentRuns', {}), getRun: t('getRun', {}),
    compareRuns: t('compareRuns', {}), getDashboard: t('getDashboard', {}),
  } as unknown as EvalsUseCases;
}

let app: FastifyInstance;

async function build(uc: EvalsUseCases): Promise<FastifyInstance> {
  const a = Fastify();
  a.setValidatorCompiler(validatorCompiler);
  a.setSerializerCompiler(serializerCompiler);
  a.decorate('container', {
    auth: { currentUser: async () => ({ id: 'u' }), currentWorkspace: async () => ({ id: 'ws-1' }) },
  } as never);
  a.setErrorHandler((err, _req, reply) => {
    if (hasZodFastifySchemaValidationErrors(err)) return reply.status(422).send({ error: { code: 'validation_error' } });
    if (err instanceof NotFoundError) return reply.status(404).send({ error: { code: err.code } });
    return reply.status((err as { statusCode?: number }).statusCode ?? 500).send({ error: { code: 'other' } });
  });
  await a.register(async (inst) => evalsRoutes(inst, uc));
  return a;
}

afterEach(async () => {
  calls.length = 0;
  await app?.close();
});

describe('evals routes', () => {
  it('AC-24: starting a run answers 202 with the run id without waiting for the run', async () => {
    app = await build(useCases());
    const res = await app.inject({ method: 'POST', url: `/agents/${ID}/eval-runs`, payload: {} });
    // the start use case returned the id, which is all the answer waits for
    expect([res.statusCode, res.json()]).toEqual([202, { run_id: ID }]);
  });

  it('AC-24: the start body is optional, with no body at all', async () => {
    app = await build(useCases());
    const res = await app.inject({ method: 'POST', url: `/agents/${ID}/eval-runs` });
    // an absent body is a full run, not a 400 or 422
    expect(res.statusCode).toBe(202);
    // no case id reached the use case
    expect(calls[0]?.args).toEqual(['ws-1', ID, undefined]);
  });

  it('AC-24: the start body is optional, with a JSON content type and zero bytes', async () => {
    app = await build(useCases());
    const res = await app.inject({
      method: 'POST', url: `/agents/${ID}/eval-runs`, headers: { 'content-type': 'application/json', 'content-length': '0' },
    });
    // an empty JSON body is a full run too
    expect(res.statusCode).toBe(202);
  });

  it('AC-25: a case id in the body reaches the use case', async () => {
    app = await build(useCases());
    await app.inject({ method: 'POST', url: `/agents/${ID}/eval-runs`, payload: { case_id: OTHER } });
    // the single-case run names the case
    expect(calls[0]?.args).toEqual(['ws-1', ID, OTHER]);
  });

  it('AC-25: a case id that is not a uuid is a 422', async () => {
    app = await build(useCases());
    const res = await app.inject({ method: 'POST', url: `/agents/${ID}/eval-runs`, payload: { case_id: 'x' } });
    // the body schema rejects it before any use case runs
    expect([res.statusCode, calls.length]).toEqual([422, 0]);
  });

  it('AC-63: /eval-runs/compare is not captured by /eval-runs/:id', async () => {
    const comparison = { oldId: ID, newId: OTHER } as unknown as RunComparison;
    app = await build(useCases({ compareRuns: async (...args: unknown[]) => { calls.push({ name: 'compareRuns', args }); throw new NotFoundError('Eval run not found'); }, getRun: record('getRun', comparison) }));
    const res = await app.inject({ method: 'GET', url: `/eval-runs/compare?old=${ID}&new=${OTHER}` });
    // the compare use case ran (its 404 comes back), the run-detail route did not
    expect([res.statusCode, calls.map((c) => c.name)]).toEqual([404, ['compareRuns']]);
  });

  it('AC-54: the run detail view defaults to full and passes progress through', async () => {
    app = await build(useCases({ getRun: async (...args: unknown[]) => { calls.push({ name: 'getRun', args }); throw new NotFoundError('x'); } }));
    await app.inject({ method: 'GET', url: `/eval-runs/${ID}` });
    await app.inject({ method: 'GET', url: `/eval-runs/${ID}?view=progress` });
    // the polling client gets the light view, everybody else the full one
    expect(calls.map((c) => c.args[2])).toEqual(['full', 'progress']);
  });

  it('NFR-07: a foreign id is the use case 404 on a read route', async () => {
    app = await build(useCases({ getCase: async () => { throw new NotFoundError('Eval case not found'); } }));
    const res = await app.inject({ method: 'GET', url: `/eval-cases/${ID}` });
    // not found in the workspace is a 404
    expect(res.statusCode).toBe(404);
  });

  it('AC-17: deleting a case answers ok after the use case ran', async () => {
    app = await build(useCases());
    const res = await app.inject({ method: 'DELETE', url: `/eval-cases/${ID}` });
    // the delete answers 200 with ok
    expect([res.statusCode, res.json()]).toEqual([200, { ok: true }]);
  });
});
