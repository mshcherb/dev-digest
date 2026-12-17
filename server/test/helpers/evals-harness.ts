/**
 * Shared setup of the evals integration suites (`evals-routes.it.test.ts`, `evals-runs.it.test.ts`): one
 * `buildApp` factory with fake keys, throwing `overrides.llm` doubles, a recording model transport whose
 * requests a test can hold and release one by one, a manual timer and a recording logger; plus the
 * database fixtures (agents, pull requests, findings, cases, runs) of one or two workspaces.
 *
 * Several apps can run on one database (`buildEvalsApp` twice with the same `pg`): each has its own
 * transport, timer and logger, and building the second one runs the boot recovery of the first one's runs.
 * No real key, no network, no live model. The model transport double is `overrides.evals.fetch`.
 *
 * Not imported by any `verify:l06` file: it uses `src/app` and the database.
 */
import type { FastifyInstance } from 'fastify';
import { and, eq } from 'drizzle-orm';
import type {
  CompletionRequest,
  CompletionResult,
  LLMProvider,
  ModelInfo,
  StructuredRequest,
  StructuredResult,
} from '@devdigest/shared';
import type { PgFixture } from './pg.js';
import { ManualTimer } from './manual-timer.js';
import { RecordingLogger, reviewAnswer } from './evals-fakes.js';
import { FAKE_KEYS, Transport, abortError, ok, successResponse, type Seen, type WireOptions } from './evals-transport.js';
import { buildApp } from '../../src/app.js';
import { loadConfig } from '../../src/platform/config.js';
import * as t from '../../src/db/schema.js';
import { seed } from '../../src/db/seed.js';
import { MockEmbedder, MockGitClient, MockGitHubClient, MockSecretsProvider } from '../../src/adapters/mocks.js';
import { DrizzleEvalCaseRepository } from '../../src/modules/evals/infrastructure/drizzle-eval-case.repository.js';
import { DrizzleEvalRunRepository } from '../../src/modules/evals/infrastructure/drizzle-eval-run.repository.js';
import type {
  NewEvalCase,
  NewEvalRun,
  RunCaseSnapshot,
} from '../../src/modules/evals/application/ports.js';
import type { CaseProvenance, EvalCase } from '../../src/modules/evals/domain/case.js';
import type { Expectation } from '../../src/modules/evals/domain/types.js';

export { FAKE_KEYS, reviewAnswer };

/** What the secrets provider holds: the fake key of each provider under the name the app reads. */
export const SECRETS = {
  OPENAI_API_KEY: FAKE_KEYS.openai,
  ANTHROPIC_API_KEY: FAKE_KEYS.anthropic,
  OPENROUTER_API_KEY: FAKE_KEYS.openrouter,
};

/** Patch with new-side lines 1 (context), 2 (added) and 3 (context). */
export const PATCH_A = '@@ -1,2 +1,3 @@\n a\n+b\n c';

export interface FileSpec {
  path: string;
  additions: number;
  deletions: number;
  patch: string | null;
}

/** `src/a.ts` and `src/a.tsx`: a case from a finding in the first one must freeze only its own section. */
export const DEFAULT_FILES: FileSpec[] = [
  { path: 'src/a.ts', additions: 1, deletions: 0, patch: PATCH_A },
  { path: 'src/a.tsx', additions: 1, deletions: 0, patch: '@@ -1,1 +1,2 @@\n x\n+TSX-ONLY-LINE' },
];

// ---------------------------------------------------------------- the model transport

export interface HeldRequest {
  /** Index in `transport.seen`. */
  index: number;
  seen: Seen;
  /** True once the app aborted the request (the run was closed, or a deadline fired). */
  aborted: boolean;
  /** Settled: answered, failed or aborted. */
  settled: boolean;
  /** Answers with a review answer in the wire shape of the request's provider; `wire` sets usage and cost. */
  release(answer?: unknown, wire?: WireOptions): void;
  /** Answers with an HTTP error status. */
  fail(status?: number): void;
}

/**
 * A `Transport` whose requests a test can hold: after `holdAll()` every request waits until the test
 * calls `release` on it, `fail` on it or `releaseNext`. `waitForHeld(n)` resolves when `n` requests are
 * waiting, so a test never acts before the request it wants to settle exists.
 */
export class HeldTransport extends Transport {
  /** Every request held since `holdAll`, in arrival order (settled ones stay, flagged). */
  readonly held: HeldRequest[] = [];
  private waiters: { n: number; resolve: () => void }[] = [];

  /** From now on every request waits for the test. `answer` is the default body of a release. */
  holdAll(answer: (seen: Seen) => unknown = () => reviewAnswer()): void {
    this.set((seen, signal) =>
      new Promise<Response>((resolve, reject) => {
        const entry: HeldRequest = {
          index: this.seen.indexOf(seen),
          seen,
          aborted: false,
          settled: false,
          release: (body, wire) => {
            if (entry.settled) return;
            entry.settled = true;
            resolve(successResponse(seen, body ?? answer(seen), wire));
          },
          fail: (status = 500) => {
            if (entry.settled) return;
            entry.settled = true;
            resolve(new Response(JSON.stringify({ error: { message: 'x' } }), { status, headers: { 'content-type': 'application/json' } }));
          },
        };
        signal?.addEventListener(
          'abort',
          () => {
            entry.aborted = true;
            entry.settled = true;
            reject(abortError());
          },
          { once: true },
        );
        this.held.push(entry);
        this.notify();
      }),
    );
  }

  /** Requests held and not yet settled. */
  get open(): HeldRequest[] {
    return this.held.filter((h) => !h.settled);
  }

  waitForHeld(n: number, timeoutMs = 10_000): Promise<void> {
    if (this.open.length >= n) return Promise.resolve();
    return new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`only ${this.open.length} of ${n} requests held`)), timeoutMs);
      this.waiters.push({
        n,
        resolve: () => {
          clearTimeout(timer);
          resolve();
        },
      });
    });
  }

  /** Releases the oldest open request; throws when there is none. */
  releaseNext(answer?: unknown, wire?: WireOptions): HeldRequest {
    const next = this.open[0];
    if (!next) throw new Error('no held request to release');
    next.release(answer, wire);
    return next;
  }

  /** Lets every held request and every later one through with the default answer. */
  releaseAll(): void {
    for (const h of this.open) h.release();
  }

  private notify(): void {
    const count = this.open.length;
    this.waiters = this.waiters.filter((w) => {
      if (count < w.n) return true;
      w.resolve();
      return false;
    });
  }
}

/** Every `authorization` / `x-api-key` header of the recorded requests, as `name: value`. */
export function authHeaders(transport: Transport): string[] {
  const out: string[] = [];
  for (const s of transport.seen)
    for (const [name, value] of Object.entries(s.headers))
      if (name === 'authorization' || name === 'x-api-key') out.push(`${name}: ${value}`);
  return out;
}

/** The fake key, bare or as a bearer token. */
export const isFakeKeyHeader = (header: string): boolean =>
  Object.values(FAKE_KEYS).some((k) => header === `authorization: Bearer ${k}` || header === `x-api-key: ${k}`);

// ---------------------------------------------------------------- doubles

export type ProviderId = 'openai' | 'anthropic' | 'openrouter';

/** An `LLMProvider` that counts and throws: any `container.llm(...)` use is a test failure. */
export class ThrowingLlm implements LLMProvider {
  calls: string[] = [];
  constructor(readonly id: ProviderId) {}
  private boom(method: string): never {
    this.calls.push(method);
    throw new Error(`unexpected ${this.id}.${method} call in an evals suite`);
  }
  async listModels(): Promise<ModelInfo[]> {
    return this.boom('listModels');
  }
  async complete(_req: CompletionRequest): Promise<CompletionResult> {
    return this.boom('complete');
  }
  async completeStructured<T>(_req: StructuredRequest<T>): Promise<StructuredResult<T>> {
    return this.boom('completeStructured');
  }
  async embed(_texts: string[]): Promise<number[][]> {
    return this.boom('embed');
  }
}

/** The recording logger of the evals fakes, with the run lines picked out. */
export class EvalsLogger extends RecordingLogger {
  /** The one line a run writes when it ends. */
  get runLines() {
    return this.lines.filter((l) => l.msg === 'eval run finished');
  }
  /** Every line as one string: for "no text of the inputs" checks. */
  get text(): string {
    return JSON.stringify(this.lines);
  }
}

// ---------------------------------------------------------------- the app

export interface ApiResponse<T = any> {
  status: number;
  body: T;
}

export interface EvalsHarness {
  app: FastifyInstance;
  transport: HeldTransport;
  timer: ManualTimer;
  logger: EvalsLogger;
  github: MockGitHubClient;
  llm: Record<ProviderId, ThrowingLlm>;
  /** Total calls on the three `overrides.llm` doubles (must stay 0). */
  llmCalls(): number;
  get(url: string): Promise<ApiResponse>;
  post(url: string, body?: unknown): Promise<ApiResponse>;
  put(url: string, body?: unknown): Promise<ApiResponse>;
  patch(url: string, body?: unknown): Promise<ApiResponse>;
  del(url: string): Promise<ApiResponse>;
  /** Polls `GET /eval-runs/:id?view=progress` until the run is no longer `running`; returns the progress view. */
  waitForRun(runId: string, timeoutMs?: number): Promise<any>;
  /** The full run detail. */
  runDetail(runId: string): Promise<any>;
  /**
   * Starts listening on a free loopback port: the point after which the app recovers the runs a dead
   * process left (AC-50). The hook is not awaited by `listen`, so wait for its effect (`vi.waitFor`).
   */
  listen(): Promise<void>;
  close(): Promise<void>;
}

export interface EvalsAppOptions {
  pg: PgFixture;
  cloneRoot?: string;
  /** The raw diff the mock git client answers; default empty, so the stored PR file patches are the source. */
  gitDiff?: string;
  /** Keys the secrets provider knows; default all three fakes. */
  keys?: Partial<Record<string, string>>;
  /** The clock of the evals module (run start, case and run durations); default the real one. */
  clock?: { now(): Date };
}

export async function buildEvalsApp(opts: EvalsAppOptions): Promise<EvalsHarness> {
  const transport = new HeldTransport();
  // Until a test holds requests: every case is answered with a clean review.
  transport.set(ok(reviewAnswer()));
  const timer = new ManualTimer();
  const logger = new EvalsLogger();
  const github = new MockGitHubClient();
  const llm = {
    openai: new ThrowingLlm('openai'),
    anthropic: new ThrowingLlm('anthropic'),
    openrouter: new ThrowingLlm('openrouter'),
  };
  const app = await buildApp({
    config: loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv),
    db: opts.pg.handle.db,
    overrides: {
      embedder: new MockEmbedder(),
      git: new MockGitClient({ cloneRoot: opts.cloneRoot ?? '/nonexistent-evals-clones', diff: opts.gitDiff ?? '' }),
      github,
      secrets: new MockSecretsProvider(opts.keys ?? SECRETS),
      llm,
      evals: { fetch: transport.fetch, timer, logger, ...(opts.clock ? { clock: opts.clock } : {}) },
    },
  });
  await app.ready();

  const call = async (method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', url: string, body?: unknown): Promise<ApiResponse> => {
    const res = await app.inject({ method, url, ...(body === undefined ? {} : { payload: body as object }) });
    const text = res.body;
    return { status: res.statusCode, body: text ? JSON.parse(text) : null };
  };

  const waitForRun = async (runId: string, timeoutMs = 15_000) => {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const res = await call('GET', `/eval-runs/${runId}?view=progress`);
      if (res.status !== 200) throw new Error(`run ${runId} read answered ${res.status}`);
      if (res.body.status !== 'running') return res.body;
      if (Date.now() > deadline) throw new Error(`run ${runId} still running after ${timeoutMs} ms`);
      await new Promise((r) => setTimeout(r, 25));
    }
  };

  return {
    app,
    transport,
    timer,
    logger,
    github,
    llm,
    llmCalls: () => llm.openai.calls.length + llm.anthropic.calls.length + llm.openrouter.calls.length,
    get: (url) => call('GET', url),
    post: (url, body) => call('POST', url, body),
    put: (url, body) => call('PUT', url, body),
    patch: (url, body) => call('PATCH', url, body),
    del: (url) => call('DELETE', url),
    waitForRun,
    runDetail: async (runId) => (await call('GET', `/eval-runs/${runId}`)).body,
    listen: async () => {
      await app.listen({ port: 0, host: '127.0.0.1' });
    },
    close: () => app.close(),
  };
}

// ---------------------------------------------------------------- database fixtures

let seq = 0;
export const uniq = (p: string) => `${p}-${++seq}`;

export const NOW = new Date('2026-12-17T10:00:00.000Z');

export const expectation = (file: string, startLine: number | null = 2, endLine: number | null = 2): Expectation => ({
  file,
  startLine,
  endLine,
  severity: null,
  category: null,
  title: null,
});

export interface Workspaces {
  /** The workspace the app serves (the seeded default). */
  ws1: string;
  /** A second workspace: rows in it must never be reachable through the app. */
  ws2: string;
}

/** Seeds the default workspace and adds a second one. Call once per database. */
export async function seedWorkspaces(pg: PgFixture): Promise<Workspaces> {
  const { db } = pg.handle;
  const ws1 = (await seed(db)).workspaceId;
  const [w2] = await db.insert(t.workspaces).values({ name: 'Other workspace' }).returning();
  return { ws1, ws2: w2!.id };
}

export interface PullFixture {
  repoId: string;
  prId: string;
  number: number;
  fullName: string;
}

export interface FindingOptions {
  file?: string;
  startLine?: number;
  endLine?: number;
  kind?: string;
}

/** Rows of one database: what a test arranges before it calls the API. */
export class EvalsFixtures {
  readonly cases: DrizzleEvalCaseRepository;
  readonly runs: DrizzleEvalRunRepository;

  constructor(
    readonly pg: PgFixture,
    readonly ws: Workspaces,
  ) {
    this.cases = new DrizzleEvalCaseRepository(pg.handle.db);
    this.runs = new DrizzleEvalRunRepository(pg.handle.db);
  }

  private get db() {
    return this.pg.handle.db;
  }

  async agent(workspaceId = this.ws.ws1, name = uniq('agent')) {
    const [a] = await this.db
      .insert(t.agents)
      .values({ workspaceId, name, provider: 'openai', model: 'model-x', systemPrompt: 'sys ' + name, strategy: 'single-pass' })
      .returning();
    return a!;
  }

  /** A repository without a clone and a PR with stored file patches (`DEFAULT_FILES`). */
  async pull(workspaceId = this.ws.ws1, number = 7, files: FileSpec[] = DEFAULT_FILES): Promise<PullFixture> {
    const name = uniq('web');
    const [repo] = await this.db
      .insert(t.repos)
      .values({ workspaceId, owner: 'acme', name, fullName: `acme/${name}`, clonePath: null })
      .returning();
    const [pr] = await this.db
      .insert(t.pullRequests)
      .values({
        workspaceId,
        repoId: repo!.id,
        number,
        title: 'PR title',
        author: 'ann',
        branch: 'feat/x',
        base: 'main',
        headSha: 'head-1',
        lastReviewedSha: 'head-1',
        body: 'PR body',
      })
      .returning();
    if (files.length > 0) await this.db.insert(t.prFiles).values(files.map((f) => ({ prId: pr!.id, ...f })));
    return { repoId: repo!.id, prId: pr!.id, number, fullName: repo!.fullName };
  }

  /** A finding of a review by `agentId` (null: a review without an agent), accepted, dismissed or undecided. */
  async finding(
    prId: string,
    workspaceId: string,
    agentId: string | null,
    decided: 'accepted' | 'dismissed' | null,
    opts: FindingOptions = {},
  ) {
    const [review] = await this.db.insert(t.reviews).values({ workspaceId, prId, agentId, kind: 'review' }).returning();
    const [f] = await this.db
      .insert(t.findings)
      .values({
        reviewId: review!.id,
        file: opts.file ?? 'src/a.ts',
        startLine: opts.startLine ?? 2,
        endLine: opts.endLine ?? 2,
        severity: 'warning',
        category: 'bug',
        title: 'Finding title',
        rationale: 'why',
        confidence: 0.8,
        acceptedAt: decided === 'accepted' ? NOW : null,
        dismissedAt: decided === 'dismissed' ? NOW : null,
        ...(opts.kind ? { kind: opts.kind } : {}),
      })
      .returning();
    return { ...f!, reviewId: review!.id };
  }

  /** A stored case, written through the repository (the HTTP routes create cases only from findings). */
  async evalCase(workspaceId: string, agentId: string, over: Partial<NewEvalCase> = {}): Promise<EvalCase> {
    const findingId = over.provenance?.findingId ?? null;
    const provenance: CaseProvenance | null =
      over.provenance === undefined ? null : over.provenance;
    const name = over.name ?? uniq('case');
    return this.cases.insert(workspaceId, {
      agentId,
      name,
      kind: 'must_find',
      state: 'confirmed',
      note: null,
      prNumber: 7,
      prTitle: 'PR title',
      prAuthor: 'ann',
      prBody: 'body',
      diff: 'diff --git a/src/a.ts b/src/a.ts\n--- a/src/a.ts\n+++ b/src/a.ts\n' + PATCH_A,
      expectations: [expectation('src/a.ts')],
      provenance,
      contentHash: `hash-${findingId ?? name}`,
      createdAt: NOW,
      updatedAt: NOW,
      ...over,
    });
  }

  /** A run with `caseIds` frozen as pending results, created through the repository. */
  async run(
    workspaceId: string,
    agentId: string,
    caseIds: string[] = [crypto.randomUUID()],
    over: Partial<NewEvalRun> = {},
    snap: (id: string, position: number) => Partial<RunCaseSnapshot> = () => ({}),
  ): Promise<string> {
    const snapshots: RunCaseSnapshot[] = caseIds.map((caseId, position) => ({
      caseId,
      position,
      name: `case ${position}`,
      kind: 'must_find',
      contentHash: `h${position}`,
      prNumber: 7,
      prTitle: 'PR title',
      prAuthor: 'ann',
      prBody: null,
      diff: 'frozen diff ' + position,
      expectations: [expectation('src/a.ts')],
      ...snap(caseId, position),
    }));
    return this.runs.create(
      workspaceId,
      {
        agentId,
        agentName: 'Agent',
        agentVersion: 1,
        scope: 'full',
        provider: 'openai',
        model: 'model-x',
        strategy: 'single-pass',
        systemPrompt: 'system prompt',
        skills: [],
        fingerprint: 'fp',
        datasetVersion: 'ds',
        caseCount: caseIds.length,
        startedAt: NOW,
        ...over,
      },
      snapshots,
    );
  }

  async count(table: 'evalCases' | 'evalRuns' | 'evalRunResults' | 'reviews' | 'findings' | 'agentRuns'): Promise<number> {
    const rows = await this.db.select().from(t[table]);
    return rows.length;
  }

  async evalCaseRows(findingId?: string) {
    const rows = await this.db.select().from(t.evalCases);
    return findingId ? rows.filter((r) => r.sourceFindingId === findingId) : rows;
  }

  async deletePull(prId: string): Promise<void> {
    await this.db.delete(t.pullRequests).where(eq(t.pullRequests.id, prId));
  }

  async deleteAgent(agentId: string): Promise<void> {
    await this.db.delete(t.agents).where(and(eq(t.agents.id, agentId)));
  }
}

// ---------------------------------------------------------------- locks

/** Polls `pg_locks` until `count` sessions wait for a relation lock on `table`. */
export async function waitForUngrantedRelationLocks(pg: PgFixture, table: string, count: number): Promise<void> {
  for (let i = 0; i < 400; i++) {
    const [row] = await pg.handle.sql`SELECT count(*)::int AS n FROM pg_locks
      WHERE NOT granted AND locktype = 'relation' AND relation = ${table}::regclass`;
    if ((row!.n as number) >= count) return;
    await new Promise((r) => setTimeout(r, 25));
  }
  throw new Error(`fewer than ${count} sessions wait for a lock on ${table}`);
}

/**
 * Holds `LOCK TABLE <table> IN <mode> MODE` in a test transaction until `release()`. Resolves once the lock
 * is held. `SHARE` blocks inserts and updates and lets reads through, so a request passes its pre-checks and
 * then queues at the write; take the connection from the pool of 5 (`startPg`) into account.
 */
export async function holdTableLock(
  pg: PgFixture,
  table: 'eval_cases' | 'eval_runs' | 'eval_run_results',
  mode: 'SHARE' | 'ACCESS EXCLUSIVE' = 'SHARE',
): Promise<{ release: () => Promise<void> }> {
  let release!: () => void;
  const gateOpen = new Promise<void>((r) => (release = r));
  let acquired!: () => void;
  const hasLock = new Promise<void>((r) => (acquired = r));
  const tx = pg.handle.sql.begin(async (sql) => {
    await sql.unsafe(`LOCK TABLE ${table} IN ${mode} MODE`);
    acquired();
    await gateOpen;
  });
  await hasLock;
  return {
    release: async () => {
      release();
      await tx;
    },
  };
}
