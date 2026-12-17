/** In-memory ports of the evals module. Application tests run without Postgres, Fastify or a model. */
import type { Clock } from '../../src/kernel/ports.js';
import type {
  AgentReader,
  EvalCaseChange,
  EvalCaseRepository,
  FindingSource,
  FindingView,
  EvalRunRepository,
  EvalRunSnapshot,
  ModelKeys,
  NewEvalCase,
  NewEvalRun,
  PrCaseLink,
  ProviderName,
  ReviewDiffSource,
  RunCaseSnapshot,
  RunLauncher,
  RunSnapshotRead,
  RunSnapshotReader,
} from '../../src/modules/evals/application/ports.js';
import { RunningRunConflict } from '../../src/modules/evals/application/ports.js';
import { caseExists, providerKeyMissing } from '../../src/modules/evals/domain/errors.js';
import type { CaseState, DiffSource, EvalCase } from '../../src/modules/evals/domain/case.js';

export const NOW = new Date('2026-12-17T10:00:00.000Z');

export function fixedClock(at: Date = NOW): Clock & { set(d: Date): void } {
  let current = at;
  return { now: () => current, set: (d) => void (current = d) };
}

/** A file section with one added line: new-side lines 1 to 4. */
export function section(path: string, added = 'added'): string {
  return [
    `diff --git a/${path} b/${path}`,
    `--- a/${path}`,
    `+++ b/${path}`,
    '@@ -1,3 +1,4 @@',
    ' ctx',
    `+${added}`,
    ' ctx2',
    ' ctx3',
  ].join('\n');
}

/** `a.tsx` first, so a substring match for `a.ts` would pick the wrong section. */
export const TWO_FILE_DIFF = `${section('a.tsx', 'tsx-line')}\n${section('a.ts', 'ts-line')}\n`;

export function findingView(patch: Partial<FindingView['finding']> & Partial<Omit<FindingView, 'finding'>> = {}): FindingView {
  const { agentId, pull, repoFullName, ...finding } = patch;
  return {
    finding: {
      id: 'f1',
      file: 'a.ts',
      startLine: 2,
      endLine: 2,
      severity: 'high',
      category: 'security',
      title: 'Unsafe call',
      kind: 'finding',
      accepted: true,
      dismissed: false,
      ...finding,
    },
    agentId: agentId === undefined ? 'agent-1' : agentId,
    pull: {
      id: 'pr-1',
      number: 42,
      title: 'Add a',
      author: 'ann',
      body: 'Body text',
      headSha: 'sha-1',
      lastReviewedSha: 'sha-1',
      ...pull,
    },
    repoFullName: repoFullName ?? 'acme/web',
  };
}

export class FakeFindingSource implements FindingSource {
  views = new Map<string, FindingView>();
  pulls = new Map<string, { repoFullName: string; number: number }>([['pr-1', { repoFullName: 'acme/web', number: 42 }]]);
  calls: string[] = [];

  constructor(...views: FindingView[]) {
    for (const v of views) this.views.set(v.finding.id, v);
  }

  async find(_workspaceId: string, findingId: string): Promise<FindingView | null> {
    this.calls.push(`find:${findingId}`);
    return this.views.get(findingId) ?? null;
  }

  async pullRef(_workspaceId: string, prId: string) {
    return this.pulls.get(prId) ?? null;
  }
}

export class FakeDiffSource implements ReviewDiffSource {
  constructor(public result: { diff: string; source: DiffSource } | null = { diff: TWO_FILE_DIFF, source: 'clone' }) {}
  calls = 0;
  async diffForPull() {
    this.calls++;
    return this.result;
  }
}

export class FakeAgents implements AgentReader {
  constructor(public agents: Record<string, string> = { 'agent-1': 'Security agent' }) {}
  async find(_workspaceId: string, agentId: string) {
    const name = this.agents[agentId];
    return name === undefined ? null : { id: agentId, name };
  }
}

export class InMemoryCaseRepository implements EvalCaseRepository {
  cases = new Map<string, EvalCase>();
  inserts = 0;
  /** Set to make `insert` lose a race: the finding already has a case that `findBySourceFinding` did not see. */
  hiddenWinner: EvalCase | null = null;
  private seq = 0;

  async findBySourceFinding(_w: string, findingId: string) {
    for (const c of this.cases.values()) if (c.provenance?.findingId === findingId && c !== this.hiddenWinner) return c;
    return null;
  }

  async insert(_w: string, n: NewEvalCase): Promise<EvalCase> {
    if (this.hiddenWinner) throw caseExists(this.hiddenWinner.id);
    this.inserts++;
    const c: EvalCase = { ...n, id: `case-${++this.seq}` };
    this.cases.set(c.id, c);
    return c;
  }

  async get(_w: string, id: string) {
    return this.cases.get(id) ?? null;
  }

  async update(_w: string, id: string, change: EvalCaseChange) {
    const c = this.cases.get(id);
    if (!c) return null;
    const next = { ...c, ...change };
    this.cases.set(id, next);
    return next;
  }

  async setState(_w: string, id: string, state: CaseState, updatedAt: Date) {
    const c = this.cases.get(id);
    if (!c) return null;
    const next = { ...c, state, updatedAt };
    this.cases.set(id, next);
    return next;
  }

  async delete(_w: string, id: string) {
    return this.cases.delete(id);
  }

  async listByPull(_w: string, repoFullName: string, prNumber: number): Promise<PrCaseLink[]> {
    return [...this.cases.values()]
      .filter((c) => c.provenance?.repo === repoFullName && c.provenance.prNumber === prNumber)
      .map((c) => ({ findingId: c.provenance!.findingId, caseId: c.id, agentId: c.agentId }));
  }
}

// ---- Runs (step 12) ----

export function evalCase(patch: Partial<EvalCase> = {}): EvalCase {
  return {
    id: 'case-1',
    agentId: 'agent-1',
    name: 'Case one',
    kind: 'must_find',
    state: 'confirmed',
    note: null,
    prNumber: 42,
    prTitle: 'Add a',
    prAuthor: 'ann',
    prBody: 'Body text',
    diff: section('a.ts'),
    expectations: [{ file: 'a.ts', startLine: 2, endLine: 2, severity: null, category: null, title: null }],
    provenance: null,
    contentHash: 'hash-1',
    createdAt: NOW,
    updatedAt: NOW,
    ...patch,
  };
}

export function runRead(patch: Partial<RunSnapshotRead> = {}): RunSnapshotRead {
  return {
    agent: {
      id: 'agent-1',
      name: 'Security agent',
      version: 3,
      provider: 'openai',
      model: 'gpt-x',
      systemPrompt: 'You review.',
      strategy: 'single-pass',
    },
    skills: [{ id: 'sk-1', name: 'Auth', version: 2, order: 0, text: '### Auth (rule)\n\nCheck auth.' }],
    cases: [evalCase()],
    ...patch,
  };
}

export class FakeRunSnapshotReader implements RunSnapshotReader {
  calls: { workspaceId: string; agentId: string; caseId?: string }[] = [];
  constructor(public result: RunSnapshotRead | null = runRead()) {}
  async read(workspaceId: string, agentId: string, caseId?: string) {
    this.calls.push({ workspaceId, agentId, caseId });
    return this.result;
  }
}

export class FakeModelKeys implements Pick<ModelKeys, 'ensureConfigured'> {
  checked: string[] = [];
  constructor(public missing: string[] = []) {}
  async ensureConfigured(provider: ProviderName) {
    this.checked.push(provider);
    if (this.missing.includes(provider)) throw providerKeyMissing(provider);
  }
}

export class InMemoryRunRepository implements EvalRunRepository {
  created: { workspaceId: string; run: NewEvalRun; results: RunCaseSnapshot[] }[] = [];
  /** Running run per agent id. */
  running = new Map<string, string>();
  /** Scripted `create` outcomes, consumed first; `conflict` throws, then `onConflict` may end the running run. */
  script: ('conflict' | 'ok')[] = [];
  onConflict: (() => void) | null = null;
  findRunningCalls = 0;
  private seq = 0;

  async create(workspaceId: string, run: NewEvalRun, results: RunCaseSnapshot[]) {
    const step = this.script.shift() ?? (this.running.has(run.agentId) ? 'conflict' : 'ok');
    if (step === 'conflict') {
      this.onConflict?.();
      throw new RunningRunConflict();
    }
    const id = `run-${++this.seq}`;
    this.created.push({ workspaceId, run, results });
    this.running.set(run.agentId, id);
    return id;
  }

  async findRunning(_w: string, agentId: string) {
    this.findRunningCalls++;
    const id = this.running.get(agentId);
    return id ? { id } : null;
  }
}

export class FakeRunLauncher implements RunLauncher {
  launched: EvalRunSnapshot[] = [];
  /** What `launch` returns; a never-settling promise models a held run. */
  behaviour: () => Promise<void> = () => new Promise<void>(() => {});
  async launch(snapshot: EvalRunSnapshot): Promise<void> {
    this.launched.push(snapshot);
    return this.behaviour();
  }
}
