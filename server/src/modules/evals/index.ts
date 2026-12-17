import type { FastifyInstance, FastifyPluginAsync } from 'fastify';
import type { SecretsProvider } from '@devdigest/shared';
import type { Db } from '../../db/client.js';
import type { Clock, Logger } from '../../kernel/ports.js';
import { CreateCaseFromFinding, PreviewCaseFromFinding } from './application/case-from-finding.js';
import { CompareRuns } from './application/compare-runs.js';
import { EvalRunner } from './application/eval-runner.js';
import { GetDashboard } from './application/get-dashboard.js';
import { CreateManualCase } from './application/manual-case.js';
import { ConfirmCase, DeleteCase, GetCase, ListPrCases, UpdateCase } from './application/manage-cases.js';
import type { AgentReader, FindingSource, PromptFormat, ReviewDiffSource, Timer } from './application/ports.js';
import { ListAgentCases } from './application/read-cases.js';
import { GetRun, ListAgentRuns } from './application/read-runs.js';
import { RecoverInterruptedRuns } from './application/recover-interrupted-runs.js';
import { StartEvalRun } from './application/start-eval-run.js';
import evalsRoutes from './http/routes.js';
import { DrizzleEvalCaseRepository } from './infrastructure/drizzle-eval-case.repository.js';
import { DrizzleEvalRunRepository } from './infrastructure/drizzle-eval-run.repository.js';
import { DrizzleEvalReadModel } from './infrastructure/drizzle-eval.read-model.js';
import { DrizzleRunSnapshotReader, type FormatSkillBlock } from './infrastructure/drizzle-run-snapshot.reader.js';
import { EvalModelKeys } from './infrastructure/eval-model-keys.js';
import { ParsedDiffInspector } from './infrastructure/parsed-diff.inspector.js';
import { ReviewerCoreCaseEngine } from './infrastructure/reviewer-core-case.engine.js';
import { SetTimeoutTimer } from './infrastructure/set-timeout.timer.js';
import { Sha256Hasher } from './infrastructure/sha256.hasher.js';

export type { Timer };

/** What evals reads from the reviews facade (read only), so it sends exactly the text a review sends. */
export interface EvalsReviews extends FindingSource, ReviewDiffSource {
  promptFormat: { taskLine: PromptFormat['taskLine']; formatSkillBlock: FormatSkillBlock };
}

/** What evals reads from the agents facade. */
export interface EvalsAgents {
  getById(workspaceId: string, id: string): Promise<{ id: string; name: string } | undefined>;
}

/** What the app needs from evals: the recovery of runs a dead process left `running`, once the server listens. */
export interface EvalsFacade {
  /**
   * Closes every `running` run that started before `startedBefore` (when this process was built) as
   * `failed` / `interrupted`; the number closed. Never throws.
   */
  recoverInterruptedRuns(startedBefore: Date): Promise<number>;
}

export interface EvalsModule {
  routes: FastifyPluginAsync;
  facade: EvalsFacade;
}

export function createEvalsModule(deps: {
  db: Db;
  secrets: SecretsProvider;
  reviews: EvalsReviews;
  agents: EvalsAgents;
  estimateCost: (model: string, tokensIn: number, tokensOut: number) => number | null;
  logger: Logger;
  /** Test doubles: the model transport, the timers and the clock. */
  fetch?: typeof fetch;
  timer?: Timer;
  clock?: Clock;
}): EvalsModule {
  const clock = deps.clock ?? { now: () => new Date() };
  const timer = deps.timer ?? new SetTimeoutTimer();
  const hasher = new Sha256Hasher();
  const inspector = new ParsedDiffInspector();
  const keys = new EvalModelKeys(deps.secrets);
  const cases = new DrizzleEvalCaseRepository(deps.db);
  const runs = new DrizzleEvalRunRepository(deps.db);
  const reads = new DrizzleEvalReadModel(deps.db);
  const snapshots = new DrizzleRunSnapshotReader(deps.db, deps.reviews.promptFormat.formatSkillBlock);
  const agents: AgentReader = {
    find: async (workspaceId, agentId) => {
      const agent = await deps.agents.getById(workspaceId, agentId);
      return agent ? { id: agent.id, name: agent.name } : null;
    },
  };
  const prepare = { findings: deps.reviews, diffs: deps.reviews, agents, inspector };
  const runner = new EvalRunner({
    engine: new ReviewerCoreCaseEngine({
      keys,
      timer,
      fetch: deps.fetch ?? fetch,
      estimateCost: deps.estimateCost,
      promptFormat: deps.reviews.promptFormat,
    }),
    runs,
    clock,
    logger: deps.logger,
  });

  const useCases = {
    previewCase: new PreviewCaseFromFinding(prepare),
    createCase: new CreateCaseFromFinding({ ...prepare, cases, hasher, clock }),
    createManualCase: new CreateManualCase({ agents, cases, inspector, hasher, clock }),
    listPrCases: new ListPrCases({ findings: deps.reviews, cases }),
    listAgentCases: new ListAgentCases({ agents, reads }),
    getCase: new GetCase({ cases }),
    updateCase: new UpdateCase({ cases, inspector, hasher, clock }),
    confirmCase: new ConfirmCase({ cases, clock }),
    deleteCase: new DeleteCase({ cases }),
    startRun: new StartEvalRun({
      reader: snapshots,
      keys,
      runs,
      launcher: runner,
      hasher,
      clock,
    }),
    listAgentRuns: new ListAgentRuns({ reads, agents }),
    getRun: new GetRun({ reads }),
    compareRuns: new CompareRuns({ reads, snapshots }),
    getDashboard: new GetDashboard({ reads }),
  };
  const recovery = new RecoverInterruptedRuns({ runs, clock, logger: deps.logger });

  return {
    routes: async (app: FastifyInstance) => evalsRoutes(app, useCases),
    facade: { recoverInterruptedRuns: (startedBefore) => recovery.execute(startedBefore) },
  };
}
