/** Shared arrangement of the CI runs integration tests: the app on a real database, an agent with a merged installation, stored runs. */
import { and, eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { PgFixture } from './pg.js';
import { ThrowingLlm } from './evals-harness.js';
import { artifactFixture } from './ci-fixtures.js';
import { buildApp } from '../../src/app.js';
import { loadConfig } from '../../src/platform/config.js';
import { MockEmbedder, MockGitClient, MockGitHubClient, MockSecretsProvider } from '../../src/adapters/mocks.js';
import * as t from '../../src/db/schema.js';
import { DrizzleCiRunStore } from '../../src/modules/ci/infrastructure/drizzle-ci-run.store.js';
import { DrizzleInstallationRepository } from '../../src/modules/ci/infrastructure/drizzle-installation.repository.js';
import type { Installation } from '../../src/modules/ci/domain/installation.js';
import type { IngestRun } from '../../src/modules/ci/domain/ingest-rules.js';

export async function startCiApp(pg: PgFixture, github = new MockGitHubClient({})): Promise<{ app: FastifyInstance; github: MockGitHubClient }> {
  const app = await buildApp({
    config: loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv),
    db: pg.handle.db,
    overrides: {
      embedder: new MockEmbedder(),
      git: new MockGitClient({ cloneRoot: '/nonexistent-ci-clones' }),
      github,
      secrets: new MockSecretsProvider({ GITHUB_TOKEN: 'ghp_x' }),
      llm: { openai: new ThrowingLlm('openai'), anthropic: new ThrowingLlm('anthropic'), openrouter: new ThrowingLlm('openrouter') },
    },
  });
  await app.ready();
  return { app, github };
}

export async function newAgent(pg: PgFixture, workspaceId: string, name: string): Promise<string> {
  const [a] = await pg.handle.db
    .insert(t.agents)
    .values({ workspaceId, name, provider: 'openrouter', model: 'deepseek/deepseek-v4-flash', systemPrompt: 'p' })
    .returning();
  return a!.id;
}

/** A merged installation of `agentId` on `repo`. */
export async function mergedInstallation(pg: PgFixture, workspaceId: string, agentId: string, repo: string, repoGithubId: number): Promise<Installation> {
  const installs = new DrizzleInstallationRepository(pg.handle.db);
  const created = await installs.create(workspaceId, {
    agentId,
    repo,
    repoGithubId,
    agentSlug: 'reviewer',
    status: 'pr_open',
    prUrl: `https://github.com/${repo}/pull/1`,
    prNumber: 1,
    branch: 'devdigest/ci',
    postAs: 'github_review',
    triggers: ['opened'],
    failOn: 'critical',
    agentVersion: 3,
    error: null,
  });
  await installs.markMerged(workspaceId, created.id, new Date('2026-12-24T10:00:00Z'));
  return (await installs.getById(workspaceId, created.id))!;
}

export const ingestRun = (over: Partial<IngestRun> = {}): IngestRun => ({
  id: 1000,
  attempt: 1,
  event: 'pull_request',
  path: '.github/workflows/devdigest-review.yml',
  headSha: 'abc123',
  conclusion: 'success',
  startedAt: new Date('2026-12-25T10:00:00Z'),
  htmlUrl: 'https://github.com/acme/api/actions/runs/1000',
  repositoryId: 4242,
  headRepositoryId: 4242,
  pullNumbers: [7],
  ...over,
});

export async function importPr(pg: PgFixture, workspaceId: string, fullName: string, number: number, title = 'Imported PR') {
  const [owner, name] = fullName.split('/') as [string, string];
  const [existing] = await pg.handle.db
    .select()
    .from(t.repos)
    .where(and(eq(t.repos.workspaceId, workspaceId), eq(t.repos.fullName, fullName)));
  const repo = existing ?? (await pg.handle.db.insert(t.repos).values({ workspaceId, owner, name, fullName }).returning())[0]!;
  const [pr] = await pg.handle.db
    .insert(t.pullRequests)
    .values({ workspaceId, repoId: repo.id, number, title, author: 'ann', branch: 'f', base: 'main', headSha: 'abc123' })
    .returning();
  return pr!;
}

/** Stores an accepted run through the real store (review, findings and trace as the ingest writes them). */
export async function storeAccepted(
  pg: PgFixture,
  workspaceId: string,
  installation: Installation,
  o: { id: number; startedAt?: Date; prNumber?: number | null; artifact?: Parameters<typeof artifactFixture>[0]; digest?: 'matched' | 'unavailable' },
): Promise<string> {
  const store = new DrizzleCiRunStore(pg.handle.db);
  const ok = await store.saveAccepted(workspaceId, {
    installation,
    run: ingestRun({
      id: o.id,
      repositoryId: installation.repoGithubId,
      htmlUrl: `https://github.com/${installation.repo}/actions/runs/${o.id}`,
      ...(o.startedAt ? { startedAt: o.startedAt } : {}),
    }),
    artifact: artifactFixture({ repo: installation.repo, run_id: o.id, repo_id: installation.repoGithubId, ...o.artifact }),
    digest: o.digest ?? 'unavailable',
    prNumber: o.prNumber === undefined ? 7 : o.prNumber,
  });
  if (!ok) throw new Error('run already stored');
  return runIdOf(pg, workspaceId, o.id);
}

export async function storeFailed(pg: PgFixture, workspaceId: string, installation: Installation, id: number, error: string): Promise<string> {
  const store = new DrizzleCiRunStore(pg.handle.db);
  await store.saveFailed(workspaceId, {
    repo: installation.repo,
    repoGithubId: installation.repoGithubId,
    installation,
    run: ingestRun({ id, repositoryId: installation.repoGithubId, conclusion: 'failure' }),
    error,
    prNumber: 7,
    artifact: null,
  });
  return runIdOf(pg, workspaceId, id);
}

async function runIdOf(pg: PgFixture, workspaceId: string, actionsRunId: number): Promise<string> {
  const [row] = await pg.handle.db
    .select({ id: t.agentRuns.id })
    .from(t.agentRuns)
    .where(and(eq(t.agentRuns.workspaceId, workspaceId), eq(t.agentRuns.actionsRunId, actionsRunId)));
  return row!.id;
}
