/** In-memory ports of the evals module. Application tests run without Postgres, Fastify or a model. */
import type { Clock, Logger } from '../../src/kernel/ports.js';
import { aggregate, type CaseOutcome } from '../../src/modules/evals/domain/metrics.js';
import { nullMetrics } from '../../src/modules/evals/domain/run-status.js';
import type {
  AgentReader,
  CaseResultWrite,
  CaseReviewEngine,
  CaseReviewResult,
  ClosedRun,
  CloseInterruptedResult,
  EngineCase,
  EngineConfig,
  RunFinish,
  WriteOutcome,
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
import { EvalRunner } from '../../src/modules/evals/application/eval-runner.js';
import { RecoverInterruptedRuns } from '../../src/modules/evals/application/recover-interrupted-runs.js';
import { StartEvalRun } from '../../src/modules/evals/application/start-eval-run.js';
import { Sha256Hasher } from '../../src/modules/evals/infrastructure/sha256.hasher.js';
import { ReviewerCoreCaseEngine } from '../../src/modules/evals/infrastructure/reviewer-core-case.engine.js';
import { taskLine } from '../../src/modules/reviews/helpers.js';
import { ManualTimer } from './manual-timer.js';
import { FAKE_KEYS, type Transport } from './evals-transport.js';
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

  async edit(_w: string, id: string, plan: (current: EvalCase) => EvalCaseChange) {
    const c = this.cases.get(id);
    if (!c) return null;
    const next = { ...c, ...plan(c) };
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

export interface StoredResult {
  status: 'pending' | 'scored' | 'error';
  errorReason: string | null;
  write: CaseResultWrite | null;
}
export interface StoredRun {
  workspaceId: string;
  run: NewEvalRun;
  status: 'running' | 'completed' | 'completed_with_errors' | 'failed';
  failReason: string | null;
  finish: RunFinish | null;
  results: Map<string, StoredResult>;
}

export class InMemoryRunRepository implements EvalRunRepository {
  created: { workspaceId: string; run: NewEvalRun; results: RunCaseSnapshot[] }[] = [];
  /** Running run per agent id. */
  running = new Map<string, string>();
  /** Scripted `create` outcomes, consumed first; `conflict` throws, then `onConflict` may end the running run. */
  script: ('conflict' | 'ok')[] = [];
  onConflict: (() => void) | null = null;
  findRunningCalls = 0;
  /** Stored state per run id, with the status the repository keeps. */
  runs = new Map<string, StoredRun>();
  /** Every `saveResult` / `finish` call, including the ones that changed nothing. */
  saveCalls: { runId: string; caseId: string; outcome: WriteOutcome }[] = [];
  finishCalls: { runId: string; outcome: WriteOutcome | 'threw'; end: RunFinish }[] = [];
  /** 1-based numbers of `saveResult` calls that throw (a store failure). */
  failSaveAt = new Set<number>();
  failFinish = false;
  private seq = 0;
  private saves = 0;

  async create(workspaceId: string, run: NewEvalRun, results: RunCaseSnapshot[]) {
    const step = this.script.shift() ?? (this.running.has(run.agentId) ? 'conflict' : 'ok');
    if (step === 'conflict') {
      this.onConflict?.();
      throw new RunningRunConflict();
    }
    const id = `run-${++this.seq}`;
    this.created.push({ workspaceId, run, results });
    this.running.set(run.agentId, id);
    this.runs.set(id, {
      workspaceId,
      run,
      status: 'running',
      failReason: null,
      finish: null,
      results: new Map(results.map((r) => [r.caseId, { status: 'pending', errorReason: null, write: null }])),
    });
    return id;
  }

  async findRunning(_w: string, agentId: string) {
    this.findRunningCalls++;
    const id = this.running.get(agentId);
    return id ? { id } : null;
  }

  async saveResult(_w: string, runId: string, result: CaseResultWrite): Promise<WriteOutcome> {
    this.saves++;
    if (this.failSaveAt.has(this.saves)) throw new Error('store down');
    const run = this.runs.get(runId);
    const outcome: WriteOutcome = run?.status === 'running' ? 'applied' : 'run_closed';
    this.saveCalls.push({ runId, caseId: result.caseId, outcome });
    if (run && outcome === 'applied') {
      run.results.set(result.caseId, { status: result.status, errorReason: result.errorReason, write: result });
    }
    return outcome;
  }

  async finish(_w: string, runId: string, end: RunFinish): Promise<WriteOutcome> {
    if (this.failFinish) {
      this.finishCalls.push({ runId, outcome: 'threw', end });
      throw new Error('store down');
    }
    const run = this.runs.get(runId);
    const outcome: WriteOutcome = run?.status === 'running' ? 'applied' : 'run_closed';
    this.finishCalls.push({ runId, outcome, end });
    if (run && outcome === 'applied') {
      run.status = end.status;
      run.failReason = end.failReason;
      run.finish = end;
      for (const r of run.results.values()) if (r.status === 'pending') Object.assign(r, { status: 'error', errorReason: 'internal' });
      this.running.delete(run.run.agentId);
    }
    return outcome;
  }

  /** Run ids whose recovery fails (their own transaction); they stay `running`. */
  failRecoveryOf = new Set<string>();

  async closeInterrupted(finishedAt: Date, startedBefore?: Date): Promise<CloseInterruptedResult> {
    const closed: ClosedRun[] = [];
    const failedRunIds: string[] = [];
    for (const [runId, run] of this.runs) {
      if (run.status !== 'running') continue;
      if (startedBefore && !(run.run.startedAt < startedBefore)) continue;
      if (this.failRecoveryOf.has(runId)) {
        failedRunIds.push(runId);
        continue;
      }
      for (const r of run.results.values()) if (r.status === 'pending') Object.assign(r, { status: 'error', errorReason: 'interrupted' });
      const outcomes: CaseOutcome[] = [...run.results.values()].map((r) => ({
        kind: 'must_find',
        status: r.status === 'scored' ? 'scored' : 'error',
        score: r.write?.score ?? null,
        tokensIn: r.write?.tokensIn ?? 0,
        tokensOut: r.write?.tokensOut ?? 0,
        costUsd: r.write ? r.write.costUsd : null,
      }));
      const agg = aggregate(outcomes);
      const metrics = nullMetrics(outcomes);
      run.status = 'failed';
      run.failReason = 'interrupted';
      this.running.delete(run.run.agentId);
      closed.push({
        runId,
        workspaceId: run.workspaceId,
        agentId: run.run.agentId,
        scope: run.run.scope,
        caseCount: metrics.total,
        scored: metrics.scored,
        errors: metrics.errors,
        tokensIn: agg.tokensIn,
        tokensOut: agg.tokensOut,
        costUsd: agg.costUsd,
        costComplete: agg.costComplete,
        durationMs: Math.max(0, finishedAt.getTime() - run.run.startedAt.getTime()),
      });
    }
    return { closed, failedRunIds };
  }
}

export interface LogLine {
  level: 'info' | 'warn' | 'error';
  obj: Record<string, unknown>;
  msg?: string;
}

export class RecordingLogger implements Logger {
  lines: LogLine[] = [];
  info(obj: object, msg?: string) {
    this.lines.push({ level: 'info', obj: obj as Record<string, unknown>, msg });
  }
  warn(obj: object, msg?: string) {
    this.lines.push({ level: 'warn', obj: obj as Record<string, unknown>, msg });
  }
  error(obj: object, msg?: string) {
    this.lines.push({ level: 'error', obj: obj as Record<string, unknown>, msg });
  }
}

/** A review engine double. `handler` decides per call; it sees the signal, so a held call can be aborted. */
export class FakeCaseEngine implements CaseReviewEngine {
  calls: { config: EngineConfig; evalCase: EngineCase; sessionId: string; signal: AbortSignal }[] = [];
  open = 0;
  maxOpen = 0;
  constructor(public handler: (call: { index: number; sessionId: string; evalCase: EngineCase; signal: AbortSignal }) => Promise<CaseReviewResult> | CaseReviewResult) {}

  async review(config: EngineConfig, evalCase: EngineCase, sessionId: string, signal: AbortSignal): Promise<CaseReviewResult> {
    this.calls.push({ config, evalCase, sessionId, signal });
    this.open++;
    this.maxOpen = Math.max(this.maxOpen, this.open);
    try {
      return await this.handler({ index: this.calls.length - 1, sessionId, evalCase, signal });
    } finally {
      this.open--;
    }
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

// ---- Runner harness (step 13) ----

/** A model answer in the review schema, with the findings given. */
export function reviewAnswer(findings: { file?: string; line?: number; title?: string }[] = []) {
  return {
    verdict: 'comment',
    summary: 'S',
    score: findings.length === 0 ? 95 : 70,
    findings: findings.map((f, i) => ({
      id: `f${i}`,
      severity: 'WARNING',
      category: 'bug',
      title: f.title ?? 'T',
      file: f.file ?? 'a.ts',
      start_line: f.line ?? 2,
      end_line: f.line ?? 2,
      rationale: 'R',
      suggestion: null,
      confidence: 0.8,
    })),
  };
}

/** The real engine over a recording `fetch` and a manual timer: the requests it sends are the provider calls. */
export function realEngine(transport: Transport, timer = new ManualTimer()) {
  return new ReviewerCoreCaseEngine({
    keys: { ensureConfigured: async () => undefined, keyFor: async (p) => FAKE_KEYS[p] },
    timer,
    fetch: transport.fetch,
    estimateCost: () => null,
    promptFormat: { taskLine },
  });
}

/** `n` confirmed cases with their own diff text, so a request can be traced to its case. */
export function numberedCases(n: number, patch: (i: number) => Partial<EvalCase> = () => ({})): EvalCase[] {
  return Array.from({ length: n }, (_, i) =>
    evalCase({ id: `case-${i + 1}`, name: `Case ${i + 1}`, contentHash: `h${i + 1}`, diff: section('a.ts', `ADDED-${i + 1}`), ...patch(i) }),
  );
}

/** StartEvalRun, EvalRunner and the recovery over in-memory ports. `finished()` settles when the runner has returned. */
export function runHarness(opts: { engine: CaseReviewEngine; read?: RunSnapshotRead }) {
  const reader = new FakeRunSnapshotReader(opts.read ?? runRead({ cases: numberedCases(3) }));
  const keys = new FakeModelKeys();
  const runs = new InMemoryRunRepository();
  const logger = new RecordingLogger();
  const clock = fixedClock();
  const runner = new EvalRunner({ engine: opts.engine, runs, clock, logger });
  let done: Promise<void> = Promise.resolve();
  let snapshot: EvalRunSnapshot | null = null;
  const launcher: RunLauncher = {
    launch: (s) => {
      snapshot = s;
      done = runner.execute(s);
      return done;
    },
  };
  const start = new StartEvalRun({ reader, keys, runs, launcher, hasher: new Sha256Hasher(), clock });
  const recovery = new RecoverInterruptedRuns({ runs, clock, logger });
  return { reader, keys, runs, logger, clock, runner, start, recovery, finished: () => done, snapshot: () => snapshot as EvalRunSnapshot };
}
