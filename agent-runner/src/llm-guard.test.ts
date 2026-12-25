import { describe, it, expect } from 'vitest';
import { z } from 'zod';
import type { LLMProvider, StructuredRequest, StructuredResult } from '@devdigest/shared';
import { guardLlm, estimateInputTokens } from './llm-guard.js';
import { RunnerError } from './errors.js';

function counting(): { llm: LLMProvider; seen: StructuredRequest<unknown>[] } {
  const seen: StructuredRequest<unknown>[] = [];
  const llm: LLMProvider = {
    id: 'openrouter',
    listModels: async () => [],
    complete: async () => {
      throw new Error('unused');
    },
    embed: async () => [],
    async completeStructured<T>(req: StructuredRequest<T>): Promise<StructuredResult<T>> {
      seen.push(req as StructuredRequest<unknown>);
      return { data: {} as T, model: 'm', tokensIn: 1, tokensOut: 1, costUsd: null, raw: '{}', attempts: 1 };
    },
  };
  return { llm, seen };
}

const base = { model: 'm', schema: z.object({}), schemaName: 's' };

describe('guardLlm', () => {
  it('NFR-02: every structured call carries maxTokens 16000 and maxRetries 2, whatever the caller asked', async () => {
    const { llm, seen } = counting();
    await guardLlm(llm).completeStructured({
      ...base,
      messages: [{ role: 'user', content: 'hi' }],
      maxTokens: 999_999,
      maxRetries: 9,
    });
    // Expected: the guard overrides both limits, so at most 3 attempts of 16 000 tokens.
    expect(seen).toHaveLength(1);
    expect(seen[0]!.maxTokens).toBe(16000);
    expect(seen[0]!.maxRetries).toBe(2);
  });

  it('AC-79: an input over 100 000 estimated tokens fails with no provider call', async () => {
    const { llm, seen } = counting();
    const content = 'x'.repeat(300_003); // ceil(300003 / 3) = 100001
    await expect(
      guardLlm(llm).completeStructured({ ...base, messages: [{ role: 'user', content }] }),
    ).rejects.toThrow(new RunnerError('diff too large: 100001 tokens, limit 100 000'));
    expect(seen).toHaveLength(0);
  });

  it('AC-79: exactly 100 000 estimated tokens is allowed', async () => {
    const { llm, seen } = counting();
    await guardLlm(llm).completeStructured({
      ...base,
      messages: [{ role: 'user', content: 'x'.repeat(300_000) }],
    });
    expect(seen).toHaveLength(1);
  });

  it('AC-79: the estimate is ceil(chars / 3) over all messages', () => {
    expect(
      estimateInputTokens([
        { content: 'ab' },
        { content: 'cde' },
      ]),
    ).toBe(2);
  });
});
