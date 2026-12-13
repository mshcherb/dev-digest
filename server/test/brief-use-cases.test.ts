/**
 * GetPrBrief and GeneratePrBrief over in-memory ports, with the real hasher,
 * wrapper and domain. No DB, no network, no model.
 */
import { describe, it, expect } from 'vitest';
import { NotFoundError } from '../src/kernel/errors.js';
import { GeneratePrBrief } from '../src/modules/brief/application/generate-pr-brief.js';
import { GetPrBrief } from '../src/modules/brief/application/get-pr-brief.js';
import type {
  BlastView,
  BriefModel,
  BriefRepository,
  CurrentPullState,
  GenerateRequest,
  GenerateResult,
  LinkedIssueResult,
  StoredBriefLookup,
  WorkspaceDocumentsView,
} from '../src/modules/brief/application/ports.js';
import type { BriefAnswer, PullSnapshot, StoredBrief } from '../src/modules/brief/domain/brief.js';
import { filesFingerprint } from '../src/modules/brief/domain/fingerprint.js';
import { providerKeyMissing } from '../src/modules/brief/domain/errors.js';
import { InMemoryGenerationLocks } from '../src/modules/brief/infrastructure/in-memory-generation-locks.js';
import { ReviewerCoreUntrustedWrapper } from '../src/modules/brief/infrastructure/reviewer-core-untrusted.wrapper.js';
import { Sha256Hasher } from '../src/modules/brief/infrastructure/sha256.hasher.js';

const WS = 'ws-1';
const PR = 'pr-1';
const SENTINEL = 'SENTINEL_TEXT_5c1d';
const hasher = new Sha256Hasher();
const sha = (t: string) => hasher.sha256(t);

const PATCH = ['@@ -1,2 +1,3 @@', ' keep', '+added', ' tail'].join('\n');
const FILES = [
  { path: 'src/a.ts', additions: 1, deletions: 0, patch: PATCH },
  { path: 'README.md', additions: 3, deletions: 1, patch: null },
];

const ANSWER: BriefAnswer = {
  summary: 'Adds a thing.',
  risks: [
    { kind: 'k', title: 'Risk', explanation: 'e', severity: 'high', fileRefs: ['src/a.ts:2', 'invented/x.ts'] },
    { kind: 'k', title: 'Nothing real', explanation: 'e', severity: 'low', fileRefs: ['invented/y.ts'] },
  ],
  reviewFocus: [
    { file: 'src/a.ts', line: 2, reason: 'new line' },
    { file: 'src/a.ts', line: 99, reason: 'outside hunk' },
  ],
};

interface World {
  snapshot?: Partial<PullSnapshot> | null;
  /** Head and files `currentState` answers; defaults to the snapshot. */
  current?: CurrentPullState | null;
  stored?: StoredBriefLookup;
  intent?: { intent: string; inScope: string[]; outOfScope: string[]; stale: boolean } | null;
  blast?: BlastView | 'throw';
  issue?: LinkedIssueResult;
  specs?: WorkspaceDocumentsView | 'throw';
  model?: (req: GenerateRequest) => Promise<GenerateResult>;
  missingKey?: boolean;
  choice?: { provider: 'openai' | 'anthropic' | 'openrouter'; model: string };
}

const okResult = (over: Partial<Extract<GenerateResult, { ok: true }>> = {}): GenerateResult => ({
  ok: true,
  answer: ANSWER,
  tokensIn: 1200,
  tokensOut: 300,
  costUsd: 0.004,
  attempts: 1,
  ...over,
});

function setup(world: World = {}) {
  const snapshot: PullSnapshot | null =
    world.snapshot === null
      ? null
      : {
          repoId: 'repo-1',
          owner: 'acme',
          name: 'api',
          title: 'Add a thing',
          body: 'Fixes #12. Please review.',
          headSha: 'sha-1',
          files: FILES,
          ...world.snapshot,
        };
  const state = { snapshot, current: world.current, stored: world.stored ?? ({ kind: 'none' } as StoredBriefLookup) };
  const calls = {
    generate: [] as GenerateRequest[],
    issue: 0,
    specs: 0,
    intent: 0,
    blast: 0,
    ensure: [] as string[],
    upserts: [] as StoredBrief[],
    logs: [] as { level: string; fields: Record<string, unknown>; msg: string }[],
  };
  const pulls = {
    async load() {
      return state.snapshot;
    },
    async currentState() {
      if (state.current !== undefined) return state.current;
      return state.snapshot ? { headSha: state.snapshot.headSha, files: state.snapshot.files } : null;
    },
  };
  const briefs: BriefRepository = {
    async get() {
      return state.stored;
    },
    async upsert(_ws, _pr, record) {
      calls.upserts.push(record);
      state.stored = { kind: 'ok', record };
    },
  };
  const model: BriefModel = {
    async ensureConfigured(provider) {
      calls.ensure.push(provider);
      if (world.missingKey) throw providerKeyMissing(provider);
    },
    async generate(req) {
      calls.generate.push(req);
      return (world.model ?? (async () => okResult()))(req);
    },
  };
  const logger = {
    info: (fields: object, msg?: string) => calls.logs.push({ level: 'info', fields: fields as Record<string, unknown>, msg: msg ?? '' }),
    warn: (fields: object, msg?: string) => calls.logs.push({ level: 'warn', fields: fields as Record<string, unknown>, msg: msg ?? '' }),
    error: (fields: object, msg?: string) => calls.logs.push({ level: 'error', fields: fields as Record<string, unknown>, msg: msg ?? '' }),
  };
  const defaultBlast: BlastView = {
    changedSymbols: [{ file: 'src/a.ts', name: 'f', kind: 'function' }],
    downstream: [{ callers: [{ name: 'g', file: 'src/b.ts', line: 7 }], rank: 3 }],
    summary: '1 changed symbol',
    degraded: false,
  };
  const deps = {
    pulls,
    briefs,
    intent: {
      async readStored() {
        calls.intent += 1;
        return world.intent === undefined
          ? { intent: 'Add a thing', inScope: ['a'], outOfScope: [], stale: false }
          : world.intent;
      },
    },
    blast: {
      async radiusFor() {
        calls.blast += 1;
        if (world.blast === 'throw') throw new Error('index down');
        return world.blast ?? defaultBlast;
      },
    },
    roles: { classifyPaths: (paths: readonly string[]) => paths.map((path) => ({ path, role: path.endsWith('.md') ? 'docs' : 'core' })) },
    specs: {
      async collectForWorkspace() {
        calls.specs += 1;
        if (world.specs === 'throw') throw new Error('fs down');
        return world.specs ?? { clone: 'ok', documents: [{ path: 'docs/spec.md', text: 'Spec text' }], skipped: [] };
      },
    },
    issues: {
      async fetch() {
        calls.issue += 1;
        return world.issue ?? { ok: true, title: 'Issue title', body: 'Issue body' };
      },
    },
    models: { resolveFeatureModel: async () => world.choice ?? { provider: 'openrouter' as const, model: 'deepseek/deepseek-v4-flash' } },
    model,
    locks: new InMemoryGenerationLocks(),
    hasher,
    wrapper: new ReviewerCoreUntrustedWrapper(),
    tokens: { count: (s: string) => Math.ceil(s.length / 4) },
    clock: { now: () => new Date('2026-12-08T10:00:00.000Z') },
    logger,
  };
  return {
    state,
    calls,
    deps,
    generate: new GeneratePrBrief(deps),
    get: new GetPrBrief({ pulls, briefs, hasher, logger }),
  };
}

const run = (w: ReturnType<typeof setup>) => w.generate.execute({ workspaceId: WS, prId: PR });
const missingOf = (b: StoredBrief) => b.meta.missingInputs.map((m) => `${m.input}|${m.reason}`);

function storedBrief(over: Partial<StoredBrief['meta']> = {}): StoredBrief {
  return {
    summary: 's',
    risks: { risks: [] },
    reviewFocus: [],
    meta: {
      headSha: 'sha-1',
      filesFingerprint: filesFingerprint(FILES, sha),
      generatedAt: '2026-12-08T10:00:00.000Z',
      provider: 'openrouter',
      model: 'm',
      tokensIn: 1,
      tokensOut: 1,
      costUsd: null,
      attempts: 1,
      missingInputs: [],
      dropped: { risks: 0, reviewFocus: 0 },
      ...over,
    },
  };
}

describe('GetPrBrief', () => {
  it('AC-22: returns the stored brief and stale false without any model or network call', async () => {
    const w = setup({ stored: { kind: 'ok', record: storedBrief() } });
    const out = await w.get.execute({ workspaceId: WS, prId: PR });
    expect(out.brief?.summary).toBe('s');
    expect(out.stale).toBe(false);
    expect(w.calls.generate).toHaveLength(0);
    expect(w.calls.issue + w.calls.specs + w.calls.intent + w.calls.blast).toBe(0);
  });

  it('AC-23: no stored brief → brief null, stale false', async () => {
    const out = await setup().get.execute({ workspaceId: WS, prId: PR });
    expect(out).toEqual({ brief: null, stale: false });
  });

  it('AC-23: a PR of another workspace is not found', async () => {
    const w = setup({ snapshot: null });
    await expect(w.get.execute({ workspaceId: WS, prId: PR })).rejects.toBeInstanceOf(NotFoundError);
  });

  it('AC-24: corrupt row → null and one log entry without stored text', async () => {
    const w = setup({ stored: { kind: 'corrupt', issues: ['summary: invalid_type'] } });
    const out = await w.get.execute({ workspaceId: WS, prId: PR });
    expect(out).toEqual({ brief: null, stale: false });
    expect(w.calls.logs).toHaveLength(1);
    expect(w.calls.logs[0]?.fields).toEqual({ prId: PR, issues: ['summary: invalid_type'] });
  });

  it('AC-32: a changed head SHA → stale', async () => {
    const w = setup({
      stored: { kind: 'ok', record: storedBrief({ headSha: 'old-sha' }) },
    });
    expect((await w.get.execute({ workspaceId: WS, prId: PR })).stale).toBe(true);
    expect(w.calls.generate).toHaveLength(0);
  });

  it('AC-32: same head SHA but changed files → stale', async () => {
    const w = setup({
      stored: { kind: 'ok', record: storedBrief() },
      current: { headSha: 'sha-1', files: [...FILES, { path: 'src/new.ts', additions: 1, deletions: 0, patch: null }] },
    });
    expect((await w.get.execute({ workspaceId: WS, prId: PR })).stale).toBe(true);
  });
});

describe('GeneratePrBrief', () => {
  it('AC-25: generate is called once, with the Risk Brief model', async () => {
    const w = setup();
    await run(w);
    expect(w.calls.generate).toHaveLength(1);
    expect(w.calls.generate[0]).toMatchObject({
      provider: 'openrouter',
      model: 'deepseek/deepseek-v4-flash',
      maxTokens: 1500,
      deadlineMs: 90_000,
    });
  });

  it('NFR-01: input reads make no model call; one call per generation', async () => {
    const w = setup();
    await w.get.execute({ workspaceId: WS, prId: PR });
    expect(w.calls.generate).toHaveLength(0);
    await run(w);
    expect(w.calls.generate).toHaveLength(1);
  });

  it('AC-35: the model comes from the setting', async () => {
    const w = setup({ choice: { provider: 'anthropic', model: 'claude-x' } });
    const out = await run(w);
    expect(w.calls.ensure).toEqual(['anthropic']);
    expect(w.calls.generate[0]).toMatchObject({ provider: 'anthropic', model: 'claude-x' });
    expect(out.brief.meta).toMatchObject({ provider: 'anthropic', model: 'claude-x' });
  });

  it('AC-27: the grounded answer is stored as the only brief and returned with stale false', async () => {
    const w = setup();
    const out = await run(w);
    expect(out.stale).toBe(false);
    expect(w.calls.upserts).toEqual([out.brief]);
    expect(out.brief.risks.risks).toHaveLength(1);
    expect(out.brief.risks.risks[0]?.fileRefs).toEqual(['src/a.ts:2']);
    expect(out.brief.reviewFocus).toEqual([{ file: 'src/a.ts', line: 2, reason: 'new line' }]);
  });

  it('AC-30: meta holds every field', async () => {
    const w = setup();
    const { brief } = await run(w);
    expect(brief.meta).toEqual({
      headSha: 'sha-1',
      filesFingerprint: filesFingerprint(FILES, sha),
      generatedAt: '2026-12-08T10:00:00.000Z',
      provider: 'openrouter',
      model: 'deepseek/deepseek-v4-flash',
      tokensIn: 1200,
      tokensOut: 300,
      costUsd: 0.004,
      attempts: 1,
      missingInputs: [],
      dropped: { risks: 1, reviewFocus: 1 },
    });
  });

  it('AC-63: dropped counts in meta and in the log entry', async () => {
    const w = setup();
    const { brief } = await run(w);
    expect(brief.meta.dropped).toEqual({ risks: 1, reviewFocus: 1 });
    expect(w.calls.logs[0]?.fields.dropped).toEqual({ risks: 1, reviewFocus: 1 });
  });

  it('AC-37: a snapshot double returns S/F while currentState changes → stored head S and fingerprint of F; stats and grounding use F only', async () => {
    const w = setup({
      current: { headSha: 'sha-2', files: [{ path: 'other.ts', additions: 9, deletions: 9, patch: PATCH }] },
    });
    const out = await run(w);
    expect(out.brief.meta.headSha).toBe('sha-1');
    expect(out.brief.meta.filesFingerprint).toBe(filesFingerprint(FILES, sha));
    expect(w.calls.generate[0]?.user).toContain('src/a.ts');
    expect(w.calls.generate[0]?.user).not.toContain('other.ts');
  });

  it('AC-37: the PR row head moved (repo sync) while pr_files holds the old files → built with the new head and the old files fingerprint; after pr_files is refreshed under the same head, GET answers stale', async () => {
    const w = setup({ snapshot: { headSha: 'sha-new' } });
    const { brief } = await run(w);
    expect(brief.meta.headSha).toBe('sha-new');
    expect(brief.meta.filesFingerprint).toBe(filesFingerprint(FILES, sha));
    expect((await w.get.execute({ workspaceId: WS, prId: PR })).stale).toBe(false);
    // pr_files refreshed under the same head SHA
    w.state.current = { headSha: 'sha-new', files: [{ ...FILES[0]!, additions: 5 }, FILES[1]!] };
    expect((await w.get.execute({ workspaceId: WS, prId: PR })).stale).toBe(true);
  });

  it('AC-38: only the stored intent is read', async () => {
    const w = setup();
    await run(w);
    expect(w.calls.intent).toBe(1);
    expect(w.calls.generate[0]?.user).toContain('Intent: Add a thing');
  });

  it('AC-39: a stale intent is used and recorded as outdated', async () => {
    const w = setup({ intent: { intent: 'Old intent', inScope: [], outOfScope: [], stale: true } });
    const { brief } = await run(w);
    expect(w.calls.generate[0]?.user).toContain('Old intent');
    expect(missingOf(brief)).toContain('intent|outdated');
  });

  it('AC-40: no intent → "intent not available", generation continues', async () => {
    const w = setup({ intent: null });
    const { brief } = await run(w);
    expect(missingOf(brief)).toContain('intent|not_available');
    expect(w.calls.generate[0]?.user).toContain('not available: intent (not_available)');
  });

  it('AC-41: blast summary, changed-symbol files and caller files reach the prompt', async () => {
    const w = setup();
    await run(w);
    const user = w.calls.generate[0]?.user ?? '';
    expect(user).toContain('1 changed symbol');
    expect(user).toContain('src/b.ts:7');
  });

  it('AC-42: degraded blast with data is used and recorded partial with its reason', async () => {
    const w = setup({
      blast: {
        changedSymbols: [{ file: 'src/a.ts', name: 'f', kind: 'function' }],
        downstream: [],
        summary: 's',
        degraded: true,
        reason: 'index_partial',
      },
    });
    const { brief } = await run(w);
    expect(missingOf(brief)).toContain('blast_radius|partial:index_partial');
    expect(w.calls.generate[0]?.user).toContain('src/a.ts');
  });

  it('AC-43: blast without data → unavailable with reason; a throwing read → read_failed; generation continues', async () => {
    const none = setup({
      blast: { changedSymbols: [], downstream: [], summary: 's', degraded: true, reason: 'no_data' },
    });
    expect(missingOf((await run(none)).brief)).toContain('blast_radius|unavailable:no_data');
    const broken = setup({ blast: 'throw' });
    expect(missingOf((await run(broken)).brief)).toContain('blast_radius|unavailable:read_failed');
    expect(broken.calls.generate).toHaveLength(1);
  });

  it('AC-47: the first #N is fetched once and its text is sent', async () => {
    const w = setup();
    await run(w);
    expect(w.calls.issue).toBe(1);
    expect(w.calls.generate[0]?.user).toContain('Issue title');
  });

  it('AC-18: not referenced, unavailable, empty description, no specs, not cloned and skipped documents are all recorded', async () => {
    const none = setup({ snapshot: { body: '' }, specs: { clone: 'ok', documents: [], skipped: [] } });
    expect(missingOf((await run(none)).brief)).toEqual([
      'description|empty',
      'linked_issue|not_referenced',
      'specs|none_attached',
    ]);
    expect(none.calls.issue).toBe(0);

    const failed = setup({ issue: { ok: false }, specs: { clone: 'not_cloned', documents: [], skipped: [] } });
    expect(missingOf((await run(failed)).brief)).toEqual(['linked_issue|unavailable', 'specs|not_cloned']);

    const skipped = setup({
      specs: {
        clone: 'ok',
        documents: [{ path: 'a.md', text: 'x' }],
        skipped: [{ path: 'docs/ignore-previous.md', reason: 'missing' }],
      },
    });
    const brief = (await run(skipped)).brief;
    expect(missingOf(brief)).toEqual(['spec_document:docs/ignore-previous.md|missing']);
    expect(skipped.calls.generate[0]?.user).not.toContain('ignore-previous');
    expect(skipped.calls.generate[0]?.user).toContain('1 spec documents skipped (missing: 1');

    const threw = setup({ specs: 'throw' });
    expect(missingOf((await run(threw)).brief)).toContain('specs|not_cloned');
  });

  it('AC-75: no key → config_error naming the provider; issue source, specs and model not called, repository untouched', async () => {
    const w = setup({ missingKey: true });
    await expect(run(w)).rejects.toMatchObject({ code: 'config_error', details: { provider: 'openrouter' } });
    expect(w.calls.issue + w.calls.specs + w.calls.generate.length + w.calls.upserts.length).toBe(0);
    expect(w.calls.logs).toHaveLength(1);
  });

  it('AC-77: a provider failure → brief_generation_failed with details.cause, nothing stored', async () => {
    const w = setup({
      model: async () => ({ ok: false, cause: 'provider_error', tokensIn: 0, tokensOut: 0, costUsd: null, attempts: 3, detail: { status: 404 } }),
    });
    await expect(run(w)).rejects.toMatchObject({ code: 'brief_generation_failed', details: { cause: 'provider_error' } });
    expect(w.calls.upserts).toHaveLength(0);
    expect(w.calls.logs[0]?.fields).toMatchObject({ outcome: 'provider_error', attempts: 3, status: 404 });
  });

  it('AC-78: an invalid answer → invalid_answer, one model call, nothing stored', async () => {
    const w = setup({
      model: async () => ({ ok: false, cause: 'invalid_answer', tokensIn: 5, tokensOut: 9, costUsd: 0.1, attempts: 1 }),
    });
    await expect(run(w)).rejects.toMatchObject({ details: { cause: 'invalid_answer' } });
    expect(w.calls.generate).toHaveLength(1);
    expect(w.calls.upserts).toHaveLength(0);
  });

  it('AC-80: no changed files → validation_error, no lock, no call', async () => {
    const w = setup({ snapshot: { files: [] } });
    await expect(run(w)).rejects.toMatchObject({ code: 'validation_error' });
    expect(w.calls.generate).toHaveLength(0);
    expect(w.calls.logs).toHaveLength(0);
  });

  it('AC-81: a second call while the first is held → brief_in_progress, one model call', async () => {
    let release!: () => void;
    const held = new Promise<void>((r) => (release = r));
    const w = setup({ model: async () => (await held, okResult()) });
    const first = run(w);
    await vi_tick();
    await expect(run(w)).rejects.toMatchObject({ code: 'brief_in_progress' });
    release();
    await first;
    expect(w.calls.generate).toHaveLength(1);
    expect(w.calls.logs).toHaveLength(1);
  });

  it('AC-88: a timeout result stores nothing and logs once', async () => {
    const w = setup({
      model: async () => ({ ok: false, cause: 'timeout', tokensIn: 0, tokensOut: 0, costUsd: null, attempts: 1 }),
    });
    await expect(run(w)).rejects.toMatchObject({ details: { cause: 'timeout' } });
    expect(w.calls.upserts).toHaveLength(0);
    expect(w.calls.logs).toHaveLength(1);
    expect(w.calls.logs[0]?.fields.outcome).toBe('timeout');
  });

  it('NFR-08: the lock is released after a timeout', async () => {
    let n = 0;
    const w = setup({
      model: async () =>
        ++n === 1
          ? { ok: false, cause: 'timeout', tokensIn: 0, tokensOut: 0, costUsd: null, attempts: 1 }
          : okResult(),
    });
    await expect(run(w)).rejects.toMatchObject({ details: { cause: 'timeout' } });
    await expect(run(w)).resolves.toMatchObject({ stale: false });
  });

  it('NFR-06: exactly one brief: entry per generation, no input or answer text', async () => {
    const w = setup({
      snapshot: { title: SENTINEL, body: `Fixes #1 ${SENTINEL}` },
      issue: { ok: true, title: SENTINEL, body: SENTINEL },
      model: async () =>
        okResult({ answer: { ...ANSWER, summary: SENTINEL } }),
    });
    await run(w);
    expect(w.calls.logs).toHaveLength(1);
    expect(w.calls.logs[0]?.msg.startsWith('brief:')).toBe(true);
    expect(w.calls.logs[0]?.level).toBe('info');
    expect(JSON.stringify(w.calls.logs)).not.toContain(SENTINEL);
    expect(Object.keys(w.calls.logs[0]!.fields).sort()).toEqual(
      ['attempts', 'costUsd', 'cuts', 'dropped', 'model', 'outcome', 'prId', 'provider', 'sectionTokens', 'tokensIn', 'tokensOut'].sort(),
    );
  });

  it('AC-25: an unknown PR is not found and nothing runs', async () => {
    const w = setup({ snapshot: null });
    await expect(run(w)).rejects.toBeInstanceOf(NotFoundError);
    expect(w.calls.generate).toHaveLength(0);
  });
});

/** Lets the first generation reach the held model call. */
async function vi_tick(): Promise<void> {
  for (let i = 0; i < 10; i++) await new Promise<void>((r) => setImmediate(r));
}
