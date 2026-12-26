import type { FastifyInstance } from 'fastify';
import { buildApp } from '../../src/app.js';
import { loadConfig, type AppConfig } from '../../src/platform/config.js';
import {
  MockEmbedder,
  MockGitClient,
  MockGitHubClient,
  MockSecretsProvider,
} from '../../src/adapters/mocks.js';
import * as t from '../../src/db/schema.js';
import type { Review } from '@devdigest/shared';
import type { LLMProvider } from '@devdigest/shared';
import type { PgFixture } from './pg.js';

export const config = (): AppConfig => loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);

/** A diff touching src/config.ts (line 11 added), so grounding keeps line 11 and drops line 999. */
export const DIFF = `diff --git a/src/config.ts b/src/config.ts
--- a/src/config.ts
+++ b/src/config.ts
@@ -10,3 +10,4 @@
   port: 3000,
+  stripeKey: "sk_live_xxx",
   redisUrl: x,`;

export const REVIEW_FIXTURE: Review = {
  verdict: 'request_changes',
  summary: 'Hardcoded Stripe secret introduced.',
  score: 42,
  findings: [
    {
      id: 'f-valid',
      severity: 'CRITICAL',
      category: 'security',
      title: 'Hardcoded Stripe secret key',
      file: 'src/config.ts',
      start_line: 11,
      end_line: 11,
      rationale: 'A live Stripe key is committed in source.',
      suggestion: 'Move the key to an environment variable.',
      confidence: 0.95,
      kind: 'finding',
    },
    {
      id: 'f-halluc',
      severity: 'WARNING',
      category: 'bug',
      title: 'Phantom finding on a line not in the diff',
      file: 'src/config.ts',
      start_line: 999,
      end_line: 999,
      rationale: 'This line does not exist in the diff.',
      confidence: 0.5,
      kind: 'finding',
    },
  ],
};

/** `buildApp` with the openai provider replaced; secrets and GitHub never reach the network. */
export function appWithLlm(
  pg: PgFixture,
  llm: LLMProvider,
  opts: { config?: AppConfig; git?: MockGitClient } = {},
): Promise<FastifyInstance> {
  return buildApp({
    config: opts.config ?? config(),
    db: pg.handle.db,
    overrides: {
      embedder: new MockEmbedder(),
      git: opts.git ?? new MockGitClient({ diff: DIFF }),
      llm: { openai: llm },
      secrets: new MockSecretsProvider(),
      github: new MockGitHubClient(),
    },
  });
}

let repoSeq = 0;
export async function setupRepoAndPr(db: PgFixture['handle']['db'], workspaceId: string) {
  const name = `multi-agent-api-${repoSeq++}`;
  const [repo] = await db
    .insert(t.repos)
    .values({ workspaceId, owner: 'acme', name, fullName: `acme/${name}` })
    .returning();
  const [pr] = await db
    .insert(t.pullRequests)
    .values({
      workspaceId,
      repoId: repo!.id,
      number: 482,
      title: 'Add rate limiting',
      author: 'marisa.koch',
      branch: 'feat/rl',
      base: 'main',
      headSha: 'a1b2c3d4',
      additions: 1,
      deletions: 0,
      filesCount: 1,
      status: 'needs_review',
      body: 'Add rate limiting. Closes #471.',
    })
    .returning();
  await db.insert(t.prFiles).values({
    prId: pr!.id,
    path: 'src/config.ts',
    additions: 1,
    deletions: 0,
    patch: '@@ -10,3 +10,4 @@\n   port: 3000,\n+  stripeKey: "sk_live_xxx",\n   redisUrl: x,',
  });
  return { repo: repo!, pr: pr! };
}

let agentSeq = 0;
/** Creates an openai agent through the API; each gets a distinct model so a test can tell them apart. */
export async function createAgent(
  app: FastifyInstance,
  name = `Agent ${agentSeq}`,
  model = `model-${agentSeq++}`,
): Promise<{ id: string; name: string; model: string; version: number }> {
  const res = await app.inject({
    method: 'POST',
    url: '/agents',
    payload: { name, provider: 'openai', model, system_prompt: `You are ${name}.` },
  });
  if (res.statusCode !== 201) throw new Error(`agent create failed: ${res.body}`);
  return res.json();
}
