/**
 * Shared setup of the PR brief integration suites (`brief.it.test.ts`,
 * `brief-transport.it.test.ts`): a recording, abort-aware model transport, counting
 * `overrides.llm` doubles that throw on any call, a recording logger and one
 * `buildApp` factory. No real key, no network, no live model: every secret is a fake,
 * GitHub is the mock, and the model transport is a double behind `overrides.brief.fetch`.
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
import { buildApp } from '../../src/app.js';
import { loadConfig, type AppConfig } from '../../src/platform/config.js';
import * as t from '../../src/db/schema.js';
import {
  MockEmbedder,
  MockGitClient,
  MockGitHubClient,
  MockSecretsProvider,
  type MockGitHubOptions,
} from '../../src/adapters/mocks.js';
import type { BlastResult, RepoIntel } from '../../src/modules/repo-intel/types.js';

// ---------------------------------------------------------------- fixtures

/** Obviously fake keys: they only have to be non-empty. */
export const FAKE_KEYS = {
  OPENAI_API_KEY: 'sk-fake-openai-not-a-key',
  ANTHROPIC_API_KEY: 'sk-ant-fake-not-a-key',
  OPENROUTER_API_KEY: 'sk-or-fake-not-a-key',
};

export type ProviderId = 'openai' | 'anthropic' | 'openrouter';

/** Patch with new-side lines 1 (context), 2 (added) and 3 (context). */
export const PATCH_A = '@@ -1,2 +1,3 @@\n a\n+b\n c';

export interface FileSpec {
  path: string;
  additions: number;
  deletions: number;
  patch: string | null;
}

export const DEFAULT_FILES: FileSpec[] = [
  { path: 'src/a.ts', additions: 1, deletions: 0, patch: PATCH_A },
  { path: 'src/b.ts', additions: 2, deletions: 1, patch: null },
  { path: 'README.md', additions: 3, deletions: 0, patch: '@@ -0,0 +1,3 @@\n+x\n+y\n+z' },
];

export const GOOD_ANSWER = {
  summary: 'Adds b to a and touches the readme.',
  risks: [
    {
      kind: 'logic',
      title: 'New line in a',
      explanation: 'The added line changes what a returns.',
      severity: 'high',
      file_refs: ['src/a.ts:2'],
    },
  ],
  review_focus: [
    { file: 'src/a.ts', line: 2, reason: 'the added line' },
    { file: 'src/b.ts', line: null, reason: 'no patch available' },
  ],
};

// ---------------------------------------------------------------- transport

export interface Seen {
  url: string;
  headers: Record<string, string>;
  body: Record<string, unknown>;
}
export type Handler = (req: Seen, signal: AbortSignal | undefined) => Promise<Response> | Response;

export const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

function abortError(): Error {
  return Object.assign(new Error('The operation was aborted'), { name: 'AbortError' });
}

/** Rejects like real `fetch` when the request's signal aborts. */
export function untilAbort<T>(signal: AbortSignal | undefined, work: Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    if (signal?.aborted) return reject(abortError());
    signal?.addEventListener('abort', () => reject(abortError()), { once: true });
    work.then(resolve, reject);
  });
}

/** Never answers; rejects when the request is aborted. */
export const never: Handler = (_req, signal) =>
  untilAbort(signal, new Promise<Response>(() => undefined));

/** A connection failure: no response at all. */
export const connectionError: Handler = () => {
  throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNRESET' } });
};

/** Headers arrive at once, the body never finishes; it errors when the signal aborts. */
export const stalledBody: Handler = (_req, signal) => {
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      signal?.addEventListener('abort', () => controller.error(abortError()), { once: true });
    },
  });
  return new Response(stream, { status: 200, headers: { 'content-type': 'application/json' } });
};

export const isAnthropic = (url: string): boolean => url.includes('anthropic.com');

/** A successful answer in the wire shape of the provider the URL belongs to. */
export function successResponse(
  url: string,
  answer: unknown = GOOD_ANSWER,
  usageExtra: Record<string, unknown> = {},
): Response {
  if (isAnthropic(url)) {
    return json(200, {
      id: 'msg_1',
      type: 'message',
      role: 'assistant',
      model: 'claude-x',
      content: [{ type: 'tool_use', id: 'tu_1', name: 'submit_brief', input: answer }],
      stop_reason: 'tool_use',
      stop_sequence: null,
      usage: { input_tokens: 1000, output_tokens: 200 },
    });
  }
  return json(200, {
    id: 'chatcmpl-1',
    object: 'chat.completion',
    created: 1,
    model: 'm',
    choices: [
      {
        index: 0,
        message: { role: 'assistant', content: typeof answer === 'string' ? answer : JSON.stringify(answer) },
        finish_reason: 'stop',
      },
    ],
    usage: { prompt_tokens: 1000, completion_tokens: 200, total_tokens: 1200, ...usageExtra },
  });
}

export const ok = (answer: unknown = GOOD_ANSWER, usageExtra: Record<string, unknown> = {}): Handler =>
  (req) => successResponse(req.url, answer, usageExtra);

/** A truncated answer: the provider stopped at the token limit. */
export const truncatedAnswer: Handler = (req) =>
  isAnthropic(req.url)
    ? json(200, {
        id: 'msg_1',
        type: 'message',
        role: 'assistant',
        model: 'claude-x',
        content: [{ type: 'tool_use', id: 'tu_1', name: 'submit_brief', input: { summary: 'cut' } }],
        stop_reason: 'max_tokens',
        stop_sequence: null,
        usage: { input_tokens: 1000, output_tokens: 1500 },
      })
    : json(200, {
        id: 'c',
        object: 'chat.completion',
        created: 1,
        model: 'm',
        choices: [{ index: 0, message: { role: 'assistant', content: '{"summary":"cut' }, finish_reason: 'length' }],
        usage: { prompt_tokens: 1000, completion_tokens: 1500, total_tokens: 2500 },
      });

/** An answer that is valid JSON of the wrong shape. */
export const invalidAnswer: Handler = (req) => successResponse(req.url, { summary: 7, nonsense: true });

/**
 * The model transport double: records every request and answers with the handler of that
 * index (the last one repeats). `set` replaces the handlers between steps of a test.
 */
export class Transport {
  readonly seen: Seen[] = [];
  private handlers: Handler[] = [ok()];

  set(...handlers: Handler[]): void {
    this.handlers = handlers;
  }

  readonly fetch: typeof fetch = async (input, init) => {
    const headers: Record<string, string> = {};
    new Headers(init?.headers).forEach((v, k) => {
      headers[k] = v;
    });
    const entry: Seen = {
      url: String(input instanceof Request ? input.url : input),
      headers,
      body: JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>,
    };
    this.seen.push(entry);
    const handler = this.handlers[Math.min(this.seen.length - 1, this.handlers.length - 1)]!;
    return handler(entry, init?.signal ?? undefined);
  };

  /** The text of the user message of request `n` (OpenAI and Anthropic wire shapes). */
  userText(n = 0): string {
    const body = this.seen[n]?.body as
      | { messages?: { role: string; content: unknown }[] }
      | undefined;
    const user = body?.messages?.find((m) => m.role === 'user');
    return typeof user?.content === 'string' ? user.content : JSON.stringify(user?.content ?? '');
  }
}

/** A promise a test settles by hand: holds a request until `release` is called. */
export function gate(): { promise: Promise<void>; release: () => void } {
  let release!: () => void;
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release };
}

// ---------------------------------------------------------------- doubles

/** An `LLMProvider` that counts and throws: any `container.llm(...)` use is a test failure. */
export class ThrowingLlm implements LLMProvider {
  calls: string[] = [];
  constructor(readonly id: ProviderId) {}
  private boom(method: string): never {
    this.calls.push(method);
    throw new Error(`unexpected ${this.id}.${method} call in a brief suite`);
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

export interface LogEntry {
  level: 'info' | 'warn' | 'error';
  obj: Record<string, unknown>;
  msg: string;
}

export class RecordingLogger {
  entries: LogEntry[] = [];
  info(obj: object, msg = ''): void {
    this.entries.push({ level: 'info', obj: obj as Record<string, unknown>, msg });
  }
  warn(obj: object, msg = ''): void {
    this.entries.push({ level: 'warn', obj: obj as Record<string, unknown>, msg });
  }
  error(obj: object, msg = ''): void {
    this.entries.push({ level: 'error', obj: obj as Record<string, unknown>, msg });
  }
  /** The `brief:` generation lines. */
  get briefLines(): LogEntry[] {
    return this.entries.filter((e) => e.msg.startsWith('brief:'));
  }
}

export const BLAST_FULL: BlastResult = {
  changedSymbols: [{ file: 'src/a.ts', name: 'helper', kind: 'function' }],
  callers: [
    { file: 'src/caller.ts', symbol: 'run', viaSymbol: 'helper', line: 10, rank: 0.5 },
    { file: 'src/other.ts', symbol: 'go', viaSymbol: 'helper', line: 4, rank: 0.2 },
  ],
  impactedEndpoints: [],
  indexedSha: 'abc',
};

export const BLAST_NO_DATA: BlastResult = {
  changedSymbols: [],
  callers: [],
  impactedEndpoints: [],
  degraded: true,
  reason: 'no_data',
};

export const BLAST_PARTIAL: BlastResult = { ...BLAST_FULL, degraded: true, reason: 'index_partial' };

// ---------------------------------------------------------------- the app

export interface BriefHarness {
  app: FastifyInstance;
  timer: ManualTimer;
  transport: Transport;
  logger: RecordingLogger;
  github: MockGitHubClient;
  llm: Record<ProviderId, ThrowingLlm>;
  /** What the repo-intel stub answers to `getBlastRadius`; an `Error` makes it throw. */
  blast: { current: BlastResult | Error };
  /** Total calls on the three `overrides.llm` doubles. */
  llmCalls(): number;
  close(): Promise<void>;
}

export interface HarnessOptions {
  pg: PgFixture;
  cloneRoot: string;
  github?: MockGitHubOptions;
  /** Keys the secrets provider knows; default all three fakes. */
  keys?: Partial<Record<string, string>>;
  blast?: BlastResult | Error;
  /** Replaces the whole config (the rate-limit test runs as `production`). */
  config?: AppConfig;
}

export async function buildBriefApp(opts: HarnessOptions): Promise<BriefHarness> {
  const timer = new ManualTimer();
  const transport = new Transport();
  const logger = new RecordingLogger();
  const github = new MockGitHubClient(opts.github);
  const llm = {
    openai: new ThrowingLlm('openai'),
    anthropic: new ThrowingLlm('anthropic'),
    openrouter: new ThrowingLlm('openrouter'),
  };
  const blast: { current: BlastResult | Error } = { current: opts.blast ?? BLAST_FULL };
  const repoIntel = {
    getBlastRadius: async (): Promise<BlastResult> => {
      if (blast.current instanceof Error) throw blast.current;
      return blast.current;
    },
  } as unknown as RepoIntel;

  const app = await buildApp({
    config: opts.config ?? loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv),
    db: opts.pg.handle.db,
    overrides: {
      embedder: new MockEmbedder(),
      git: new MockGitClient({ cloneRoot: opts.cloneRoot }),
      github,
      secrets: new MockSecretsProvider(opts.keys ?? FAKE_KEYS),
      llm,
      repoIntel,
      brief: { fetch: transport.fetch, timer, logger },
    },
  });
  await app.ready();
  return {
    app,
    timer,
    transport,
    logger,
    github,
    llm,
    blast,
    llmCalls: () => llm.openai.calls.length + llm.anthropic.calls.length + llm.openrouter.calls.length,
    close: () => app.close(),
  };
}

// ---------------------------------------------------------------- database rows

export async function addRepo(
  pg: PgFixture,
  workspaceId: string,
  name: string,
  clonePath: string | null,
): Promise<string> {
  const [row] = await pg.handle.db
    .insert(t.repos)
    .values({ workspaceId, owner: 'acme', name, fullName: `acme/${name}`, clonePath })
    .returning();
  return row!.id;
}

export interface PrOptions {
  number: number;
  title?: string;
  body?: string;
  headSha?: string;
  branch?: string;
  files?: FileSpec[];
}

export async function addPr(
  pg: PgFixture,
  workspaceId: string,
  repoId: string,
  opts: PrOptions,
): Promise<string> {
  const [pr] = await pg.handle.db
    .insert(t.pullRequests)
    .values({
      workspaceId,
      repoId,
      number: opts.number,
      title: opts.title ?? 'Add b to a',
      author: 'dev',
      branch: opts.branch ?? 'feat/x',
      base: 'main',
      headSha: opts.headSha ?? 'head-1',
      body: opts.body ?? 'Adds b.',
    })
    .returning();
  await setFiles(pg, pr!.id, opts.files ?? DEFAULT_FILES);
  return pr!.id;
}

/** Replaces the `pr_files` rows of a PR (what `GET /pulls/:id` does on a refresh). */
export async function setFiles(pg: PgFixture, prId: string, files: FileSpec[]): Promise<void> {
  const { db } = pg.handle;
  await db.delete(t.prFiles).where(eq(t.prFiles.prId, prId));
  if (files.length > 0) await db.insert(t.prFiles).values(files.map((f) => ({ prId, ...f })));
}

export async function storedBriefJson(pg: PgFixture, prId: string): Promise<unknown> {
  const [row] = await pg.handle.db.select().from(t.prBrief).where(eq(t.prBrief.prId, prId));
  return row?.json;
}

/** Forgets the Risk Brief model setting so the registry default applies again. */
export async function clearFeatureModels(pg: PgFixture, workspaceId: string): Promise<void> {
  await pg.handle.db
    .delete(t.settings)
    .where(and(eq(t.settings.workspaceId, workspaceId), eq(t.settings.key, 'feature_models')));
}
