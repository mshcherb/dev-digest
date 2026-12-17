/** In-memory ports of the evals module. Application tests run without Postgres, Fastify or a model. */
import type { Clock } from '../../src/kernel/ports.js';
import type {
  AgentReader,
  EvalCaseChange,
  EvalCaseRepository,
  FindingSource,
  FindingView,
  NewEvalCase,
  PrCaseLink,
  ReviewDiffSource,
} from '../../src/modules/evals/application/ports.js';
import { caseExists } from '../../src/modules/evals/domain/errors.js';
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
