// No-DB smoke tests of the CI export routes: target and body validation answer before any database or GitHub
// call (AC-14, AC-17), and a Buffer reply skips the zod response serializer (AC-24).
import Fastify from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import { serializerCompiler, validatorCompiler, type ZodTypeProvider } from 'fastify-type-provider-zod';
import { CiExport } from '@devdigest/shared';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { MockGitHubClient, MockSecretsProvider } from '../src/adapters/mocks.js';

const config = loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);
const AGENT = '22222222-2222-4222-8222-222222222222';

const apps: { close: () => Promise<unknown> }[] = [];
afterEach(async () => {
  while (apps.length) await apps.pop()!.close();
});

async function app() {
  const a = await buildApp({ config, overrides: { secrets: new MockSecretsProvider(), github: new MockGitHubClient() } });
  apps.push(a);
  return a;
}

describe('CI routes (no DB)', () => {
  it('AC-14: another export target answers 400 ci_target_unsupported on export and on preview', async () => {
    const a = await app();
    for (const url of [`/agents/${AGENT}/export-ci`, `/agents/${AGENT}/ci-files`]) {
      const res = await a.inject({ method: 'POST', url, payload: { repo: 'acme/api', target: 'circle' } });
      // the contract only builds GitHub Actions
      expect([res.statusCode, res.json().error.code]).toEqual([400, 'ci_target_unsupported']);
    }
  });

  it('AC-17: a body without repo, and a body with a bad trigger, answer 422 validation_error', async () => {
    const a = await app();
    const noRepo = await a.inject({ method: 'POST', url: `/agents/${AGENT}/export-ci`, payload: {} });
    // repo is required
    expect([noRepo.statusCode, noRepo.json().error.code]).toEqual([422, 'validation_error']);
    const badTrigger = await a.inject({
      method: 'POST',
      url: `/agents/${AGENT}/ci-files`,
      payload: { repo: 'acme/api', triggers: ['issue_comment'] },
    });
    // only the three pull_request activity types are accepted
    expect([badTrigger.statusCode, badTrigger.json().error.code]).toEqual([422, 'validation_error']);
  });

  it('AC-77: a malformed agent id answers 422 validation_error', async () => {
    const a = await app();
    const res = await a.inject({ method: 'GET', url: '/agents/not-a-uuid/ci-installations' });
    // ids are uuids at the edge
    expect([res.statusCode, res.json().error.code]).toEqual([422, 'validation_error']);
  });

  it('AC-15: the installations lookup needs a repo query', async () => {
    const a = await app();
    const res = await a.inject({ method: 'GET', url: '/ci/installations' });
    // the repo query parameter is required
    expect(res.statusCode).toBe(422);
  });

  it('AC-24: a route with a CiExport response schema still sends a Buffer as the zip, untouched', async () => {
    const probe = Fastify();
    probe.setValidatorCompiler(validatorCompiler);
    probe.setSerializerCompiler(serializerCompiler);
    apps.push(probe);
    const bytes = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0xff]);
    probe.withTypeProvider<ZodTypeProvider>().post('/zip', { schema: { response: { 200: CiExport } } }, async (_req, reply) =>
      reply.type('application/zip').header('content-disposition', 'attachment; filename="x.zip"').send(bytes as never),
    );
    const res = await probe.inject({ method: 'POST', url: '/zip' });
    // the bytes and the headers arrive as sent; the zod serializer did not run on them
    expect({ status: res.statusCode, type: res.headers['content-type'], body: Array.from(res.rawPayload) }).toEqual({
      status: 200,
      type: 'application/zip',
      body: Array.from(bytes),
    });
  });
});
