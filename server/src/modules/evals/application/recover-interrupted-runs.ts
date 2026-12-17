import type { Clock, EvalRunRepository, Logger } from './ports.js';

export interface RecoverInterruptedRunsDeps {
  runs: Pick<EvalRunRepository, 'closeInterrupted'>;
  clock: Clock;
  logger: Logger;
}

/**
 * Recovery after the server listens (AC-50): every `running` run (started before `startedBefore`, when given) becomes `failed` / `interrupted`, its unfinished
 * results `error` / `interrupted`, finished results are kept. One log line per closed run. A failing
 * recovery is logged without detail and never stops the server from starting.
 */
export class RecoverInterruptedRuns {
  constructor(private readonly deps: RecoverInterruptedRunsDeps) {}

  /** Number of runs closed. `startedBefore`: when this process was built; later runs are its own. */
  async execute(startedBefore?: Date): Promise<number> {
    const { runs, clock, logger } = this.deps;
    let closed;
    let failedRunIds: string[];
    try {
      ({ closed, failedRunIds } = await runs.closeInterrupted(clock.now(), startedBefore));
    } catch {
      logger.warn({}, 'eval run recovery failed');
      return 0;
    }
    // A run that stays `running` is retried at the next start; its id is the only detail logged.
    for (const runId of failedRunIds) {
      try {
        logger.warn({ run_id: runId }, 'eval run recovery failed for one run');
      } catch {
        /* a failing logger must not reject the recovery */
      }
    }
    for (const r of closed) {
      logger.info(
        {
          run_id: r.runId,
          agent_id: r.agentId,
          scope: r.scope,
          status: 'failed',
          fail_reason: 'interrupted',
          cases_total: r.caseCount,
          cases_scored: r.scored,
          cases_error: r.errors,
          duration_ms: r.durationMs,
          tokens_in: r.tokensIn,
          tokens_out: r.tokensOut,
          cost_usd: r.costUsd,
          cost_complete: r.costComplete,
        },
        'eval run finished',
      );
    }
    return closed.length;
  }
}
