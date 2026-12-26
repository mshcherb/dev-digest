import type {
  CompletionRequest,
  CompletionResult,
  LLMProvider,
  ModelInfo,
  StructuredRequest,
  StructuredResult,
} from '@devdigest/shared';
import type { z } from 'zod';

/**
 * Test-local `LLMProvider` double for multi-agent runs. Structured calls wait on
 * a gate (open it to let them through), so a test can hold agents "in flight".
 * It counts in-flight calls, records every prompt and can fail chosen models.
 */
export class GatedLLM implements LLMProvider {
  readonly id = 'openai' as const;
  inFlight = 0;
  maxInFlight = 0;
  /** User message of every structured call, in call order. */
  prompts: string[] = [];
  /** Model of every structured call, in call order. */
  models: string[] = [];
  private waiting: (() => void)[] = [];
  private opened: boolean;

  constructor(
    private readonly fixture: unknown,
    opts: { open?: boolean; failModels?: string[] } = {},
  ) {
    this.opened = opts.open ?? false;
    this.failModels = new Set(opts.failModels ?? []);
  }
  readonly failModels: Set<string>;

  /** Let every waiting call (and every later one) through. */
  open(): void {
    this.opened = true;
    const w = this.waiting;
    this.waiting = [];
    for (const r of w) r();
  }

  /** Let exactly `n` waiting calls through. */
  release(n: number): void {
    for (const r of this.waiting.splice(0, n)) r();
  }

  get waitingCount(): number {
    return this.waiting.length;
  }

  async listModels(): Promise<ModelInfo[]> {
    return [];
  }

  async complete(req: CompletionRequest): Promise<CompletionResult> {
    return { text: 'ok', model: req.model, tokensIn: 1, tokensOut: 1, costUsd: 0 };
  }

  async completeStructured<T>(req: StructuredRequest<T>): Promise<StructuredResult<T>> {
    this.models.push(req.model);
    this.prompts.push(req.messages[req.messages.length - 1]?.content ?? '');
    this.inFlight++;
    this.maxInFlight = Math.max(this.maxInFlight, this.inFlight);
    try {
      if (!this.opened) await new Promise<void>((r) => this.waiting.push(r));
      if (this.failModels.has(req.model)) throw new Error(`provider down for ${req.model}`);
      const parsed = (req.schema as z.ZodType<T>).parse(this.fixture);
      return {
        data: parsed,
        model: req.model,
        tokensIn: 100,
        tokensOut: 50,
        costUsd: 0.001,
        raw: JSON.stringify(this.fixture),
        attempts: 1,
      };
    } finally {
      this.inFlight--;
    }
  }

  async embed(texts: string[]): Promise<number[][]> {
    return texts.map(() => new Array(1536).fill(0));
  }
}
