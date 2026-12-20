import { describe, it, expect, vi } from 'vitest';
import { StartEvalRun } from '../src/modules/evals/application/start-eval-run.js';
import { Sha256Hasher } from '../src/modules/evals/infrastructure/sha256.hasher.js';
import { EVAL_MAX_CASES_PER_RUN } from '../src/modules/evals/domain/constants.js';
import { Transport, gate, held, ok } from './helpers/evals-transport.js';
import {
  numberedCases,
  realEngine,
  reviewAnswer,
  runHarness,
  FakeModelKeys,
  FakeRunLauncher,
  FakeRunSnapshotReader,
  InMemoryRunRepository,
  NOW,
  evalCase,
  fixedClock,
  runRead,
  section,
} from './helpers/evals-fakes.js';

const WS = 'ws-1';

function setup(opts: { read?: ReturnType<typeof runRead> | null; missingKeys?: string[] } = {}) {
  const reader = new FakeRunSnapshotReader(opts.read === undefined ? runRead() : opts.read);
  const keys = new FakeModelKeys(opts.missingKeys);
  const runs = new InMemoryRunRepository();
  const launcher = new FakeRunLauncher();
  const start = new StartEvalRun({ reader, keys, runs, launcher, hasher: new Sha256Hasher(), clock: fixedClock() });
  return { reader, keys, runs, launcher, start };
}

const manyCases = (n: number) => Array.from({ length: n }, (_, i) => evalCase({ id: `case-${i + 1}`, contentHash: `h${i}` }));

describe('StartEvalRun', () => {
  it('AC-24: returns the run id while the launcher is still held, with a full run of all confirmed cases', async () => {
    const t = setup({ read: runRead({ cases: manyCases(3) }) });
    // The launcher never settles; the use case must not wait for it.
    const out = await t.start.execute(WS, 'agent-1');
    expect(out).toEqual({ runId: 'run-1' });
    expect(t.launcher.launched).toHaveLength(1);
    expect(t.runs.created[0]!.run.scope).toBe('full');
    expect(t.runs.created[0]!.results.map((r) => r.caseId)).toEqual(['case-1', 'case-2', 'case-3']);
  });

  it('AC-24: a launcher that rejects does not fail the start', async () => {
    const t = setup();
    t.launcher.behaviour = () => Promise.reject(new Error('boom'));
    await expect(t.start.execute(WS, 'agent-1')).resolves.toEqual({ runId: 'run-1' });
    await new Promise((r) => setImmediate(r));
  });

  it('AC-25: a named confirmed case gives a single run of that case only', async () => {
    const c = evalCase({ id: 'case-9' });
    const t = setup({ read: runRead({ cases: [c] }) });
    await t.start.execute(WS, 'agent-1', 'case-9');
    expect(t.reader.calls).toEqual([{ workspaceId: WS, agentId: 'agent-1', caseId: 'case-9' }]);
    expect(t.runs.created[0]!.run.scope).toBe('single');
    expect(t.runs.created[0]!.results.map((r) => r.caseId)).toEqual(['case-9']);
    expect(t.launcher.launched[0]!.cases).toHaveLength(1);
  });

  it('AC-25: a named case that is not the agent\'s gives 404 and no run', async () => {
    const t = setup({ read: null });
    await expect(t.start.execute(WS, 'agent-1', 'other')).rejects.toMatchObject({ code: 'not_found' });
    expect(t.runs.created).toEqual([]);
    expect(t.launcher.launched).toEqual([]);
  });

  it('AC-26: every snapshot field is stored, and equals what the launcher gets, when the launcher is called', async () => {
    const read = runRead({ cases: [evalCase({ id: 'c1', prBody: null, prAuthor: null, prNumber: null }), evalCase({ id: 'c2', kind: 'must_not_flag' })] });
    const t = setup({ read });
    let storedAtLaunch: unknown = null;
    t.launcher.behaviour = () => {
      storedAtLaunch = t.runs.created.length;
      return new Promise<void>(() => {});
    };
    await t.start.execute(WS, 'agent-1');

    // The run is stored before the first model call can happen.
    expect(storedAtLaunch).toBe(1);
    const stored = t.runs.created[0]!;
    expect(stored.workspaceId).toBe(WS);
    expect(stored.run).toMatchObject({
      agentId: 'agent-1',
      agentName: 'Security agent',
      agentVersion: 3,
      scope: 'full',
      provider: 'openai',
      model: 'gpt-x',
      strategy: 'single-pass',
      systemPrompt: 'You review.',
      caseCount: 2,
      startedAt: NOW,
    });
    expect(stored.run.skills).toEqual(read.skills);
    expect(stored.run.fingerprint).toMatch(/^[0-9a-f]{64}$/);
    expect(stored.run.datasetVersion).toMatch(/^[0-9a-f]{64}$/);
    expect(stored.results).toEqual([
      {
        caseId: 'c1', position: 0, name: 'Case one', kind: 'must_find', contentHash: 'hash-1',
        prNumber: null, prTitle: 'Add a', prAuthor: null, prBody: null,
        diff: read.cases[0]!.diff, expectations: read.cases[0]!.expectations,
      },
      {
        caseId: 'c2', position: 1, name: 'Case one', kind: 'must_not_flag', contentHash: 'hash-1',
        prNumber: 42, prTitle: 'Add a', prAuthor: 'ann', prBody: 'Body text',
        diff: read.cases[1]!.diff, expectations: read.cases[1]!.expectations,
      },
    ]);
    const snap = t.launcher.launched[0]!;
    expect(snap).toEqual({
      runId: 'run-1',
      workspaceId: WS,
      agentId: 'agent-1',
      scope: 'full',
      startedAt: NOW,
      config: { provider: 'openai', model: 'gpt-x', systemPrompt: 'You review.', strategy: 'single-pass', skills: [read.skills[0]!.text] },
      skills: read.skills,
      cases: stored.results,
    });
  });

  it('AC-26: the snapshot comes from one read call of the reader', async () => {
    const t = setup();
    await t.start.execute(WS, 'agent-1');
    expect(t.reader.calls).toHaveLength(1);
  });

  it('AC-29: another skill body, order or name changes the fingerprint; an agent rename and the same texts do not', async () => {
    const fp = async (read: ReturnType<typeof runRead>) => {
      const t = setup({ read });
      await t.start.execute(WS, 'agent-1');
      return t.runs.created[0]!.run.fingerprint;
    };
    const base = runRead();
    const a = await fp(base);
    // Same agent version, another skill body.
    const body = await fp({ ...base, skills: [{ ...base.skills[0]!, text: '### Auth (rule)\n\nCheck auth twice.' }] });
    const renamed = await fp({ ...base, agent: { ...base.agent, name: 'Renamed agent' } });
    const sameTextOtherVersion = await fp({ ...base, skills: [{ ...base.skills[0]!, version: 9 }] });
    const twoSkills = [
      { id: 's1', name: 'A', version: 1, order: 0, text: 'A text' },
      { id: 's2', name: 'B', version: 1, order: 1, text: 'B text' },
    ];
    const ordered = await fp({ ...base, skills: twoSkills });
    const swapped = await fp({ ...base, skills: [twoSkills[1]!, twoSkills[0]!] });
    const unlinked = await fp({ ...base, skills: [] });

    expect(body).not.toBe(a);
    expect(ordered).not.toBe(swapped);
    expect(unlinked).not.toBe(a);
    expect(renamed).toBe(a);
    expect(sameTextOtherVersion).toBe(a);
  });

  it('AC-31: a running run gives eval_run_in_progress with its id and no launch', async () => {
    const t = setup();
    t.runs.running.set('agent-1', 'run-live');
    await expect(t.start.execute(WS, 'agent-1')).rejects.toMatchObject({
      code: 'eval_run_in_progress',
      details: { run_id: 'run-live' },
    });
    expect(t.launcher.launched).toEqual([]);
    expect(t.runs.created).toEqual([]);
  });

  it('AC-31: a single-case request is refused too while a full run is running', async () => {
    const t = setup();
    t.runs.running.set('agent-1', 'run-live');
    await expect(t.start.execute(WS, 'agent-1', 'case-1')).rejects.toMatchObject({ code: 'eval_run_in_progress' });
  });

  it('AC-31: when the running run ended between the conflict and the read, the insert is tried once more', async () => {
    const t = setup();
    t.runs.script = ['conflict', 'ok'];
    // The conflicting run finishes before we look for it.
    t.runs.onConflict = () => t.runs.running.delete('agent-1');
    await expect(t.start.execute(WS, 'agent-1')).resolves.toEqual({ runId: 'run-1' });
    expect(t.runs.findRunningCalls).toBe(1);
    expect(t.launcher.launched).toHaveLength(1);
  });

  it('AC-31: the insert is tried at most twice', async () => {
    const t = setup();
    t.runs.script = ['conflict', 'conflict'];
    t.runs.onConflict = () => t.runs.running.delete('agent-1');
    await expect(t.start.execute(WS, 'agent-1')).rejects.toThrow();
    expect(t.runs.created).toEqual([]);
    expect(t.launcher.launched).toEqual([]);
  });

  it('AC-32: no confirmed case gives eval_no_confirmed_cases, no run and no launch', async () => {
    const t = setup({ read: runRead({ cases: [] }) });
    await expect(t.start.execute(WS, 'agent-1')).rejects.toMatchObject({ code: 'eval_no_confirmed_cases' });
    expect(t.runs.created).toEqual([]);
    expect(t.launcher.launched).toEqual([]);
  });

  it('AC-32: a named draft case gives eval_case_not_confirmed with its id', async () => {
    const t = setup({ read: runRead({ cases: [evalCase({ id: 'draft-1', state: 'draft' })] }) });
    await expect(t.start.execute(WS, 'agent-1', 'draft-1')).rejects.toMatchObject({
      code: 'eval_case_not_confirmed',
      details: { case_id: 'draft-1' },
    });
    expect(t.runs.created).toEqual([]);
    expect(t.launcher.launched).toEqual([]);
  });

  it('AC-33: exactly the limit starts, one more gives eval_too_many_cases with the limit', async () => {
    const ok = setup({ read: runRead({ cases: manyCases(EVAL_MAX_CASES_PER_RUN) }) });
    await expect(ok.start.execute(WS, 'agent-1')).resolves.toEqual({ runId: 'run-1' });
    expect(ok.runs.created[0]!.run.caseCount).toBe(50);

    const over = setup({ read: runRead({ cases: manyCases(EVAL_MAX_CASES_PER_RUN + 1) }) });
    await expect(over.start.execute(WS, 'agent-1')).rejects.toMatchObject({
      code: 'eval_too_many_cases',
      details: { limit: 50 },
    });
    expect(over.runs.created).toEqual([]);
    expect(over.launcher.launched).toEqual([]);
  });

  it('AC-34: a disabled agent is run like any other', async () => {
    // The reader gives no `enabled` flag: the use case has nothing to refuse on.
    const t = setup();
    await expect(t.start.execute(WS, 'agent-1')).resolves.toEqual({ runId: 'run-1' });
  });

  it('AC-51: a missing key gives config_error naming the provider, stores no run and never launches', async () => {
    const t = setup({ missingKeys: ['openai'] });
    await expect(t.start.execute(WS, 'agent-1')).rejects.toMatchObject({
      code: 'config_error',
      details: { provider: 'openai' },
    });
    expect(t.keys.checked).toEqual(['openai']);
    expect(t.runs.created).toEqual([]);
    expect(t.launcher.launched).toEqual([]);
  });

  describe('AC-92: the first failure wins', () => {
    it('AC-92: missing agent beats everything else', async () => {
      const t = setup({ read: null, missingKeys: ['openai'] });
      t.runs.running.set('agent-1', 'run-live');
      await expect(t.start.execute(WS, 'agent-1')).rejects.toMatchObject({ code: 'not_found' });
      expect(t.keys.checked).toEqual([]);
    });

    it('AC-92: no confirmed case beats a missing key and a running run', async () => {
      const t = setup({ read: runRead({ cases: [] }), missingKeys: ['openai'] });
      t.runs.running.set('agent-1', 'run-live');
      await expect(t.start.execute(WS, 'agent-1')).rejects.toMatchObject({ code: 'eval_no_confirmed_cases' });
      expect(t.keys.checked).toEqual([]);
    });

    it('AC-92: too many cases beats a missing key', async () => {
      const t = setup({ read: runRead({ cases: manyCases(51) }), missingKeys: ['openai'] });
      await expect(t.start.execute(WS, 'agent-1')).rejects.toMatchObject({ code: 'eval_too_many_cases' });
    });

    it('AC-92: a draft named case beats a missing key', async () => {
      const t = setup({ read: runRead({ cases: [evalCase({ state: 'draft' })] }), missingKeys: ['openai'] });
      await expect(t.start.execute(WS, 'agent-1', 'case-1')).rejects.toMatchObject({ code: 'eval_case_not_confirmed' });
    });

    it('AC-92: a missing key beats a running run', async () => {
      const t = setup({ missingKeys: ['openai'] });
      t.runs.running.set('agent-1', 'run-live');
      await expect(t.start.execute(WS, 'agent-1')).rejects.toMatchObject({ code: 'config_error' });
      expect(t.runs.findRunningCalls).toBe(0);
    });

    it('AC-92: a refused start never launches', async () => {
      const t = setup({ read: runRead({ cases: [] }) });
      await t.start.execute(WS, 'agent-1').catch(() => undefined);
      expect(t.launcher.launched).toEqual([]);
    });
  });
});

describe('EvalRunner: the snapshot is the only source of a run (AC-26, AC-27)', () => {
  const WS_ = 'ws-1';

  function held3(n: number) {
    const g = gate();
    const transport = new Transport(held(g, ok(reviewAnswer([{}]))));
    const read = runRead({ cases: numberedCases(n) });
    read.agent.provider = 'openrouter';
    const h = runHarness({ engine: realEngine(transport), read });
    return { g, transport, read, ...h };
  }

  it('AC-26: when the first provider request is sent, the whole snapshot is already stored and the request carries it', async () => {
    const t = held3(3);
    const { runId } = await t.start.execute(WS_, 'agent-1');
    await vi.waitFor(() => expect(t.transport.seen.length).toBeGreaterThan(0));

    const stored = t.runs.runs.get(runId)!;
    expect(stored.status).toBe('running');
    expect(stored.run).toMatchObject({
      agentId: 'agent-1',
      agentVersion: 3,
      provider: 'openrouter',
      model: 'gpt-x',
      systemPrompt: 'You review.',
      strategy: 'single-pass',
      caseCount: 3,
      skills: t.read.skills,
    });
    expect(stored.run.fingerprint).toMatch(/^[0-9a-f]{64}$/);
    expect(stored.run.datasetVersion).toMatch(/^[0-9a-f]{64}$/);
    expect(t.runs.created[0]!.results.map((r) => [r.caseId, r.diff, r.expectations, r.contentHash])).toEqual(
      t.read.cases.map((c) => [c.id, c.diff, c.expectations, c.contentHash]),
    );
    const body = JSON.stringify(t.transport.seen[0]!.body);
    expect(body).toContain('You review.');
    expect(body).toContain('Check auth.');
    t.g.release();
    await t.finished();
  });

  it('AC-27: editing and deleting a case, the agent and a skill during a held run changes nothing the run sends, stores or shows', async () => {
    const t = held3(4);
    const { runId } = await t.start.execute(WS_, 'agent-1');
    await vi.waitFor(() => expect(t.transport.seen).toHaveLength(3));

    // Everything is edited or deleted in the source of truth while the run is held.
    t.reader.result = runRead({
      agent: { ...t.read.agent, name: 'Renamed', version: 9, systemPrompt: 'EDITED PROMPT' },
      skills: [],
      cases: [evalCase({ id: 'case-4', diff: section('a.ts', 'EDITED-DIFF'), expectations: [{ file: 'b.ts', startLine: 1, endLine: 1 }] })],
    });
    t.g.release();
    await t.finished();

    expect(t.transport.seen).toHaveLength(4);
    const bodies = t.transport.seen.map((r) => JSON.stringify(r.body));
    expect(bodies.every((b) => b.includes('You review.') && b.includes('Check auth.'))).toBe(true);
    expect(bodies.some((b) => b.includes('EDITED'))).toBe(false);
    expect(bodies.filter((b) => b.includes('ADDED-4'))).toHaveLength(1);

    const stored = t.runs.runs.get(runId)!;
    expect(stored.status).toBe('completed');
    expect(stored.run).toMatchObject({ agentName: 'Security agent', agentVersion: 3, systemPrompt: 'You review.' });
    // The results are scored against the expectations of the snapshot (a.ts:2), not the edited ones.
    expect([...stored.results.values()].map((r) => r.write!.score!.matched)).toEqual([1, 1, 1, 1]);
    expect([...stored.results.keys()]).toEqual(['case-1', 'case-2', 'case-3', 'case-4']);
  });
});
