import { reviewPullRequest } from '@devdigest/reviewer-core';
import { parseUnifiedDiff } from '../../../adapters/git/diff-parser.js';
import type {
  CaseReviewEngine,
  CaseReviewResult,
  DroppedReviewedFinding,
  EngineCase,
  EngineConfig,
  EngineFailureReason,
  ModelKeys,
  ModelUsage,
  PromptFormat,
  ReviewedFinding,
  Timer,
} from '../application/ports.js';
import { EVAL_CASE_TIMEOUT_MS } from '../domain/constants.js';
import { EvalModelError, SdkEvalProvider } from './sdk-eval.provider.js';

export interface ReviewerCoreCaseEngineDeps {
  keys: ModelKeys;
  timer: Timer;
  fetch: typeof fetch;
  estimateCost: (model: string, tokensIn: number, tokensOut: number) => number | null;
  promptFormat: PromptFormat;
}

const NO_USAGE: ModelUsage = { tokensIn: 0, tokensOut: 0, costUsd: 0 };

/** Thrown by the cancellation checkpoint of the engine; never leaves this file. */
class CaseStopped extends Error {
  constructor() {
    super('Eval case stopped.');
    this.name = 'CaseStopped';
  }
}

type Settled =
  | { kind: 'done'; outcome: Awaited<ReturnType<typeof reviewPullRequest>> }
  | { kind: 'failed'; error: unknown }
  | { kind: 'cut' };

/**
 * Runs one frozen case through the review engine of reviewer-core with the inputs of the run snapshot
 * and nothing else (no intent, project documents, repo map or callers). One deadline covers the case.
 * `signal` is the run's: when it fires the result is `aborted`; the case deadline gives `timeout`.
 */
export class ReviewerCoreCaseEngine implements CaseReviewEngine {
  constructor(private readonly deps: ReviewerCoreCaseEngineDeps) {}

  async review(
    config: EngineConfig,
    evalCase: EngineCase,
    sessionId: string,
    signal: AbortSignal,
  ): Promise<CaseReviewResult> {
    if (signal.aborted) return { ok: false, reason: 'aborted', usage: NO_USAGE };

    const inner = new AbortController();
    const onOuterAbort = (): void => inner.abort();
    signal.addEventListener('abort', onOuterAbort, { once: true });
    let deadlineHit = false;
    let llm: SdkEvalProvider | null = null;

    const fail = (reason: EngineFailureReason): CaseReviewResult => ({
      ok: false,
      reason,
      usage: llm?.usage ?? NO_USAGE,
    });

    try {
      let apiKey: string;
      try {
        apiKey = await this.deps.keys.keyFor(config.provider);
      } catch {
        return fail('provider_error');
      }
      if (inner.signal.aborted) return fail('aborted');

      const provider = new SdkEvalProvider({
        provider: config.provider,
        apiKey,
        signal: inner.signal,
        timer: this.deps.timer,
        fetch: this.deps.fetch,
        estimateCost: this.deps.estimateCost,
      });
      llm = provider;

      // The deadline starts with the case. Its abort stops the request in flight and every later one.
      void this.deps.timer.after(EVAL_CASE_TIMEOUT_MS, inner.signal).then((elapsed) => {
        if (!elapsed || inner.signal.aborted) return;
        deadlineHit = true;
        inner.abort();
      });

      const cut = new Promise<Settled>((resolve) => {
        if (inner.signal.aborted) return resolve({ kind: 'cut' });
        inner.signal.addEventListener('abort', () => resolve({ kind: 'cut' }), { once: true });
      });

      let diff;
      try {
        diff = parseUnifiedDiff(evalCase.diff);
      } catch {
        return fail('internal');
      }

      const work: Promise<Settled> = reviewPullRequest({
        systemPrompt: config.systemPrompt,
        model: config.model,
        diff,
        llm: provider,
        strategy: config.strategy,
        ...(config.skills.length > 0 ? { skills: config.skills } : {}),
        ...(evalCase.prBody ? { prDescription: evalCase.prBody } : {}),
        task: this.deps.promptFormat.taskLine({
          number: evalCase.prNumber ?? 0,
          title: evalCase.prTitle,
          author: evalCase.prAuthor ?? 'unknown',
        }),
        sessionId,
        checkCancelled: () => {
          if (inner.signal.aborted) throw new CaseStopped();
        },
      }).then(
        (outcome): Settled => ({ kind: 'done', outcome }),
        (error: unknown): Settled => ({ kind: 'failed', error }),
      );

      const settled = await Promise.race([work, cut]);

      // A late answer after the cut changes nothing: the deadline or the run stop decides.
      if (settled.kind === 'cut' || inner.signal.aborted) return fail(deadlineHit ? 'timeout' : 'aborted');
      if (settled.kind === 'failed') {
        return fail(settled.error instanceof EvalModelError ? settled.error.reason : 'internal');
      }

      const { outcome } = settled;
      return {
        ok: true,
        kept: outcome.review.findings.map(toReviewed),
        dropped: outcome.dropped.map(
          (d): DroppedReviewedFinding => ({ ...toReviewed(d.finding), reason: clean(d.reason) }),
        ),
        usage: provider.usage,
      };
    } catch {
      return fail('internal');
    } finally {
      signal.removeEventListener('abort', onOuterAbort);
      // Ends the deadline timer; a no-op for a case that was already cut.
      inner.abort();
    }
  }
}

/**
 * Model text as it may be scored and stored: no NUL and no lone surrogate (jsonb rejects both and the whole
 * run would fail). Applied here, before the scorer sees a finding, so scoring and storage read the same text.
 */
function clean(text: string): string {
  // `toWellFormed` is Node 22 (ES2024); the server `lib` is ES2022, so the type is added here.
  return (text.replaceAll('\u0000', '') as string & { toWellFormed(): string }).toWellFormed();
}

function toReviewed(f: {
  file: string;
  start_line: number;
  end_line: number;
  severity: string;
  category: string;
  title: string;
  rationale: string;
  suggestion?: string | null;
  confidence: number;
}): ReviewedFinding {
  return {
    file: clean(f.file),
    startLine: f.start_line,
    endLine: f.end_line,
    severity: clean(f.severity),
    category: clean(f.category),
    title: clean(f.title),
    rationale: clean(f.rationale),
    suggestion: f.suggestion == null ? null : clean(f.suggestion),
    confidence: f.confidence,
  };
}
