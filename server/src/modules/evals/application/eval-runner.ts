import { EVAL_MAX_PARALLEL_CASES } from '../domain/constants.js';
import { aggregate, type CaseOutcome } from '../domain/metrics.js';
import { finalStatus, nullMetrics, type FailReason, type RunStatus } from '../domain/run-status.js';
import { scoreCase } from '../domain/scoring.js';
import type {
  CaseErrorReason,
  CaseResultWrite,
  CaseReviewEngine,
  CaseReviewResult,
  Clock,
  EvalRunRepository,
  EvalRunSnapshot,
  Logger,
  RunCaseSnapshot,
  RunFinish,
  RunLauncher,
} from './ports.js';

export interface EvalRunnerDeps {
  engine: CaseReviewEngine;
  runs: EvalRunRepository;
  clock: Clock;
  logger: Logger;
}

type Halt = 'store_failed' | 'internal' | 'closed';

interface EndReport {
  status: RunStatus;
  failReason: FailReason | null;
  total: number;
  scored: number;
  errors: number;
  tokensIn: number;
  tokensOut: number;
  costUsd: number | null;
  costComplete: boolean;
  durationMs: number;
}

/**
 * Runs the stored snapshot: 3 workers over the in-memory cases, each case scored by `scoreCase` and
 * stored by `saveResult`. It never rejects and never reads the database for case data (AC-27).
 *
 * A store failure or an unexpected error stops the run: no further case starts, cases in flight are
 * aborted, the run ends `failed`. `run_closed` from the repository means somebody else (the recovery)
 * closed the run: the runner then writes nothing more and logs nothing. Otherwise exactly one log
 * line is written from `finally`.
 */
export class EvalRunner implements RunLauncher {
  constructor(private readonly deps: EvalRunnerDeps) {}

  launch(snapshot: EvalRunSnapshot): Promise<void> {
    return this.execute(snapshot);
  }

  async execute(snapshot: EvalRunSnapshot): Promise<void> {
    const { logger } = this.deps;
    let report: EndReport | null = null;
    let closed = false;
    try {
      const done = await this.run(snapshot);
      if (done === 'closed') closed = true;
      else report = done;
    } catch {
      // A bug in the runner itself: the run stays `running` until the recovery closes it.
      report = {
        status: 'failed',
        failReason: 'internal',
        total: snapshot.cases.length,
        scored: 0,
        errors: 0,
        tokensIn: 0,
        tokensOut: 0,
        costUsd: null,
        costComplete: false,
        durationMs: Math.max(0, this.deps.clock.now().getTime() - snapshot.startedAt.getTime()),
      };
    } finally {
      if (!closed && report) {
        try {
          logger.info(
            {
              run_id: snapshot.runId,
              agent_id: snapshot.agentId,
              scope: snapshot.scope,
              status: report.status,
              fail_reason: report.failReason,
              cases_total: report.total,
              cases_scored: report.scored,
              cases_error: report.errors,
              duration_ms: report.durationMs,
              tokens_in: report.tokensIn,
              tokens_out: report.tokensOut,
              cost_usd: report.costUsd,
              cost_complete: report.costComplete,
            },
            'eval run finished',
          );
        } catch {
          /* a failing logger must not reject the runner */
        }
      }
    }
  }

  private async run(snapshot: EvalRunSnapshot): Promise<EndReport | 'closed'> {
    const { runs, clock } = this.deps;
    const { workspaceId, runId, cases } = snapshot;
    const controller = new AbortController();
    const outcomes: (CaseOutcome | undefined)[] = new Array(cases.length).fill(undefined);
    const started = new Set<number>();
    const state: { halt: Halt | null } = { halt: null };
    let next = 0;

    const stop = (why: Halt): void => {
      if (state.halt === null) state.halt = why;
      controller.abort();
    };

    const worker = async (): Promise<void> => {
      while (state.halt === null) {
        const i = next++;
        if (i >= cases.length) return;
        started.add(i);
        const outcome = await this.runCase(snapshot, cases[i]!, controller.signal, stop, () => state.halt !== null);
        if (outcome) outcomes[i] = outcome;
      }
    };
    const workers = Array.from({ length: Math.min(EVAL_MAX_PARALLEL_CASES, cases.length) }, () => worker());
    await Promise.all(workers);

    const halt = state.halt;
    if (halt === 'closed') return 'closed';

    // Cases that did not end: never started (nothing was sent, cost 0) or aborted in flight (may be billed, cost unknown).
    const all: CaseOutcome[] = cases.map(
      (c, i) =>
        outcomes[i] ?? {
          kind: c.kind,
          status: 'error',
          score: null,
          tokensIn: 0,
          tokensOut: 0,
          costUsd: started.has(i) ? null : 0,
        },
    );

    const agg = aggregate(all);
    let end: { status: Exclude<RunStatus, 'running'>; failReason: FailReason | null };
    if (halt === 'store_failed' || halt === 'internal') end = { status: 'failed', failReason: halt };
    else end = finalStatus(all);

    const finishedAt = clock.now();
    const durationMs = Math.max(0, finishedAt.getTime() - snapshot.startedAt.getTime());
    const write: RunFinish = {
      status: end.status,
      failReason: end.failReason,
      metrics: end.status === 'failed' ? nullMetrics(all) : agg,
      tokensIn: agg.tokensIn,
      tokensOut: agg.tokensOut,
      costUsd: agg.costUsd,
      costComplete: agg.costComplete,
      durationMs,
      finishedAt,
    };

    try {
      const outcome = await runs.finish(workspaceId, runId, write);
      if (outcome === 'run_closed') return 'closed';
    } catch {
      // The final write failed too: the recovery closes the run at the next start (AC-52).
      end = { status: 'failed', failReason: 'store_failed' };
    }

    return {
      status: end.status,
      failReason: end.failReason,
      total: all.length,
      scored: agg.scored,
      errors: agg.errors,
      tokensIn: agg.tokensIn,
      tokensOut: agg.tokensOut,
      costUsd: agg.costUsd,
      costComplete: agg.costComplete,
      durationMs,
    };
  }

  /** One case: review, score, store. Returns its outcome, or null when the run stopped (nothing stored). */
  private async runCase(
    snapshot: EvalRunSnapshot,
    c: RunCaseSnapshot,
    signal: AbortSignal,
    stop: (why: Halt) => void,
    stopped: () => boolean,
  ): Promise<CaseOutcome | null> {
    const { engine, runs, clock } = this.deps;
    const startedAt = clock.now().getTime();

    let result: CaseReviewResult;
    try {
      result = await engine.review(
        snapshot.config,
        { diff: c.diff, prNumber: c.prNumber, prTitle: c.prTitle, prAuthor: c.prAuthor, prBody: c.prBody },
        `eval:${snapshot.runId}:${c.caseId}`,
        signal,
      );
    } catch {
      stop('internal');
      return null;
    }
    // The run was stopped while this case was in flight: its answer is dropped, nothing is written.
    if (stopped()) return null;

    const durationMs = Math.max(0, clock.now().getTime() - startedAt);
    const { usage } = result;
    let write: CaseResultWrite;
    let outcome: CaseOutcome;
    try {
      if (result.ok) {
        const score = scoreCase(c.kind, c.expectations, { kept: result.kept, dropped: result.dropped });
        write = {
          caseId: c.caseId,
          status: 'scored',
          errorReason: null,
          score,
          kept: result.kept.map((f, i) => ({ ...f, label: score.labels[i]!.label, expectationIndex: score.labels[i]!.expectationIndex })),
          dropped: result.dropped,
          durationMs,
          tokensIn: usage.tokensIn,
          tokensOut: usage.tokensOut,
          costUsd: usage.costUsd,
        };
        outcome = { kind: c.kind, status: 'scored', score, tokensIn: usage.tokensIn, tokensOut: usage.tokensOut, costUsd: usage.costUsd };
      } else {
        // `aborted` while the run still runs breaks the engine contract: it is an internal case error, never a timeout.
        const reason: CaseErrorReason = result.reason === 'aborted' ? 'internal' : result.reason;
        write = {
          caseId: c.caseId,
          status: 'error',
          errorReason: reason,
          score: null,
          kept: [],
          dropped: [],
          durationMs,
          tokensIn: usage.tokensIn,
          tokensOut: usage.tokensOut,
          costUsd: usage.costUsd,
        };
        outcome = { kind: c.kind, status: 'error', score: null, tokensIn: usage.tokensIn, tokensOut: usage.tokensOut, costUsd: usage.costUsd };
      }
    } catch {
      stop('internal');
      return null;
    }

    try {
      const stored = await runs.saveResult(snapshot.workspaceId, snapshot.runId, write);
      if (stored === 'run_closed') {
        stop('closed');
        return null;
      }
    } catch {
      stop('store_failed');
      return null;
    }
    return outcome;
  }
}
