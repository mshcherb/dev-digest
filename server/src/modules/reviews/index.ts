import type { FastifyInstance, FastifyPluginAsync } from 'fastify';
import routes from './routes.js';
import { ReviewService } from './service.js';
import type { ReviewsRuntime } from './runtime.js';
import type { AgentRow } from '../../db/rows.js';
import type {
  ReviewAgents,
  ReviewIntent,
  ReviewProjectContext,
  ReviewRepoIntel,
  TokenCounter,
} from './application/ports.js';
import { FindingForEval, type DecidedFinding } from './application/finding-for-eval.js';
import { DrizzleDecidedFindingReader } from './infrastructure/drizzle-decided-finding.reader.js';
import { ReviewRepository } from './repository.js';
import { loadDiffWithSource, type DiffSource } from './diff-loader.js';
import { taskLine } from './helpers.js';
import { formatSkillBlock } from './domain/skill-block.js';
import { classifyFile } from './domain/smart-diff.js';
import type { FileRole } from './domain/constants.js';
import { GetSmartDiff } from './application/get-smart-diff.js';
import { DrizzleSmartDiffReader } from './infrastructure/drizzle-smart-diff.reader.js';
import smartDiffRoutes from './http/smart-diff.routes.js';
import multiAgentRoutes from './http/multi-agent.routes.js';
import { GetMultiAgentRun } from './application/get-multi-agent-run.js';
import { GetLatestMultiAgentRun } from './application/get-latest-multi-agent-run.js';
import { GetRunEstimates } from './application/get-run-estimates.js';
import { DrizzleMultiAgentRunReader } from './infrastructure/drizzle-multi-agent-run.reader.js';
import { DrizzleRunEstimateReader } from './infrastructure/drizzle-run-estimate.reader.js';
import { RunSkills } from './application/run-skills.js';
import { InMemoryRunStartTracker } from './infrastructure/in-memory-run-start.tracker.js';
import { DrizzleMultiAgentRunWriter } from './infrastructure/drizzle-multi-agent-run.writer.js';
import { DrizzleRunSkillsRepository } from './infrastructure/drizzle-run-skills.repository.js';

/** What the app composition root needs from reviews (boot-time reaper). */
export interface ReviewsFacade {
  /** Mark runs left 'running' by a dead process as failed. Returns the count. */
  reapStaleRuns(): Promise<number>;
  /** The Smart Diff role of each path (a pure path rule, no I/O). */
  classifyPaths(paths: readonly string[]): { path: string; role: FileRole }[];
  /** A finding with its agent, PR and repository (read only), or null outside the workspace. */
  decidedFinding(workspaceId: string, findingId: string): Promise<DecidedFinding | null>;
  /** Repository and number of a PR (read only), or null outside the workspace. */
  pullRef(workspaceId: string, prId: string): Promise<{ repoFullName: string; number: number } | null>;
  /** The diff a review of this PR sees, as text, and where it came from; null outside the workspace. */
  diffForPull(workspaceId: string, prId: string): Promise<{ diff: string; source: DiffSource } | null>;
  /** The prompt text builders of a review, so evals send exactly the same text. */
  promptFormat: { taskLine: typeof taskLine; formatSkillBlock: typeof formatSkillBlock };
}

export type { DecidedFinding, DiffSource };

export interface ReviewsModule {
  routes: FastifyPluginAsync;
  facade: ReviewsFacade;
}

export function createReviewsModule(deps: {
  /** Only the Container members reviews reads (db, runBus, git, llm). */
  runtime: ReviewsRuntime;
  agents: ReviewAgents<AgentRow>;
  repoIntel: ReviewRepoIntel;
  tokenizer: TokenCounter;
  /** Without it runs carry no `## Stated intent` section. */
  intent?: ReviewIntent;
  /** Without it runs carry no `## Project context` section. */
  projectContext?: ReviewProjectContext;
}): ReviewsModule {
  const runSkills = new RunSkills({
    agents: deps.agents,
    tokenizer: deps.tokenizer,
    runs: new DrizzleRunSkillsRepository(deps.runtime.db),
  });
  const tracker = new InMemoryRunStartTracker();
  const multiRuns = new DrizzleMultiAgentRunWriter(deps.runtime.db);
  const service = new ReviewService(deps.runtime, {
    tracker,
    multiRuns,
    agents: deps.agents,
    repoIntel: deps.repoIntel,
    runSkills,
    ...(deps.intent ? { intent: deps.intent } : {}),
    ...(deps.projectContext ? { projectContext: deps.projectContext } : {}),
  });
  const getSmartDiff = new GetSmartDiff({
    reader: new DrizzleSmartDiffReader(deps.runtime.db),
  });
  const multiRunReader = new DrizzleMultiAgentRunReader(deps.runtime.db);
  const multiAgentUseCases = {
    getRun: new GetMultiAgentRun({ reader: multiRunReader, tracker, clock: { now: () => new Date() } }),
    getLatest: new GetLatestMultiAgentRun({ reader: multiRunReader }),
    getEstimates: new GetRunEstimates({ reader: new DrizzleRunEstimateReader(deps.runtime.db) }),
  };
  const findingForEval = new FindingForEval({ reader: new DrizzleDecidedFindingReader(deps.runtime.db) });
  const pullRepo = new ReviewRepository(deps.runtime.db);
  return {
    routes: async (app: FastifyInstance) => {
      await routes(app, service);
      smartDiffRoutes(app, getSmartDiff);
      multiAgentRoutes(app, multiAgentUseCases);
    },
    facade: {
      reapStaleRuns: () => service.reapStaleRuns(),
      classifyPaths: (paths) => paths.map((path) => ({ path, role: classifyFile(path) })),
      decidedFinding: (workspaceId, findingId) => findingForEval.execute(workspaceId, findingId),
      pullRef: async (workspaceId, prId) => {
        const pull = await pullRepo.getPull(workspaceId, prId);
        if (!pull) return null;
        const repoRow = await pullRepo.getRepo(pull.repoId);
        return repoRow ? { repoFullName: repoRow.fullName, number: pull.number } : null;
      },
      diffForPull: async (workspaceId, prId) => {
        const pull = await pullRepo.getPull(workspaceId, prId);
        if (!pull) return null;
        const repoRow = await pullRepo.getRepo(pull.repoId);
        if (!repoRow) return null;
        const { diff, source } = await loadDiffWithSource(deps.runtime, pullRepo, workspaceId, pull, repoRow);
        return { diff: diff.raw, source };
      },
      promptFormat: { taskLine, formatSkillBlock },
    },
  };
}
