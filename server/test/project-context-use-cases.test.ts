import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { assemblePrompt } from '@devdigest/reviewer-core';
import { GetAgentContext, SetAgentContext } from '../src/modules/project-context/application/agent-context.js';
import { GetSkillContext, SetSkillContext } from '../src/modules/project-context/application/skill-context.js';
import { CollectWorkspaceDocuments } from '../src/modules/project-context/application/collect-workspace-documents.js';
import { CollectRunContext } from '../src/modules/project-context/application/collect-run-context.js';
import { ListProjectDocuments } from '../src/modules/project-context/application/list-documents.js';
import { GetProjectDocument } from '../src/modules/project-context/application/get-document.js';
import { ReviewerCoreContextSerializer } from '../src/modules/project-context/infrastructure/reviewer-core-context.serializer.js';
import type {
  ContextAttachmentRepository,
  DocumentSource,
  DocumentTokens,
  ReadResult,
  ScanResult,
  ScannedDocument,
} from '../src/modules/project-context/application/ports.js';

const WS = 'ws-1';
const REPO = 'repo-1';
const OTHER_REPO = 'repo-2';
const ROOT = '/clones/acme/app';

function entry(path: string, source: 'specs' | 'docs' | 'insights' = 'docs'): ScannedDocument {
  return { path, source, sizeBytes: 10, real: `${ROOT}/${path}`, mtimeMs: 1 };
}

class FakeSource implements DocumentSource {
  constructor(
    public files: Record<string, string | ReadResult>,
    public root: 'ok' | 'missing' | 'unreadable' = 'ok',
  ) {}
  async scan(): Promise<ScanResult> {
    if (this.root !== 'ok') return { ok: false, reason: this.root };
    return {
      ok: true,
      documents: Object.keys(this.files).map((p) => entry(p, p.startsWith('specs/') ? 'specs' : 'docs')),
    };
  }
  async read(_root: string, path: string): Promise<ReadResult> {
    const f = this.files[path];
    if (f === undefined) return { ok: false, reason: 'missing' };
    return typeof f === 'string' ? { ok: true, text: f } : f;
  }
  async checkRoot() {
    return this.root;
  }
}

/** Token counts of the listing come from this table (a stale cache in the AC-20 test). */
class FakeTokens implements DocumentTokens {
  constructor(public table: Record<string, number>) {}
  async count(_root: string, e: ScannedDocument) {
    return this.table[e.path] ?? 0;
  }
  forget() {}
}

class MemoryAttachments implements ContextAttachmentRepository {
  agent = new Map<string, string[]>();
  skill = new Map<string, string[]>();
  writes = 0;
  private key = (owner: string, repo: string) => `${owner}|${repo}`;
  async listForAgent(_w: string, id: string, repo: string) {
    return this.agent.get(this.key(id, repo)) ?? [];
  }
  async listForSkill(_w: string, id: string, repo: string) {
    return this.skill.get(this.key(id, repo)) ?? [];
  }
  async listForSkills(_w: string, ids: string[], repo: string) {
    return new Map(ids.map((id) => [id, this.skill.get(this.key(id, repo)) ?? []]));
  }
  async replaceForAgent(_w: string, id: string, repo: string, paths: readonly string[]) {
    this.writes++;
    this.agent.set(this.key(id, repo), [...paths]);
    return true;
  }
  async replaceForSkill(_w: string, id: string, repo: string, paths: readonly string[]) {
    this.writes++;
    this.skill.set(this.key(id, repo), [...paths]);
    return true;
  }
}

interface World {
  source: FakeSource;
  tokens: FakeTokens;
  attachments: MemoryAttachments;
  linked: { id: string; name: string }[];
  clonePath: string | null;
}

function world(files: Record<string, string | ReadResult>, tokens: Record<string, number> = {}): World {
  return {
    source: new FakeSource(files),
    tokens: new FakeTokens(tokens),
    attachments: new MemoryAttachments(),
    linked: [],
    clonePath: ROOT,
  };
}

function build(w: World, counter = { count: (t: string) => t.length }) {
  const repos = {
    getCheckout: async (_ws: string, id: string) =>
      id === REPO || id === OTHER_REPO
        ? { owner: 'acme', name: 'app', fullName: 'acme/app', clonePath: w.clonePath }
        : null,
  };
  const clones = { clonePathFor: () => ROOT };
  const agents = {
    getById: async (_ws: string, id: string) => (id === 'agent-1' ? { id } : undefined),
    promptSkillsFor: async () => w.linked,
  };
  const skills = {
    assertOwned: async (_ws: string, ids: string[]) => {
      if (ids.some((id) => !id.startsWith('skill-'))) throw new Error('skill_not_found');
    },
  };
  const serializer = new ReviewerCoreContextSerializer();
  const shared = { repos, clones, source: w.source, tokens: w.tokens, attachments: w.attachments };
  const getAgent = new GetAgentContext({ ...shared, agents });
  const getSkill = new GetSkillContext({ ...shared, skills, serializer });
  return {
    getAgent,
    setAgent: new SetAgentContext({ ...shared, agents, get: getAgent }),
    getSkill,
    setSkill: new SetSkillContext({ ...shared, skills, get: getSkill }),
    collect: new CollectRunContext({
      repos,
      clones,
      agents,
      attachments: w.attachments,
      source: w.source,
      tokens: counter,
    }),
    list: new ListProjectDocuments({
      repos,
      clones,
      source: w.source,
      tokens: w.tokens,
      usage: { usage: async () => new Map() },
    }),
    getDoc: new GetProjectDocument({
      repos,
      clones,
      source: w.source,
      tokens: w.tokens,
      usage: { usage: async () => new Map() },
    }),
  };
}

const agentInput = { workspaceId: WS, agentId: 'agent-1', repoId: REPO };

describe('project-context use cases', () => {
  it('AC-03: a disabled linked skill adds neither to N agents nor to M skills', async () => {
    // The read model counts enabled skills only; the disabled skill never reaches promptSkillsFor.
    const w = world({ 'docs/a.md': 'a', 'docs/c.md': 'c' }, { 'docs/a.md': 5, 'docs/c.md': 7 });
    w.attachments.skill.set('skill-off|' + REPO, ['docs/c.md']);
    const { getAgent } = build(w);
    const view = await getAgent.execute(agentInput);
    expect(view.attached).toEqual([]);
    expect(view.inherited).toEqual([]);
    expect(view.tokensTotal).toBe(0);
  });

  it('AC-07: clone_path null → repo_not_cloned; clone_path set but directory missing → repo_not_cloned; unreadable directory → repo_clone_unreadable', async () => {
    const w = world({ 'docs/a.md': 'a' });
    w.clonePath = null;
    await expect(build(w).list.execute({ workspaceId: WS, repoId: REPO })).rejects.toMatchObject({
      code: 'repo_not_cloned',
    });
    w.clonePath = ROOT;
    w.source.root = 'missing';
    await expect(build(w).list.execute({ workspaceId: WS, repoId: REPO })).rejects.toMatchObject({
      code: 'repo_not_cloned',
    });
    w.source.root = 'unreadable';
    await expect(build(w).list.execute({ workspaceId: WS, repoId: REPO })).rejects.toMatchObject({
      code: 'repo_clone_unreadable',
    });
    await expect(build(w).list.execute({ workspaceId: WS, repoId: 'nope' })).rejects.toMatchObject({
      code: 'not_found',
    });
  });

  it('AC-11: agent total equals the sum over the effective documents (shared fixture client/src/test/fixtures/project-context-effective-tokens.json, read with readFileSync)', async () => {
    const fixture = JSON.parse(
      readFileSync(
        fileURLToPath(new URL('../../client/src/test/fixtures/project-context-effective-tokens.json', import.meta.url)),
        'utf8',
      ),
    ) as {
      documents: { path: string; tokens: number }[];
      own: string[];
      skills: { id: string; name: string; enabled: boolean; linked: boolean; paths: string[] }[];
      expected: { effective_order: string[]; missing: string[]; tokens_total: number };
    };
    const w = world(
      Object.fromEntries(fixture.documents.map((d) => [d.path, 'text'])),
      Object.fromEntries(fixture.documents.map((d) => [d.path, d.tokens])),
    );
    w.attachments.agent.set(`agent-1|${REPO}`, fixture.own);
    for (const s of fixture.skills) w.attachments.skill.set(`${s.id}|${REPO}`, s.paths);
    w.linked = fixture.skills.filter((s) => s.linked && s.enabled).map((s) => ({ id: s.id, name: s.name }));
    const view = await build(w).getAgent.execute(agentInput);
    expect([...view.attached, ...view.inherited].map((r) => r.path)).toEqual(fixture.expected.effective_order);
    expect(view.attached.filter((r) => r.missing).map((r) => r.path)).toEqual(fixture.expected.missing);
    expect(view.tokensTotal).toBe(fixture.expected.tokens_total);
  });

  it('AC-18: disabled and unlinked skills contribute nothing; effective order is own, then skill order', async () => {
    const w = world({ 'docs/a.md': 'a', 'docs/b.md': 'b', 'docs/c.md': 'c', 'docs/d.md': 'd' });
    w.attachments.agent.set(`agent-1|${REPO}`, ['docs/b.md']);
    w.attachments.skill.set(`skill-1|${REPO}`, ['docs/a.md', 'docs/b.md']);
    w.attachments.skill.set(`skill-2|${REPO}`, ['docs/c.md']);
    w.attachments.skill.set(`skill-off|${REPO}`, ['docs/d.md']); // not linked or disabled
    w.linked = [
      { id: 'skill-1', name: 'One' },
      { id: 'skill-2', name: 'Two' },
    ];
    const run = await build(w).collect.execute(agentInput);
    expect(run.documents.map((d) => d.path)).toEqual(['docs/b.md', 'docs/a.md', 'docs/c.md']);
  });

  it('AC-20: tokens of a run document are counted on the text that was read, not on a stale listing count', async () => {
    const w = world({ 'docs/a.md': 'twelve chars' }, { 'docs/a.md': 999 });
    w.attachments.agent.set(`agent-1|${REPO}`, ['docs/a.md']);
    const run = await build(w).collect.execute(agentInput);
    expect(run.documents[0]!.tokens).toBe('twelve chars'.length);
    expect(run.tokens).toBe(12);
  });

  it('AC-20: missing, unreadable, too large and refused documents are skipped with a reason and the run continues', async () => {
    const w = world({
      'docs/ok.md': 'fine',
      'docs/bad.md': { ok: false, reason: 'unreadable' },
      'docs/huge.md': { ok: false, reason: 'too large' },
      'docs/link.md': { ok: false, reason: 'refused' },
    });
    w.attachments.agent.set(`agent-1|${REPO}`, ['docs/ok.md', 'docs/gone.md', 'docs/bad.md', 'docs/huge.md', 'docs/link.md']);
    const run = await build(w).collect.execute(agentInput);
    expect(run.documents.map((d) => d.path)).toEqual(['docs/ok.md']);
    expect(run.skipped).toEqual([
      { path: 'docs/gone.md', reason: 'missing' },
      { path: 'docs/bad.md', reason: 'unreadable' },
      { path: 'docs/huge.md', reason: 'too large' },
      { path: 'docs/link.md', reason: 'refused' },
    ]);
  });

  it('AC-20: a clone that is not cloned makes every document unreadable', async () => {
    const w = world({ 'docs/a.md': 'a' });
    w.clonePath = null;
    w.attachments.agent.set(`agent-1|${REPO}`, ['docs/a.md']);
    const run = await build(w).collect.execute(agentInput);
    expect(run.documents).toEqual([]);
    expect(run.skipped).toEqual([{ path: 'docs/a.md', reason: 'unreadable' }]);
  });

  it('AC-23: 8000, 6000, 3000 → first and third injected, second over budget', async () => {
    const w = world({ 'docs/a.md': 'a', 'docs/b.md': 'b', 'docs/c.md': 'c' });
    w.attachments.agent.set(`agent-1|${REPO}`, ['docs/a.md', 'docs/b.md', 'docs/c.md']);
    const sizes: Record<string, number> = { a: 8000, b: 6000, c: 3000 };
    const run = await build(w, { count: (t) => sizes[t]! }).collect.execute(agentInput);
    expect(run.documents.map((d) => d.path)).toEqual(['docs/a.md', 'docs/c.md']);
    expect(run.skipped).toEqual([{ path: 'docs/b.md', reason: 'over budget' }]);
    expect(run.tokens).toBe(11000);
  });

  it('AC-16: serialized equals assemblePrompt(...).assembly.specs for the same documents', async () => {
    const w = world({ 'docs/a.md': '# A', 'specs/b.md': 'text </untrusted> more' });
    w.attachments.skill.set(`skill-1|${REPO}`, ['docs/a.md', 'specs/b.md']);
    const view = await build(w).getSkill.execute({ workspaceId: WS, skillId: 'skill-1', repoId: REPO });
    const assembled = assemblePrompt({
      system: 's',
      diff: 'DIFF',
      specs: [
        { path: 'docs/a.md', text: '# A' },
        { path: 'specs/b.md', text: 'text </untrusted> more' },
      ],
    });
    expect(view.serialized).toBe(assembled.assembly.specs);
    expect(view.serialized).not.toBeNull();
  });

  it('AC-29: an attachment of another repository is neither injected nor skipped', async () => {
    const w = world({ 'docs/a.md': 'a' });
    w.attachments.agent.set(`agent-1|${OTHER_REPO}`, ['docs/a.md', 'docs/gone.md']);
    const run = await build(w).collect.execute(agentInput);
    expect(run.documents).toEqual([]);
    expect(run.skipped).toEqual([]);
    expect(run.effectiveCount).toBe(0);
  });

  it('AC-30: an undiscovered path is rejected and nothing is written', async () => {
    const w = world({ 'docs/a.md': 'a' });
    const { setAgent, setSkill } = build(w);
    await expect(
      setAgent.execute({ ...agentInput, paths: ['docs/a.md', '../x.md'] }),
    ).rejects.toMatchObject({ code: 'validation_error', details: { paths: ['../x.md'] } });
    await expect(
      setSkill.execute({ workspaceId: WS, skillId: 'skill-1', repoId: REPO, paths: ['docs/nope.md'] }),
    ).rejects.toMatchObject({ code: 'validation_error' });
    await expect(setAgent.execute({ ...agentInput, agentId: 'other', paths: [] })).rejects.toMatchObject({
      code: 'not_found',
    });
    await expect(setAgent.execute({ ...agentInput, repoId: 'nope', paths: [] })).rejects.toMatchObject({
      code: 'not_found',
    });
    await expect(setAgent.execute({ ...agentInput, paths: ['docs/a.md', 'docs/a.md'] })).rejects.toMatchObject({
      code: 'validation_error',
    });
    expect(w.attachments.writes).toBe(0);
  });

  it('AC-10: Set stores the order and returns it', async () => {
    const w = world({ 'docs/a.md': 'a', 'docs/b.md': 'b' }, { 'docs/a.md': 1, 'docs/b.md': 2 });
    const view = await build(w).setAgent.execute({ ...agentInput, paths: ['docs/b.md', 'docs/a.md'] });
    expect(view.attached.map((r) => r.path)).toEqual(['docs/b.md', 'docs/a.md']);
    expect(view.tokensTotal).toBe(3);
  });

  it('AC-31: a stored missing path stays, is flagged and is not counted', async () => {
    const w = world({ 'docs/a.md': 'a' }, { 'docs/a.md': 4 });
    w.attachments.agent.set(`agent-1|${REPO}`, ['docs/a.md', 'docs/gone.md']);
    const { getAgent, setAgent } = build(w);
    const view = await getAgent.execute(agentInput);
    expect(view.attached).toEqual([
      { path: 'docs/a.md', source: 'docs', tokens: 4, missing: false },
      { path: 'docs/gone.md', source: null, tokens: null, missing: true },
    ]);
    expect(view.tokensTotal).toBe(4);
    // Keeping the missing path in a saved list needs no new discovery, detaching works too.
    const kept = await setAgent.execute({ ...agentInput, paths: ['docs/gone.md'] });
    expect(kept.attached.map((r) => r.path)).toEqual(['docs/gone.md']);
  });

  it('AC-36: an own path is not repeated as inherited', async () => {
    const w = world({ 'docs/a.md': 'a', 'docs/b.md': 'b' }, { 'docs/a.md': 1, 'docs/b.md': 2 });
    w.attachments.agent.set(`agent-1|${REPO}`, ['docs/a.md']);
    w.attachments.skill.set(`skill-1|${REPO}`, ['docs/a.md', 'docs/b.md']);
    w.linked = [{ id: 'skill-1', name: 'One' }];
    const view = await build(w).getAgent.execute(agentInput);
    expect(view.attached.map((r) => r.path)).toEqual(['docs/a.md']);
    expect(view.inherited).toEqual([
      { path: 'docs/b.md', source: 'docs', tokens: 2, missing: false, skillId: 'skill-1', skillName: 'One' },
    ]);
  });

  it('AC-02: a document outside discovery is not_found; a discovered one returns its text', async () => {
    const w = world({ 'docs/a.md': '# A' }, { 'docs/a.md': 2 });
    const { getDoc } = build(w);
    await expect(getDoc.execute({ workspaceId: WS, repoId: REPO, path: '../x.md' })).rejects.toMatchObject({
      code: 'not_found',
    });
    const doc = await getDoc.execute({ workspaceId: WS, repoId: REPO, path: 'docs/a.md' });
    expect(doc.text).toBe('# A');
  });

  it('AC-24: the module has no LLM port: nothing here can call a model', async () => {
    const files = ['agent-context', 'skill-context', 'collect-run-context', 'list-documents', 'rescan-documents'];
    for (const f of files) {
      const src = readFileSync(
        fileURLToPath(new URL(`../src/modules/project-context/application/${f}.ts`, import.meta.url)),
        'utf8',
      );
      expect(src).not.toMatch(/llm|LLMProvider/i);
    }
  });
});

describe('CollectWorkspaceDocuments', () => {
  interface Setup {
    files?: Record<string, string | ReadResult>;
    agents?: { id: string; name: string }[];
    clonePath?: string | null;
    root?: 'ok' | 'missing' | 'unreadable';
    linked?: Record<string, { id: string; name: string }[]>;
  }
  function make(opts: Setup = {}) {
    const attachments = new MemoryAttachments();
    const source = new FakeSource(opts.files ?? {}, opts.root ?? 'ok');
    const collect = new CollectWorkspaceDocuments({
      repos: {
        getCheckout: async (_ws, id) =>
          id === REPO || id === OTHER_REPO
            ? {
                owner: 'acme',
                name: 'app',
                fullName: 'acme/app',
                clonePath: opts.clonePath === undefined ? ROOT : opts.clonePath,
              }
            : null,
      },
      clones: { clonePathFor: () => ROOT },
      agents: {
        getById: async (_ws, id) => ({ id }),
        listEnabled: async () => opts.agents ?? [],
        promptSkillsFor: async (_ws, agentId) => opts.linked?.[agentId] ?? [],
      },
      attachments,
      source,
    });
    return { attachments, collect };
  }
  const run = (c: ReturnType<typeof make>) => c.collect.execute({ workspaceId: WS, repoId: REPO });

  it('AC-50: a disabled agent and another repository\'s attachment contribute nothing', async () => {
    const c = make({
      files: { 'a.md': 'A', 'off.md': 'OFF', 'other.md': 'OTHER' },
      agents: [{ id: 'on', name: 'On' }],
    });
    c.attachments.agent.set('on|repo-1', ['a.md']);
    c.attachments.agent.set('on|repo-2', ['other.md']);
    c.attachments.agent.set('disabled|repo-1', ['off.md']);
    const out = await run(c);
    expect(out.clone).toBe('ok');
    expect(out.documents.map((d) => d.path)).toEqual(['a.md']);
    expect(out.skipped).toEqual([]);
  });

  it('AC-50: a document attached only to a linked enabled skill of an enabled agent is included at the skill\'s position', async () => {
    const c = make({
      files: { 'own.md': 'o', 'skill.md': 's', 'later.md': 'l' },
      agents: [{ id: 'ag', name: 'Ag' }],
      linked: { ag: [{ id: 'sk', name: 'Sk' }] },
    });
    c.attachments.agent.set('ag|repo-1', ['own.md']);
    c.attachments.skill.set('sk|repo-1', ['skill.md', 'later.md']);
    const out = await run(c);
    expect(out.documents.map((d) => d.path)).toEqual(['own.md', 'skill.md', 'later.md']);
  });

  it('AC-50: a document attached only to a disabled (or unlinked) skill is not included', async () => {
    const c = make({
      files: { 'own.md': 'o', 'dead.md': 'd' },
      agents: [{ id: 'ag', name: 'Ag' }],
      linked: { ag: [] },
    });
    c.attachments.agent.set('ag|repo-1', ['own.md']);
    c.attachments.skill.set('disabled-skill|repo-1', ['dead.md']);
    const out = await run(c);
    expect(out.documents.map((d) => d.path)).toEqual(['own.md']);
  });

  it('AC-50: agents are read in name-then-id order and a shared path keeps its first position', async () => {
    const c = make({
      files: { 'b.md': 'b', 'a.md': 'a', 'shared.md': 's' },
      agents: [
        { id: 'z', name: 'beta' },
        { id: 'y', name: 'alpha' },
        { id: 'x', name: 'Alpha' },
      ],
    });
    c.attachments.agent.set('z|repo-1', ['shared.md', 'b.md']);
    c.attachments.agent.set('y|repo-1', ['a.md', 'shared.md']);
    const out = await run(c);
    expect(out.documents.map((d) => d.path)).toEqual(['a.md', 'shared.md', 'b.md']);
  });

  it('AC-51: a deleted document is skipped with path and reason missing; other reasons are mapped', async () => {
    const c = make({
      files: {
        'ok.md': 'ok',
        'big.md': { ok: false, reason: 'too large' },
        'bad.md': { ok: false, reason: 'refused' },
      },
      agents: [{ id: 'ag', name: 'Ag' }],
    });
    c.attachments.agent.set('ag|repo-1', ['ok.md', 'gone.md', 'big.md', 'bad.md']);
    const out = await run(c);
    expect(out.documents.map((d) => d.path)).toEqual(['ok.md']);
    expect(out.skipped).toEqual([
      { path: 'gone.md', reason: 'missing' },
      { path: 'big.md', reason: 'too_large' },
      { path: 'bad.md', reason: 'refused' },
    ]);
  });

  it('AC-52: clone_path null, missing directory and unreadable directory → not_cloned', async () => {
    const empty = { clone: 'not_cloned', documents: [], skipped: [] };
    for (const opts of [
      { clonePath: null },
      { root: 'missing' as const },
      { root: 'unreadable' as const },
    ]) {
      const c = make({ ...opts, files: { 'a.md': 'A' }, agents: [{ id: 'ag', name: 'Ag' }] });
      c.attachments.agent.set('ag|repo-1', ['a.md']);
      expect(await run(c)).toEqual(empty);
    }
    expect(await make().collect.execute({ workspaceId: WS, repoId: 'unknown' })).toEqual(empty);
  });
});
