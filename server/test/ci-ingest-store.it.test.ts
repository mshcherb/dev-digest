/**
 * The CI run store against a real Postgres (Testcontainers): accepted, failed and seen records, the review and
 * findings of an imported PR, cleaned text, the trace and the once-only rule (AC-40 … AC-44, AC-88, AC-94).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { RunTrace } from '@devdigest/shared';
import { dockerAvailable, startPg, type PgFixture } from './helpers/pg.js';
import { seedWorkspaces } from './helpers/evals-harness.js';
import { artifactFixture } from './helpers/ci-fixtures.js';
import * as t from '../src/db/schema.js';
import { DrizzleCiRunStore } from '../src/modules/ci/infrastructure/drizzle-ci-run.store.js';
import { DrizzleInstallationRepository } from '../src/modules/ci/infrastructure/drizzle-installation.repository.js';
import type { Installation } from '../src/modules/ci/domain/installation.js';
import type { IngestRun } from '../src/modules/ci/domain/ingest-rules.js';
import { runKey } from '../src/modules/ci/domain/ingest-rules.js';

const d = (await dockerAvailable()) ? describe : describe.skip;

const run = (over: Partial<IngestRun> = {}): IngestRun => ({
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

d('DrizzleCiRunStore (integration)', () => {
  let pg: PgFixture;
  let store: DrizzleCiRunStore;
  let ws1: string;
  let ws2: string;
  let agentId: string;
  let installation: Installation;
  let nextRun = 5000;

  const accepted = (over: { run?: Partial<IngestRun>; artifact?: Parameters<typeof artifactFixture>[0]; prNumber?: number | null } = {}) => {
    const id = over.run?.id ?? ++nextRun;
    return {
      installation,
      run: run({ id, ...over.run }),
      artifact: artifactFixture({ run_id: id, ...over.artifact }),
      digest: 'unavailable' as const,
      prNumber: over.prNumber === undefined ? 7 : over.prNumber,
    };
  };
  const runRow = async (actionsRunId: number, attempt = 1) => {
    const [row] = await pg.handle.db
      .select()
      .from(t.agentRuns)
      .where(
        and(
          eq(t.agentRuns.workspaceId, ws1),
          eq(t.agentRuns.actionsRunId, actionsRunId),
          eq(t.agentRuns.actionsRunAttempt, attempt),
        ),
      );
    return row;
  };
  const importPr = async (fullName: string, number: number) => {
    const [owner, name] = fullName.split('/') as [string, string];
    const [existing] = await pg.handle.db
      .select()
      .from(t.repos)
      .where(and(eq(t.repos.workspaceId, ws1), eq(t.repos.fullName, fullName)));
    const repo =
      existing ??
      (await pg.handle.db.insert(t.repos).values({ workspaceId: ws1, owner, name, fullName }).returning())[0]!;
    const [pr] = await pg.handle.db
      .insert(t.pullRequests)
      .values({ workspaceId: ws1, repoId: repo.id, number, title: 'PR', author: 'ann', branch: 'f', base: 'main', headSha: 'abc123' })
      .returning();
    return pr!;
  };

  beforeAll(async () => {
    pg = await startPg();
    store = new DrizzleCiRunStore(pg.handle.db);
    ({ ws1, ws2 } = await seedWorkspaces(pg));
    const [a] = await pg.handle.db
      .insert(t.agents)
      .values({ workspaceId: ws1, name: 'Security Reviewer', provider: 'openrouter', model: 'm', systemPrompt: 'p' })
      .returning();
    agentId = a!.id;
    const installs = new DrizzleInstallationRepository(pg.handle.db);
    const created = await installs.create(ws1, {
      agentId,
      repo: 'acme/api',
      repoGithubId: 4242,
      agentSlug: 'reviewer',
      status: 'pr_open',
      prUrl: 'https://github.com/acme/api/pull/1',
      prNumber: 1,
      branch: 'devdigest/ci',
      postAs: 'github_review',
      triggers: ['opened'],
      failOn: 'critical',
      agentVersion: 3,
      error: null,
    });
    await installs.markMerged(ws1, created.id, new Date('2026-12-24T10:00:00Z'));
    installation = (await installs.getById(ws1, created.id))!;
  }, 180_000);

  afterAll(async () => {
    await pg?.stop();
  });

  it('AC-40: an accepted run is a done CI run with every field and no multi-agent run', async () => {
    const rec = accepted({ run: { id: 6001 } });
    expect(await store.saveAccepted(ws1, rec)).toBe(true);
    const row = await runRow(6001);
    // the stored fields come from the artifact, the installation and the run metadata
    expect(row).toMatchObject({
      source: 'ci',
      status: 'done',
      multiRunId: null,
      agentId,
      agentName: 'Security Reviewer',
      agentVersion: 3,
      ciInstallationId: installation.id,
      ciRepo: 'acme/api',
      ciRepoGithubId: 4242,
      externalPrNumber: 7,
      actionsRunId: 6001,
      actionsRunAttempt: 1,
      actionsJobUrl: 'https://github.com/acme/api/actions/runs/1000',
      commitSha: 'abc123',
      runnerVersion: '1.2.3',
      verdict: 'request_changes',
      score: 70,
      blockers: 1,
      findingsCount: 2,
      tokensIn: 1200,
      tokensOut: 300,
      costUsd: 0.004,
      durationMs: 8000,
      provider: 'openrouter',
      model: 'deepseek/deepseek-v4-flash',
    });
    // ran_at is the run start, not the ingest time
    expect(row?.ranAt.toISOString()).toBe('2026-12-25T10:00:00.000Z');
  });

  it('AC-88: the job link comes from the run metadata and only on github.com', async () => {
    await store.saveAccepted(ws1, accepted({ run: { id: 6002, htmlUrl: 'https://evil.example/runs/1' } }));
    await store.saveAccepted(ws1, accepted({ run: { id: 6003 }, artifact: { repo: 'javascript:alert(1)' } }));
    // another host is not stored; the artifact never supplies the link
    expect((await runRow(6002))?.actionsJobUrl).toBeNull();
    expect((await runRow(6003))?.actionsJobUrl).toBe('https://github.com/acme/api/actions/runs/1000');
  });

  it('AC-41: an imported PR gets a review and one finding per artifact finding, linked to the run', async () => {
    const pr = await importPr('acme/api', 7);
    expect(await store.saveAccepted(ws1, accepted({ run: { id: 6010 } }))).toBe(true);
    const row = await runRow(6010);
    const [review] = await pg.handle.db.select().from(t.reviews).where(eq(t.reviews.runId, row!.id));
    const found = await pg.handle.db.select().from(t.findings).where(eq(t.findings.reviewId, review!.id));
    // the review carries verdict, score and model; the findings carry the artifact content
    expect(review).toMatchObject({ prId: pr.id, kind: 'review', verdict: 'request_changes', score: 70, model: 'deepseek/deepseek-v4-flash', agentId });
    expect(row?.prId).toBe(pr.id);
    expect(found.map((f) => f.title).sort()).toEqual(['SQL injection', 'Unchecked null']);
    expect(found.find((f) => f.title === 'SQL injection')).toMatchObject({ severity: 'CRITICAL', startLine: 10, endLine: 12, file: 'src/db.ts' });
  });

  it('AC-94: a PR that is not imported gets the run row only, and importing it later adds no review', async () => {
    expect(await store.saveAccepted(ws1, accepted({ run: { id: 6020 }, prNumber: 99, artifact: { pr_number: 99 } }))).toBe(true);
    const row = await runRow(6020);
    const reviewsOf = () => pg.handle.db.select().from(t.reviews).where(eq(t.reviews.runId, row!.id));
    // counts are on the run, nothing else
    expect(row).toMatchObject({ prId: null, externalPrNumber: 99, findingsCount: 2 });
    expect(await reviewsOf()).toEqual([]);
    await importPr('acme/api', 99);
    // still none after the import
    expect(await reviewsOf()).toEqual([]);
  });

  it('AC-94: a PR number of a repository with the same name in another workspace is not imported here', async () => {
    const [other] = await pg.handle.db
      .insert(t.repos)
      .values({ workspaceId: ws2, owner: 'acme', name: 'api', fullName: 'acme/api' })
      .returning();
    await pg.handle.db
      .insert(t.pullRequests)
      .values({ workspaceId: ws2, repoId: other!.id, number: 55, title: 'x', author: 'a', branch: 'b', base: 'm', headSha: 's' });
    await store.saveAccepted(ws1, accepted({ run: { id: 6021 }, prNumber: 55, artifact: { pr_number: 55 } }));
    // the other workspace's PR is not used
    expect((await runRow(6021))?.prId).toBeNull();
  });

  it('AC-42: NUL and a lone surrogate in artifact text are stored cleaned, with no store error', async () => {
    const base = artifactFixture();
    const dirty = artifactFixture({
      agent: 'Rev\u0000iewer',
      dependencies: { 'pkg\u0000': '1\ud83d' },
      findings: [{ ...base.findings[0]!, title: 'a\u0000b\ud83dc', rationale: 'r\u0000', suggestion: 's\ud83d' }],
    });
    expect(await store.saveAccepted(ws1, accepted({ run: { id: 6030 }, artifact: dirty }))).toBe(true);
    const row = await runRow(6030);
    const [review] = await pg.handle.db.select().from(t.reviews).where(eq(t.reviews.runId, row!.id));
    const [finding] = await pg.handle.db.select().from(t.findings).where(eq(t.findings.reviewId, review!.id));
    const [trace] = await pg.handle.db.select().from(t.runTraces).where(eq(t.runTraces.runId, row!.id));
    // no NUL, the surrogate replaced; the trace is cleaned too
    expect(row?.agentName).toBe('Reviewer');
    expect(finding).toMatchObject({ title: 'ab\ufffdc', rationale: 'r', suggestion: 's\ufffd' });
    expect(JSON.stringify(trace?.trace)).not.toContain('\\u0000');
    expect((trace?.trace as { config: { dependencies: Record<string, string> } }).config.dependencies).toEqual({ pkg: '1\ufffd' });
  });

  it('AC-43: the stored trace parses as a RunTrace of source ci with empty prompt sections and the digest log', async () => {
    await store.saveAccepted(ws1, accepted({ run: { id: 6040 } }));
    await store.saveAccepted(ws1, { ...accepted({ run: { id: 6041 } }), digest: 'matched' });
    const read = async (id: number) => {
      const row = await runRow(id);
      const [tr] = await pg.handle.db.select().from(t.runTraces).where(eq(t.runTraces.runId, row!.id));
      return RunTrace.parse(tr!.trace);
    };
    const unavailable = await read(6040);
    // configuration, stats, empty sections
    expect(unavailable.config).toMatchObject({
      source: 'ci',
      agent: 'Security Reviewer',
      version: '3',
      provider: 'openrouter',
      model: 'deepseek/deepseek-v4-flash',
      pr: 7,
      commit_sha: 'abc123',
      dependencies: { 'agent-runner': '1.2.3' },
    });
    expect(unavailable.stats).toMatchObject({ duration_ms: 8000, tokens_in: 1200, tokens_out: 300, cost_usd: 0.004, findings: 2 });
    expect(unavailable).toMatchObject({ prompt_assembly: { system: '', user: '' }, tool_calls: [], raw_output: '', memory_pulled: [], specs_read: [] });
    // AC-101: the missing digest is a log line; a matched digest is a different line
    expect(unavailable.log.map((l) => l.msg)).toContain('digest unavailable');
    expect((await read(6041)).log.map((l) => l.msg)).not.toContain('digest unavailable');
  });

  it('AC-44: the same attempt is stored once, a new attempt is a new row', async () => {
    const first = accepted({ run: { id: 6050 } });
    const again = await store.saveAccepted(ws1, first);
    const second = await store.saveAccepted(ws1, first);
    const failedAgain = await store.saveFailed(ws1, {
      repo: 'acme/api', repoGithubId: 4242, installation, run: run({ id: 6050 }), error: 'x', prNumber: null, artifact: null,
    });
    // the repeats add nothing, also not as a failed row
    expect([again, second, failedAgain]).toEqual([true, false, false]);
    expect(await store.saveAccepted(ws1, accepted({ run: { id: 6050, attempt: 2 } }))).toBe(true);
    const rows = await pg.handle.db.select().from(t.agentRuns).where(eq(t.agentRuns.actionsRunId, 6050));
    expect(rows.map((r) => r.actionsRunAttempt).sort()).toEqual([1, 2]);
    const reviewsForRun = await pg.handle.db.select().from(t.reviews).where(eq(t.reviews.runId, rows[0]!.id));
    // PR 7 is imported: the first insert made one review, the repeat made no second one
    expect(reviewsForRun).toHaveLength(1);
  });

  it('AC-37: a failed row keeps the error text, has no review and no findings, and a null PR number stays null', async () => {
    expect(
      await store.saveFailed(ws1, {
        repo: 'acme/api', repoGithubId: 4242, installation, run: run({ id: 6060, pullNumbers: [] }),
        error: 'Rejected by ingest: commit SHA does not match the run\u0000', prNumber: null, artifact: null,
      }),
    ).toBe(true);
    const row = await runRow(6060);
    const reviewsOf = await pg.handle.db.select().from(t.reviews).where(eq(t.reviews.runId, row!.id));
    // failed, cleaned text, no PR number, no review, no multi run
    expect(row).toMatchObject({ status: 'failed', error: 'Rejected by ingest: commit SHA does not match the run', externalPrNumber: null, source: 'ci', multiRunId: null, agentId, ciInstallationId: installation.id, commitSha: 'abc123' });
    expect(reviewsOf).toEqual([]);
  });

  it('AC-45: a failed row without an installation keeps null agent and installation', async () => {
    await store.saveFailed(ws1, {
      repo: 'acme/api', repoGithubId: 4242, installation: null, run: run({ id: 6061 }),
      error: 'Rejected by ingest: no matching installation', prNumber: 7, artifact: null,
    });
    // linked to nothing
    expect(await runRow(6061)).toMatchObject({ agentId: null, ciInstallationId: null, externalPrNumber: 7, status: 'failed' });
  });

  it('AC-86: a seen record is stored once and counts as known; stored runs count as known too', async () => {
    const seenRun = run({ id: 6070, conclusion: 'skipped' });
    const first = await store.saveSeen(ws1, { repoGithubId: 4242, run: seenRun, reason: 'skipped' });
    const second = await store.saveSeen(ws1, { repoGithubId: 4242, run: seenRun, reason: 'skipped' });
    const known = await store.knownKeys(ws1, 4242, [
      { runId: 6070, attempt: 1 },
      { runId: 6070, attempt: 2 },
      { runId: 6001, attempt: 1 },
      { runId: 6060, attempt: 1 },
      { runId: 123456, attempt: 1 },
    ]);
    // the seen run, the accepted run and the failed run are known; a new attempt and a new run are not
    expect([first, second]).toEqual([true, false]);
    expect([...known].sort()).toEqual([runKey(6001, 1), runKey(6060, 1), runKey(6070, 1)].sort());
    // another workspace or repository knows none of them
    expect([...(await store.knownKeys(ws2, 4242, [{ runId: 6070, attempt: 1 }]))]).toEqual([]);
    expect([...(await store.knownKeys(ws1, 1, [{ runId: 6070, attempt: 1 }]))]).toEqual([]);
  });

  it('AC-40: a store failure is wrapped without statement parameters', async () => {
    const broken = new DrizzleCiRunStore(pg.handle.db);
    // an over-long agent_runs value is not possible; a foreign key violation (unknown installation id) is
    const rec = accepted({ run: { id: 6080 } });
    const err = await broken
      .saveAccepted(ws1, { ...rec, installation: { ...installation, id: '00000000-0000-4000-8000-000000000000', agentId } })
      .catch((e: unknown) => e as Error);
    // the error names the constraint and nothing of the values
    expect(err).toMatchObject({ name: 'CiStoreError' });
    expect((err as Error).message).not.toContain('abc123');
    expect((err as Error).message).not.toContain('00000000-0000-4000');
    expect((err as { cause?: unknown }).cause).toBeUndefined();
  });
});
