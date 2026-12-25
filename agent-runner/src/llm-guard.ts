import type { LLMProvider, StructuredRequest, StructuredResult } from '@devdigest/shared';
import { RunnerError } from './errors.js';

/** Output cap per model call (NFR-02). */
export const GUARD_MAX_TOKENS = 16000;
/** Re-asks per call: at most 3 attempts (NFR-02). */
export const GUARD_MAX_RETRIES = 2;
/** Input budget; a larger diff fails before any model call (AC-79). */
export const GUARD_MAX_INPUT_TOKENS = 100_000;

/**
 * Conservative token estimate without a tokenizer: one token per 3 characters.
 * It may refuse a diff slightly under the real limit, never one far over it.
 */
export function estimateInputTokens(messages: { content: string }[]): number {
  const chars = messages.reduce((n, m) => n + m.content.length, 0);
  return Math.ceil(chars / 3);
}

/** Wrap a provider: input budget check, `maxTokens` 16 000 and `maxRetries` 2 on every structured call. */
export function guardLlm(inner: LLMProvider): LLMProvider {
  return {
    id: inner.id,
    listModels: () => inner.listModels(),
    complete: (req) => inner.complete(req),
    embed: (texts) => inner.embed(texts),
    async completeStructured<T>(req: StructuredRequest<T>): Promise<StructuredResult<T>> {
      const tokens = estimateInputTokens(req.messages);
      if (tokens > GUARD_MAX_INPUT_TOKENS) {
        throw new RunnerError(`diff too large: ${tokens} tokens, limit 100 000`);
      }
      return inner.completeStructured({
        ...req,
        maxTokens: GUARD_MAX_TOKENS,
        maxRetries: GUARD_MAX_RETRIES,
      });
    },
  };
}
