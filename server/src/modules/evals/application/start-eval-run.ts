import { NotFoundError } from '../../../kernel/errors.js';
import type { Clock } from '../../../kernel/ports.js';
import { EVAL_MAX_CASES_PER_RUN } from '../domain/constants.js';
import { caseNotConfirmed, noConfirmedCases, runInProgress, tooManyCases } from '../domain/errors.js';
import { configurationFingerprint, datasetVersion } from '../domain/versions.js';
import {
  RunningRunConflict,
  type EngineConfig,
  type EvalRunRepository,
  type EvalRunSnapshot,
  type Hasher,
  type ModelKeys,
  type NewEvalRun,
  type RunCaseSnapshot,
  type RunLauncher,
  type RunSnapshotReader,
} from './ports.js';

export interface StartEvalRunDeps {
  reader: RunSnapshotReader;
  keys: Pick<ModelKeys, 'ensureConfigured'>;
  runs: EvalRunRepository;
  launcher: RunLauncher;
  hasher: Hasher;
  clock: Clock;
}

/**
 * Starts an eval run (AC-24, AC-25). Checks in the order of AC-92: agent or named case (404),
 * draft / no confirmed case / too many, API key, running run. The whole snapshot is stored in one
 * insert before the launcher gets it; the launcher is not awaited.
 */
export class StartEvalRun {
  constructor(private readonly deps: StartEvalRunDeps) {}

  async execute(workspaceId: string, agentId: string, caseId?: string): Promise<{ runId: string }> {
    const { reader, keys, runs, launcher, hasher, clock } = this.deps;

    const read = await reader.read(workspaceId, agentId, caseId);
    if (!read) throw new NotFoundError('Agent or eval case not found');

    if (caseId !== undefined) {
      const named = read.cases.find((c) => c.id === caseId);
      if (!named) throw new NotFoundError('Agent or eval case not found');
      if (named.state !== 'confirmed') throw caseNotConfirmed(caseId);
    } else {
      if (read.cases.length === 0) throw noConfirmedCases();
      if (read.cases.length > EVAL_MAX_CASES_PER_RUN) throw tooManyCases(EVAL_MAX_CASES_PER_RUN);
    }

    await keys.ensureConfigured(read.agent.provider);

    const sha256 = (text: string) => hasher.sha256(text);
    const { agent, skills } = read;
    const cases: RunCaseSnapshot[] = read.cases.map((c, position) => ({
      caseId: c.id,
      position,
      name: c.name,
      kind: c.kind,
      contentHash: c.contentHash,
      prNumber: c.prNumber,
      prTitle: c.prTitle,
      prAuthor: c.prAuthor,
      prBody: c.prBody,
      diff: c.diff,
      expectations: c.expectations,
    }));
    const config: EngineConfig = {
      provider: agent.provider,
      model: agent.model,
      systemPrompt: agent.systemPrompt,
      strategy: agent.strategy,
      skills: skills.map((s) => s.text),
    };
    const startedAt = clock.now();
    const run: NewEvalRun = {
      agentId: agent.id,
      agentName: agent.name,
      agentVersion: agent.version,
      scope: caseId === undefined ? 'full' : 'single',
      provider: agent.provider,
      model: agent.model,
      strategy: agent.strategy,
      systemPrompt: agent.systemPrompt,
      skills,
      fingerprint: configurationFingerprint({ ...config, skillTexts: config.skills }, sha256),
      datasetVersion: datasetVersion(read.cases, sha256),
      caseCount: cases.length,
      startedAt,
    };

    const runId = await this.store(workspaceId, run, cases);

    const snapshot: EvalRunSnapshot = {
      runId,
      workspaceId,
      agentId: agent.id,
      scope: run.scope,
      startedAt,
      config,
      skills,
      cases,
    };
    // Not awaited: the answer does not wait for any case. The runner never rejects; this is a last guard.
    try {
      launcher.launch(snapshot).catch(() => undefined);
    } catch {
      /* a synchronous launcher failure must not turn a stored run into a failed request */
    }
    return { runId };
  }

  /** One insert; on a conflict read the running run, and when it ended meanwhile try once more. */
  private async store(workspaceId: string, run: NewEvalRun, cases: RunCaseSnapshot[]): Promise<string> {
    const { runs } = this.deps;
    for (let attempt = 0; ; attempt++) {
      try {
        return await runs.create(workspaceId, run, cases);
      } catch (e) {
        if (!(e instanceof RunningRunConflict)) throw e;
        const running = await runs.findRunning(workspaceId, run.agentId);
        if (running) throw runInProgress(running.id);
        if (attempt >= 1) throw e;
      }
    }
  }
}
