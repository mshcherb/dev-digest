/**
 * The eval runner: failures, aggregation, recovery and the end-of-run log line. No Docker, no
 * database, no network, no key: in-memory ports, a fake engine, or the real engine over a recording
 * `fetch` where a test speaks of a "provider call".
 */
import { describe, it, expect, vi } from 'vitest';
import type { CaseReviewResult, EngineCase, ModelUsage } from '../src/modules/evals/application/ports.js';
import { aggregate } from '../src/modules/evals/domain/metrics.js';
import { Transport, gate, held, never, ok, FAKE_KEYS, type Handler } from './helpers/evals-transport.js';
import {
  FakeCaseEngine,
  evalCase,
  numberedCases,
  realEngine,
  reviewAnswer,
  runHarness,
  runRead,
  section,
} from './helpers/evals-fakes.js';

const WS = 'ws-1';
const USAGE: ModelUsage = { tokensIn: 100, tokensOut: 20, costUsd: 0.01 };

const scored = (findings: { file: string; startLine: number; endLine: number }[] = [], usage = USAGE): CaseReviewResult => ({
  ok: true,
  kept: findings.map((f) => ({ ...f, severity: 'high', category: 'bug', title: 'T', rationale: 'R', suggestion: null, confidence: 0.8 })),
  dropped: [],
  usage,
});
const hit = { file: 'a.ts', startLine: 2, endLine: 2 };
const failed = (reason: Extract<CaseReviewResult, { ok: false }>['reason']): CaseReviewResult => ({
  ok: false,
  reason,
  usage: { tokensIn: 0, tokensOut: 0, costUsd: 0 },
});

async function runWith(
  cases = numberedCases(3),
  handler: ConstructorParameters<typeof FakeCaseEngine>[0] = () => scored([hit]),
) {
  const engine = new FakeCaseEngine(handler);
  const h = runHarness({ engine, read: runRead({ cases }) });
  const { runId } = await h.start.execute(WS, 'agent-1');
  await h.finished();
  return { ...h, engine, runId, stored: h.runs.runs.get(runId)! };
}

describe('EvalRunner: case failures', () => {
  it('AC-46: one failing case of three is stored as error and the metrics equal those of the two others', async () => {
    const withFailure = await runWith(numberedCases(3), ({ index }) => (index === 1 ? failed('provider_error') : scored([hit])));
    const twoOthers = await runWith([numberedCases(3)[0]!, numberedCases(3)[2]!], () => scored([hit]));

    expect(withFailure.stored.status).toBe('completed_with_errors');
    expect(withFailure.stored.results.get('case-2')).toMatchObject({ status: 'error', errorReason: 'provider_error' });
    expect(withFailure.stored.results.get('case-1')!.status).toBe('scored');
    expect(withFailure.stored.results.get('case-3')!.status).toBe('scored');
    // The failed case is left out of every metric; only the coverage counters differ.
    const a = withFailure.stored.finish!.metrics;
    const b = twoOthers.stored.finish!.metrics;
    expect({ ...a, errors: 0, total: 0 }).toEqual({ ...b, errors: 0, total: 0 });
    expect(a).toMatchObject({ scored: 2, errors: 1, total: 3 });
    // The other cases went on after the failure.
    expect(withFailure.engine.calls).toHaveLength(3);
  });

  it('AC-46: every engine failure reason is stored under its own name; an abort without a stopped run is internal, never timeout', async () => {
    const reasons = ['provider_error', 'invalid_answer', 'input_too_large', 'timeout', 'internal', 'aborted'] as const;
    const r = await runWith(numberedCases(6), ({ index }) => failed(reasons[index]!));
    const stored = reasons.map((_, i) => r.stored.results.get(`case-${i + 1}`)!.errorReason);
    expect(stored).toEqual(['provider_error', 'invalid_answer', 'input_too_large', 'timeout', 'internal', 'internal']);
    expect(r.stored.status).toBe('failed');
  });

  it('AC-47: a valid answer with no findings is a scored case with 0 findings, not an error', async () => {
    const cases = [evalCase({ id: 'c1', kind: 'must_not_flag' }), evalCase({ id: 'c2', kind: 'must_find' })];
    const r = await runWith(cases, () => scored([]));
    const clean = r.stored.results.get('c1')!;
    expect(clean).toMatchObject({ status: 'scored', errorReason: null });
    expect(clean.write).toMatchObject({ kept: [], score: { keptCount: 0, passed: true } });
    // A must_find case that got nothing is scored and failed, not an error.
    expect(r.stored.results.get('c2')).toMatchObject({ status: 'scored' });
    expect(r.stored.results.get('c2')!.write!.score).toMatchObject({ passed: false, matched: 0 });
    expect(r.stored.status).toBe('completed');
  });

  it('AC-48: all cases scored gives completed', async () => {
    const r = await runWith(numberedCases(2), () => scored([hit]));
    expect(r.stored).toMatchObject({ status: 'completed', failReason: null });
  });

  it('AC-48: some cases in error give completed_with_errors, with metrics', async () => {
    const r = await runWith(numberedCases(3), ({ index }) => (index === 0 ? failed('timeout') : scored([hit])));
    expect(r.stored).toMatchObject({ status: 'completed_with_errors', failReason: null });
    expect(r.stored.finish!.metrics).toMatchObject({ scored: 2, errors: 1, total: 3, recall: 1 });
  });

  it('AC-48: every case in error gives failed with no_case_scored', async () => {
    const r = await runWith(numberedCases(3), () => failed('provider_error'));
    expect(r.stored).toMatchObject({ status: 'failed', failReason: 'no_case_scored' });
  });

  it('AC-49: a failed run has null metrics, 0 counters, real coverage and real tokens', async () => {
    const r = await runWith(numberedCases(3), () => ({ ok: false, reason: 'provider_error', usage: USAGE }));
    const m = r.stored.finish!.metrics;
    expect(m).toMatchObject({ recall: null, precision: null, grounding: null, tp: 0, fp: 0, kept: 0, passed: 0, scored: 0, errors: 3, total: 3 });
    expect(r.stored.finish).toMatchObject({ tokensIn: 300, tokensOut: 60 });
  });

  it('AC-30: the engine gets the snapshot config, the frozen case fields and the session id eval:<run>:<case>, nothing else', async () => {
    const r = await runWith(numberedCases(2));
    const snap = r.snapshot();
    const first = r.engine.calls.find((c) => c.sessionId === `eval:${r.runId}:case-1`)!;
    expect(first.config).toBe(snap.config);
    const c1 = snap.cases[0]!;
    const expected: EngineCase = { diff: c1.diff, prNumber: c1.prNumber, prTitle: c1.prTitle, prAuthor: c1.prAuthor, prBody: c1.prBody };
    expect(first.evalCase).toEqual(expected);
    expect(r.engine.calls.map((c) => c.sessionId).sort()).toEqual([`eval:${r.runId}:case-1`, `eval:${r.runId}:case-2`]);
  });

  it('NFR-05: known costs are summed, an unknown one makes the run cost incomplete, all unknown gives null', async () => {
    const costs = [0.1, null, 0.2];
    const part = await runWith(numberedCases(3), ({ index }) => scored([hit], { ...USAGE, costUsd: costs[index]! }));
    expect(part.stored.finish!.costUsd).toBeCloseTo(0.3);
    expect(part.stored.finish!.costComplete).toBe(false);
    expect(part.stored.results.get('case-2')!.write!.costUsd).toBeNull();

    const none = await runWith(numberedCases(2), () => scored([hit], { ...USAGE, costUsd: null }));
    expect(none.stored.finish!.costUsd).toBeNull();
    expect(none.stored.finish!.costComplete).toBe(false);

    const real = await runWith(numberedCases(2), () => scored([hit], { ...USAGE, costUsd: 0 }));
    expect(real.stored.finish!.costUsd).toBe(0);
    expect(real.stored.finish!.costComplete).toBe(true);
  });
});

describe('EvalRunner: store failures and unexpected errors (AC-52)', () => {
  /** Cases 1 to 3 start together and are held; case 4 and 5 must never start. */
  async function heldRun(configure: (h: ReturnType<typeof runHarness>) => void, release: (g: ReturnType<typeof gate>[]) => void) {
    const gates = [gate(), gate(), gate()];
    const engine = new FakeCaseEngine(async ({ index, signal }) => {
      const g = gates[index];
      if (!g) return scored([hit]);
      await new Promise<void>((resolve) => {
        void g.promise.then(resolve);
        signal.addEventListener('abort', () => resolve(), { once: true });
      });
      return signal.aborted ? failed('aborted') : scored([hit]);
    });
    const h = runHarness({ engine, read: runRead({ cases: numberedCases(5) }) });
    configure(h);
    const { runId } = await h.start.execute(WS, 'agent-1');
    await vi.waitFor(() => expect(engine.calls).toHaveLength(3));
    release(gates);
    await h.finished();
    return { ...h, engine, runId, stored: h.runs.runs.get(runId)! };
  }

  it('AC-52: a store that throws once starts no later case, aborts the cases in flight and fails the run', async () => {
    const r = await heldRun(
      (h) => h.runs.failSaveAt.add(1),
      (g) => g[0]!.release(),
    );
    expect(r.engine.calls).toHaveLength(3);
    expect(r.engine.calls.filter((c) => c.signal.aborted)).toHaveLength(3);
    expect(r.stored).toMatchObject({ status: 'failed', failReason: 'store_failed' });
    // Nothing of the aborted cases was written; every unfinished result is closed by the final write.
    expect(r.runs.saveCalls).toHaveLength(0);
    expect([...r.stored.results.values()].map((x) => [x.status, x.errorReason])).toEqual(Array(5).fill(['error', 'internal']));
    expect(r.stored.finish!.metrics).toMatchObject({ recall: null, scored: 0, errors: 5, total: 5 });
    expect(r.logger.lines).toHaveLength(1);
    expect(r.logger.lines[0]!.obj).toMatchObject({ status: 'failed', fail_reason: 'store_failed' });
  });

  it('AC-52: an unexpected error of the engine fails the run as internal, aborts the cases in flight and starts no later case', async () => {
    const engine = new FakeCaseEngine(async ({ index, signal }) => {
      if (index === 0) throw new Error('boom');
      await new Promise<void>((resolve) => signal.addEventListener('abort', () => resolve(), { once: true }));
      return failed('aborted');
    });
    const h = runHarness({ engine, read: runRead({ cases: numberedCases(5) }) });
    const { runId } = await h.start.execute(WS, 'agent-1');
    await h.finished();
    expect(engine.calls).toHaveLength(3);
    expect(h.runs.runs.get(runId)).toMatchObject({ status: 'failed', failReason: 'internal' });
    expect(h.logger.lines).toHaveLength(1);
    expect(h.logger.lines[0]!.obj).toMatchObject({ status: 'failed', fail_reason: 'internal' });
  });

  it('AC-52: when the final write throws too, no rejection, the run stays running for the recovery and one line says failed', async () => {
    const engine = new FakeCaseEngine(() => scored([hit]));
    const h = runHarness({ engine, read: runRead({ cases: numberedCases(2) }) });
    h.runs.failFinish = true;
    const { runId } = await h.start.execute(WS, 'agent-1');
    await expect(h.finished()).resolves.toBeUndefined();
    expect(h.runs.runs.get(runId)!.status).toBe('running');
    expect(h.logger.lines).toHaveLength(1);
    expect(h.logger.lines[0]!.obj).toMatchObject({ status: 'failed', fail_reason: 'store_failed' });

    // AC-50 closes it at the next start; the scored results stay.
    await expect(h.recovery.execute()).resolves.toBe(1);
    expect(h.runs.runs.get(runId)).toMatchObject({ status: 'failed', failReason: 'interrupted' });
    expect(h.runs.runs.get(runId)!.results.get('case-1')!.status).toBe('scored');
  });
});

describe('EvalRunner: parallelism (NFR-03)', () => {
  it('NFR-03: seven cases are never more than 3 open at once, and all of them are scored', async () => {
    const gates = Array.from({ length: 7 }, () => gate());
    const engine = new FakeCaseEngine(async ({ index }) => {
      await gates[index]!.promise;
      return scored([hit]);
    });
    const h = runHarness({ engine, read: runRead({ cases: numberedCases(7) }) });
    const { runId } = await h.start.execute(WS, 'agent-1');
    await vi.waitFor(() => expect(engine.calls).toHaveLength(3));
    expect(engine.open).toBe(3);
    for (let i = 0; i < 4; i++) {
      gates[i]!.release();
      await vi.waitFor(() => expect(engine.calls).toHaveLength(Math.min(7, 4 + i)));
      expect(engine.open).toBeLessThanOrEqual(3);
    }
    gates.forEach((g) => g.release());
    await h.finished();
    expect(engine.maxOpen).toBe(3);
    expect(h.runs.runs.get(runId)).toMatchObject({ status: 'completed' });
    expect(h.runs.runs.get(runId)!.finish!.metrics.scored).toBe(7);
  });
});

describe('EvalRunner: a run closed by somebody else (AC-50)', () => {
  // Four cases: three requests are sent at once, the fourth waits for a worker.
  async function closedRun() {
    const g = gate();
    const seenAbort: boolean[] = [];
    const watch =
      (h: Handler): Handler =>
      (req, signal) => {
        signal?.addEventListener('abort', () => seenAbort.push(true), { once: true });
        return h(req, signal);
      };
    const transport = new Transport(
      held(g, ok(reviewAnswer([{}]))),
      watch(never),
      watch(never),
      ok(reviewAnswer([{}])),
    );
    const read = runRead({ cases: numberedCases(4) });
    read.agent.provider = 'openrouter';
    const h = runHarness({ engine: realEngine(transport), read });
    const { runId } = await h.start.execute(WS, 'agent-1');
    await vi.waitFor(() => expect(transport.seen).toHaveLength(3));
    return { ...h, transport, g, seenAbort, runId };
  }

  it('AC-50: recovery during a held run: one released answer is not stored, the other requests are aborted, the fourth case is never sent, one log line', async () => {
    const r = await closedRun();
    await expect(r.recovery.execute()).resolves.toBe(1);
    expect(r.runs.runs.get(r.runId)).toMatchObject({ status: 'failed', failReason: 'interrupted' });

    r.g.release();
    await r.finished();

    expect(r.transport.seen).toHaveLength(3);
    // The runner learned of the closure only when a case ended: that write answered run_closed.
    expect(r.runs.saveCalls).toEqual([{ runId: r.runId, caseId: expect.any(String), outcome: 'run_closed' }]);
    expect(r.runs.finishCalls).toEqual([]);
    expect(r.seenAbort).toHaveLength(2);
    const stored = r.runs.runs.get(r.runId)!;
    expect(stored).toMatchObject({ status: 'failed', failReason: 'interrupted' });
    expect([...stored.results.values()].every((x) => x.status === 'error' && x.errorReason === 'interrupted')).toBe(true);
    // The recovery wrote the only line; the runner wrote none.
    expect(r.logger.lines).toHaveLength(1);
    expect(r.logger.lines[0]!.obj).toMatchObject({ run_id: r.runId, status: 'failed', fail_reason: 'interrupted', cases_total: 4 });
  });

  it('AC-50: finished results are kept by the recovery, unfinished ones become error / interrupted, and a new run is allowed', async () => {
    const engine = new FakeCaseEngine(async ({ index, signal }) => {
      if (index === 0) return scored([hit]);
      await new Promise<void>((resolve) => signal.addEventListener('abort', () => resolve(), { once: true }));
      return failed('aborted');
    });
    const h = runHarness({ engine, read: runRead({ cases: numberedCases(3) }) });
    const { runId } = await h.start.execute(WS, 'agent-1');
    await vi.waitFor(() => expect(h.runs.runs.get(runId)!.results.get('case-1')!.status).toBe('scored'));

    await h.recovery.execute();
    const stored = h.runs.runs.get(runId)!;
    expect(stored.results.get('case-1')!.status).toBe('scored');
    expect(stored.results.get('case-2')).toMatchObject({ status: 'error', errorReason: 'interrupted' });
    expect(stored.results.get('case-3')).toMatchObject({ status: 'error', errorReason: 'interrupted' });
    expect(h.runs.running.has('agent-1')).toBe(false);
    await expect(h.start.execute(WS, 'agent-1')).resolves.toBeDefined();
  });

  it('AC-50: a failing recovery never throws', async () => {
    const h = runHarness({ engine: new FakeCaseEngine(() => scored()) });
    h.runs.closeInterrupted = async () => {
      throw new Error('db down');
    };
    await expect(h.recovery.execute()).resolves.toBe(0);
    expect(h.logger.lines).toHaveLength(1);
    expect(h.logger.lines[0]!.level).toBe('warn');
  });

  it('AC-50: a run whose own recovery failed gets one warn with its id only, the others are closed and counted', async () => {
    const h = runHarness({ engine: new FakeCaseEngine(() => scored()) });
    // Two runs left `running` by a crash: one whose recovery fails, one that recovers.
    const aId = await h.runs.create(WS, { agentId: 'agent-1', scope: 'full', startedAt: new Date('2026-12-17T10:00:00.000Z') } as never, []);
    const a = { runId: aId };
    h.runs.failRecoveryOf.add(a.runId);
    const b = await h.runs.create(WS, { agentId: 'agent-2', scope: 'full', startedAt: new Date('2026-12-17T10:00:00.000Z') } as never, []);
    await expect(h.recovery.execute()).resolves.toBe(1);

    expect(h.runs.runs.get(a.runId)!.status).toBe('running');
    expect(h.runs.runs.get(b)!.status).toBe('failed');
    const warns = h.logger.lines.filter((l) => l.level === 'warn');
    expect(warns).toHaveLength(1);
    // Only the run id and a fixed text: no error text, no PR content.
    expect(warns[0]!.obj).toEqual({ run_id: a.runId });
    expect(warns[0]!.msg).toBe('eval run recovery failed for one run');
    expect(h.logger.lines.filter((l) => l.level === 'info')).toHaveLength(1);
  });
});

describe('EvalRunner: the provider and the log (AC-26, AC-35, NFR-01, NFR-08)', () => {
  it('AC-35: the provider double gets only the case requests, one valid answer per case, each with the fake key and its session id', async () => {
    const transport = new Transport(ok(reviewAnswer([{}])));
    const read = runRead({ cases: numberedCases(3) });
    read.agent.provider = 'openrouter';
    const h = runHarness({ engine: realEngine(transport), read });
    const { runId } = await h.start.execute(WS, 'agent-1');
    await h.finished();

    // NFR-01: one answer per case, one request each.
    expect(transport.seen).toHaveLength(3);
    for (const req of transport.seen) {
      expect(req.headers.authorization).toBe(`Bearer ${FAKE_KEYS.openrouter}`);
      const text = JSON.stringify(req.body);
      expect(text).toMatch(/ADDED-[123]/);
      for (const banned of ['## Stated intent', '## Project context', '## Repo skeleton', '## Callers of changed symbols']) {
        expect(text).not.toContain(banned);
      }
    }
    expect(transport.seen.map((r) => r.body.session_id).sort()).toEqual([1, 2, 3].map((n) => `eval:${runId}:case-${n}`));
    expect(h.runs.runs.get(runId)).toMatchObject({ status: 'completed' });
  });

  it('NFR-08: one log line with the listed fields and none of the sentinel texts, also when a store fails', async () => {
    const S = { diff: 'DIFF_SENTINEL_1', prompt: 'PROMPT_SENTINEL_2', pr: 'PR_SENTINEL_3', finding: 'FINDING_SENTINEL_4', skill: 'SKILL_SENTINEL_5' };
    const cases = numberedCases(3, () => ({ diff: section('a.ts', S.diff), prTitle: S.pr, prBody: S.pr }));
    const read = runRead({ cases });
    read.agent.systemPrompt = S.prompt;
    read.skills = [{ ...read.skills[0]!, text: S.skill }];
    const fakeEngine = () =>
      new FakeCaseEngine(() => ({
        ok: true,
        kept: [{ ...hit, severity: 'high', category: 'bug', title: S.finding, rationale: S.finding, suggestion: null, confidence: 0.5 }],
        dropped: [],
        usage: USAGE,
      }));

    for (const storeFails of [false, true]) {
      const h = runHarness({ engine: fakeEngine(), read });
      // A store error that carries the case text, as a database error with its parameters would.
      if (storeFails) h.runs.failSaveAt.add(2);
      const saveResult = h.runs.saveResult.bind(h.runs);
      h.runs.saveResult = async (w, id, r) => {
        try {
          return await saveResult(w, id, r);
        } catch {
          throw new Error(`insert failed with params ${S.diff} ${S.finding} ${S.pr} ${S.prompt}`);
        }
      };
      await h.start.execute(WS, 'agent-1');
      await h.finished();
      expect(h.logger.lines).toHaveLength(1);
      const line = h.logger.lines[0]!;
      const everything = JSON.stringify(line);
      for (const text of Object.values(S)) expect(everything).not.toContain(text);
      expect(Object.keys(line.obj).sort()).toEqual(
        ['agent_id', 'cases_error', 'cases_scored', 'cases_total', 'cost_complete', 'cost_usd', 'duration_ms', 'fail_reason', 'run_id', 'scope', 'status', 'tokens_in', 'tokens_out'].sort(),
      );
      expect(line.obj).toMatchObject({ agent_id: 'agent-1', scope: 'full', cases_total: 3 });
      expect(line.obj.status).toBe(storeFails ? 'failed' : 'completed');
    }
  });

  it('NFR-08: the aggregate of a log line equals the run totals', async () => {
    const r = await runWith(numberedCases(2), () => scored([hit]));
    const line = r.logger.lines[0]!.obj;
    expect(line).toMatchObject({ run_id: r.runId, cases_scored: 2, cases_error: 0, tokens_in: 200, tokens_out: 40 });
    expect(aggregate([]).total).toBe(0);
  });
});
