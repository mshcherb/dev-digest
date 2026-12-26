import type { ReviewsRuntime } from './runtime.js';
import type { FindingActionKind, RunEventKind, RunTrace } from '@devdigest/shared';
import { AppError, NotFoundError } from '../../platform/errors.js';
import type { AgentRow } from '../../db/rows.js';
import type {
  MultiAgentRunWriter,
  ReviewAgents,
  ReviewIntent,
  ReviewProjectContext,
  ReviewRepoIntel,
  RunStartTracker,
} from './application/ports.js';
import { isUuidShape, type RunMode } from './domain/run-request.js';
import type { RunSkills } from './application/run-skills.js';
import { ReviewRepository } from './repository.js';
import { type ReviewDto, type ReviewDtoFinding } from './helpers.js';
import { ReviewRunExecutor, type Logger } from './run-executor.js';
import { actOnFinding as actOnFindingImpl } from './findings.js';
import { reviewToDto } from './helpers.js';

// Re-export DTO types + converters for backward-compatible imports from
// './service.js' (these previously lived here; logic now in ./helpers.ts).
export { findingRowToDto, reviewToDto } from './helpers.js';
export type { ReviewDto, ReviewDtoFinding } from './helpers.js';

/**
 * Review service (the core). Orchestrates:
 *   diff → assemblePrompt(system + repo-map + diff)
 *        → llm.completeStructured({ schema: Review }) (single-pass)
 *        → groundFindings(...) (citation gate — drops findings off the diff)
 *        → persist reviews + kept findings (+ grounding summary)
 *   while streaming RunEvents over container.runBus, and on completion writing
 *   the whole log as ONE RunTrace doc + an agent_runs row.
 *
 * Also: the finding accept/dismiss actions. The bulky run execution lives in
 * run-executor; this class keeps the public method surface.
 */
export class ReviewService {
  private repo: ReviewRepository;
  private agents: ReviewAgents<AgentRow>;
  private executor: ReviewRunExecutor;
  private multiRuns: MultiAgentRunWriter;

  /** `deps` are other modules' facades, passed in by `src/composition.ts`. */
  constructor(
    private container: ReviewsRuntime,
    deps: {
      agents: ReviewAgents<AgentRow>;
      repoIntel: ReviewRepoIntel;
      runSkills: RunSkills;
      intent?: ReviewIntent;
      projectContext?: ReviewProjectContext;
      multiRuns: MultiAgentRunWriter;
      tracker: RunStartTracker;
    },
  ) {
    this.repo = new ReviewRepository(container.db);
    this.agents = deps.agents;
    this.multiRuns = deps.multiRuns;
    this.executor = new ReviewRunExecutor(
      container,
      this.repo,
      this.agents,
      deps.repoIntel,
      deps.runSkills,
      {
        ...(deps.intent ? { intent: deps.intent } : {}),
        ...(deps.projectContext ? { projectContext: deps.projectContext } : {}),
        tracker: deps.tracker,
        multiRuns: deps.multiRuns,
      },
    );
  }

  // ===========================================================================
  // Run a review for one or all enabled agents on a PR.
  // ===========================================================================

  /**
   * Resolve which agents to run. `all` → all enabled agents; `single` / `multi`
   * look each id up in the workspace. Nothing is written here: an unknown id
   * is a 404 before any row exists (AC-03).
   */
  async resolveTargets(workspaceId: string, mode: RunMode): Promise<AgentRow[]> {
    if (mode.kind === 'all') return this.agents.listEnabled(workspaceId);
    const ids = mode.kind === 'single' ? [mode.agentId] : mode.agentIds;
    const found: AgentRow[] = [];
    for (const id of ids) {
      const agent = isUuidShape(id) ? await this.agents.getById(workspaceId, id) : undefined;
      if (!agent) throw new NotFoundError('Agent not found');
      found.push(agent);
    }
    return found;
  }

  /** Delete a whole review run (one agent's pass) + its findings (cascade). */
  async deleteReview(workspaceId: string, reviewId: string): Promise<boolean> {
    return this.repo.deleteReview(workspaceId, reviewId);
  }

  /** In-flight runs for a PR (server-side source of truth, survives reload). */
  async activeRuns(workspaceId: string, prId: string) {
    return this.repo.activeRunsForPull(workspaceId, prId);
  }

  /** All runs for a PR (any status), newest first — the run history (incl. failures). */
  async listRuns(workspaceId: string, prId: string) {
    return this.repo.listRunsForPull(workspaceId, prId);
  }

  /** Delete one run from the history (+ its trace). */
  async deleteRun(workspaceId: string, runId: string): Promise<boolean> {
    return this.repo.deleteAgentRun(workspaceId, runId);
  }

  /**
   * Cancel an in-flight run. Signals a live runner to stop at its next
   * checkpoint AND marks the DB row cancelled + completes the bus immediately —
   * so cancel also works for ORPHANED runs (whose background process died on a
   * server restart) where signalling alone would do nothing.
   */
  async cancelRun(runId: string): Promise<void> {
    this.publish(runId, 'info', 'Cancellation requested — stopping…');
    this.container.runBus.cancel(runId);
    await this.repo.cancelRunIfRunning(runId);
    this.container.runBus.complete(runId);
  }

  /** Reap runs left 'running' by a previous (now-dead) process. Called on boot. */
  async reapStaleRuns(): Promise<number> {
    const reaped = await this.repo.reapStaleRunningRuns();
    // A multi-agent run whose children were just reaped is over: stamp its end (C3).
    await this.multiRuns.markReapedFinished();
    return reaped;
  }

  /**
   * Run a review for each target agent. Each agent gets its own runId
   * (= agent_runs.id) created up-front so the SSE route can be subscribed
   * before/while the run progresses. A partial failure in one agent does not
   * abort the others.
   */
  async runReview(
    workspaceId: string,
    prId: string,
    targets: AgentRow[],
    logger?: Logger,
    opts: { multi?: boolean } = {},
  ): Promise<{
    runs: { run_id: string; agent_id: string; agent_name: string }[];
    reviews: ReviewDto[];
    multi_run_id: string | null;
  }> {
    const pull = await this.repo.getPull(workspaceId, prId);
    if (!pull) throw new NotFoundError('Pull request not found');
    const repo = await this.repo.getRepo(pull.repoId);
    if (!repo) throw new NotFoundError('Repo not found');

    // Create the agent_run rows up front so a runId is available IMMEDIATELY —
    // the client persists these in global state and subscribes to the SSE
    // stream. The actual (slow) review runs in the background below.
    const runs: { run_id: string; agent_id: string; agent_name: string }[] = [];
    const jobs: { agent: AgentRow; runId: string; multiRunId: string | null }[] = [];
    let multiRunId: string | null = null;
    if (opts.multi) {
      const created = await this.multiRuns.createWithRuns(
        workspaceId,
        prId,
        targets.map((a) => ({
          id: a.id,
          name: a.name,
          version: a.version,
          provider: a.provider,
          model: a.model,
        })),
      );
      multiRunId = created.multiRunId;
      targets.forEach((agent, i) => {
        const runId = created.runIds[i]!;
        runs.push({ run_id: runId, agent_id: agent.id, agent_name: agent.name });
        jobs.push({ agent, runId, multiRunId: created.multiRunId });
      });
      logger?.info(
        { multiRunId, prId, agentCount: targets.length },
        'review: multi-agent run started',
      );
    } else {
      for (const agent of targets) {
        const runId = await this.repo.createAgentRun({
          workspaceId,
          agentId: agent.id,
          prId,
          provider: agent.provider,
          model: agent.model,
          agentName: agent.name,
          agentVersion: agent.version,
        });
        runs.push({ run_id: runId, agent_id: agent.id, agent_name: agent.name });
        jobs.push({ agent, runId, multiRunId: null });
      }
    }

    // Fire-and-forget: the HTTP response returns now with the runIds; reviews
    // are persisted as each agent finishes and the client refetches on SSE done.
    void this.executor.executeRuns(workspaceId, pull, repo, jobs, logger).catch((err) => {
      logger?.error({ prId, err: (err as Error).message }, 'review: background execution crashed');
    });

    return { runs, reviews: [], multi_run_id: multiRunId };
  }

  private publish(runId: string, kind: RunEventKind, msg: string, data?: unknown) {
    return this.container.runBus.publish(runId, kind, msg, data);
  }

  // ===========================================================================
  // Finding actions
  // ===========================================================================

  async actOnFinding(
    workspaceId: string,
    findingId: string,
    action: FindingActionKind,
  ): Promise<{ finding: ReviewDtoFinding }> {
    return actOnFindingImpl(this.repo, workspaceId, findingId, action);
  }

  // ===========================================================================
  // Reads
  // ===========================================================================

  async reviewsForPull(workspaceId: string, prId: string): Promise<ReviewDto[]> {
    const pull = await this.repo.getPull(workspaceId, prId);
    if (!pull) throw new NotFoundError('Pull request not found');
    const rows = await this.repo.reviewsForPull(prId);
    const names = new Map<string, string>();
    for (const { review } of rows) {
      if (review.agentId && !names.has(review.agentId)) {
        const a = await this.agents.getById(workspaceId, review.agentId);
        if (a) names.set(review.agentId, a.name);
      }
    }
    return rows.map(({ review, findings }) =>
      reviewToDto(review, findings, review.agentId ? names.get(review.agentId) : null),
    );
  }

  async getRunTrace(runId: string): Promise<RunTrace | undefined> {
    return this.repo.getRunTrace(runId);
  }
}
