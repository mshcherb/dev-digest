# LLM providers and cost

How the server picks an LLM provider for an agent, how structured output is retried, and
where `agent_runs.cost_usd` comes from. Where keys are stored: [`../README.md`](../README.md)
("Where keys live"). How cost is summed in the PR list: [pr-list-aggregates.md](pr-list-aggregates.md).

## Resolving a provider

`container.llm(id)` serves `'openai' | 'anthropic' | 'openrouter'`:
`server/src/platform/container.ts:137` (`Container.llm`).

1. A test override (`buildApp({ overrides: { llm } })`) wins.
2. Otherwise a cached instance per id. The cache is dropped by `invalidateSecretCaches()` after a
   key is saved.
3. Otherwise `buildLlm` reads the key from `SecretsProvider` and throws `ConfigError` when it is
   missing: `server/src/platform/container.ts:164` (`Container.buildLlm`).

| id | class | lives in |
|---|---|---|
| `openai` | `OpenAIProvider` | `server/src/adapters/llm/openai.ts` |
| `anthropic` | `AnthropicProvider` (tool-use for structured output) | `server/src/adapters/llm/anthropic.ts` |
| `openrouter` | `OpenRouterProvider` (OpenAI SDK against OpenRouter), built with an injected `estimateCost` | `reviewer-core/src/llm/openrouter.ts` |

The review executor resolves by `agent.provider`; a missing key fails only that agent's run
(see [review-execution.md](review-execution.md)). `llmWithKey` builds an uncached provider from a
candidate key for Settings' "Test connection", so a typo never overwrites a working key:
`server/src/platform/container.ts:153` (`Container.llmWithKey`).

## The intent call

The PR intent is not tied to an agent. Its provider and model are the `review_intent` feature model
(Settings → Feature Models, default `openrouter` / `deepseek/deepseek-v4-flash`):
`server/src/modules/intent/application/ensure-pr-intent.ts:118` (`resolveFeatureModel`),
`server/src/vendor/shared/contracts/platform.ts:53` (`review_intent`).

- One `completeStructured` call per computation with `maxRetries: 0`, `temperature: 0.1` and
  `maxTokens: 1200`, so a bad answer is not reprompted:
  `server/src/modules/intent/infrastructure/llm-intent.extractor.ts:74` (`completeStructured`).
  `maxRetries: 0` turns off the reprompt loop only; the OpenRouter SDK client keeps its own
  transport retries (default 2) and 90 s timeout: `reviewer-core/src/llm/openrouter.ts:78`
  (`new OpenAI`).
- `config_error` (missing key) passes through; any other failure becomes
  `intent_extraction_failed` (502): `server/src/modules/intent/infrastructure/llm-intent.extractor.ts:99`
  (`catch`), `server/src/http/error-status.ts:32`.
- Tokens and `cost_usd` are stored in `pr_intent` ([data-model.md](data-model.md#pr_intent-columns))
  and shown in the run log line. They are not added to `agent_runs`, so the PR list cost does not
  include them. A failed call stores nothing.

## The brief call

`POST /pulls/:id/brief` does **not** go through `container.llm(id)` or `completeStructured`. Its provider and
model are the `risk_brief` feature model (default `openrouter` / `deepseek/deepseek-v4-flash`:
`server/src/vendor/shared/contracts/platform.ts:60`), and the call is made by its own gateway, because the
shared adapters cannot count requests or bound the whole call:
`server/src/modules/brief/infrastructure/sdk-brief-model.gateway.ts:79` (`SdkBriefModelGateway`).

- **Key.** Read from `SecretsProvider` by provider; missing gives `config_error` (500) naming the provider,
  before any input is read: `sdk-brief-model.gateway.ts:135` (`keyFor`).
- **One fresh SDK client per call, `maxRetries: 0`**, so the SDK adds no hidden retries; every HTTP request goes
  through a counting `fetch`, and the count is stored as `meta.attempts` (`sdk-brief-model.gateway.ts:37`,
  `Transport`).
- **Retry rule.** At most 3 requests, and a request is repeated only when it was sent and **no response
  arrived** (pauses 500 ms and 1 500 ms). Any answer, a 4xx or 5xx included, ends the call as `provider_error`:
  `sdk-brief-model.gateway.ts:142` (`run`).
- **No reprompt.** An unusable answer (cut by the output limit, not parseable, wrong shape) is
  `invalid_answer`; only a local repair (code fences, surrounding prose) is tried, never a second request:
  `sdk-brief-model.gateway.ts:237`. This is the opposite of the loop in the next section.
- **Deadline.** 90 s over the whole call, retries and a slow body included, enforced by the gateway itself
  (the SDK's own 120 s timeout is above it): `sdk-brief-model.gateway.ts:123`. On the deadline the tokens are
  `0/0` and the cost `null`, as for a failed run.
- **Output limit** 1 500 tokens (`server/src/modules/brief/domain/constants.ts:32`); temperature 0, except
  for OpenAI reasoning models, which take `max_completion_tokens` and no temperature
  (`sdk-brief-model.gateway.ts:202`).
- **Cost** follows the same sources as below: OpenRouter `usage.cost` when present, else the injected
  estimate (`server/src/composition.ts:113`), Anthropic the estimate; unknown gives `null`
  (`sdk-brief-model.gateway.ts:217`). It is stored in the brief's `meta.cost_usd` and the `brief:` log
  line, not in `agent_runs`, so the PR list cost does not include it.

The whole flow, limits and log line: [pr-brief.md](pr-brief.md).

## The eval call

An eval run (`POST /agents/:id/eval-runs`) is a third transport. It runs `reviewPullRequest` of reviewer-core per
case, but with its own provider, `SdkEvalProvider`, not `container.llm(id)`, because the shared adapters cannot count
requests or end a call at a deadline: `server/src/modules/evals/infrastructure/sdk-eval.provider.ts:97`
(`SdkEvalProvider`). It serves `openai`, `anthropic` and `openrouter` (the agent's own provider and model) and
implements `completeStructured` only. Unlike the brief it **does** re-ask. Flow, limits and recovery:
[eval-pipeline.md](eval-pipeline.md).

- **Key.** From `SecretsProvider` by provider; a missing key is `config_error` (500) naming the provider, checked
  when the run starts: `server/src/modules/evals/infrastructure/eval-model-keys.ts:14` (`keyFor`).
- **One fresh SDK client per answer, `maxRetries: 0`**, every request through a counting `fetch`
  (`server/src/modules/evals/infrastructure/counting-transport.ts:5`, `CountingTransport`; a small copy of the
  brief's, the modules do not import each other).
- **Request budget.** At most 5 HTTP requests per model answer: the first ask, up to 2 re-asks after an invalid
  answer, and transport retries together. Retried: no response, 408, 409, 429 and 5xx, with pauses of 0.5, 1.5,
  3 and 5 s; any other status is `provider_error`
  (`sdk-eval.provider.ts:178`, `send`; `:26`, `BACKOFF_MS`). Input over 60 000 estimated tokens (characters / 4)
  is `input_too_large` before any request (`sdk-eval.provider.ts:136`, `completeStructured`).
- **Deadline.** One 180 s deadline per case, waits included, enforced by the engine
  (`server/src/modules/evals/infrastructure/reviewer-core-case.engine.ts:90`); the SDK timeout is 200 s so it never
  ends a call first (`sdk-eval.provider.ts:24`).
- **Output limit.** 16 000 tokens per request, which the review adapters do not set; Anthropic keeps 4 096
  (`server/src/modules/evals/domain/constants.ts:14-15`). OpenAI reasoning models take `max_completion_tokens`
  and no temperature, the others `temperature: 0` (`sdk-eval.provider.ts:254-257`).
- **Anthropic re-ask.** After a forced `tool_use` the API rejects plain text, so an invalid answer is answered
  with an error `tool_result` (`sdk-eval.provider.ts:360-365`).
- **Cost.** OpenRouter `usage.cost` when present, else the injected estimate (the `PriceBook`), Anthropic and OpenAI
  the estimate. Cost is **unknown** (`null`) when a request may have been billed without a readable answer
  (no response, aborted in flight, unreadable body) or an answer has no usage or no price; an HTTP error answer is
  treated as not billed (`sdk-eval.provider.ts:197-210`, `:218-235`). A run with an unknown case cost shows a
  lower bound. Eval cost is stored in `eval_runs` / `eval_run_results`, never in `agent_runs`, so the PR list cost
  does not include it.

## Structured output: retry and repair live in the provider

The engine makes one `completeStructured` call per chunk and does not retry itself. Each provider
runs its own loop of `maxRetries + 1` attempts (provider default `maxRetries = 2`):

- send the request with the Zod schema converted to JSON Schema;
- `parseWithRepair(schema, raw)`; on success return data, tokens, cost, raw text and `attempts`;
- on failure append the model's answer plus a re-prompt with the validation error and try again;
- after the last attempt, throw. The run then fails with that message.

References: `reviewer-core/src/llm/openrouter.ts:86` (`OpenRouterProvider.completeStructured`),
`server/src/adapters/llm/anthropic.ts:89` (`AnthropicProvider.completeStructured`),
`server/src/adapters/llm/openai.ts:88` (`OpenAIProvider.completeStructured`).
Tokens are summed over **all** attempts, so a repaired answer costs more than one call.

## Where `cost_usd` comes from

```mermaid
flowchart TD
  CALL["completeStructured attempt(s)"] --> P{"provider"}
  P -->|openrouter| API{"usage.cost in response?"}
  API -->|yes| C1["sum of usage.cost (real USD)"]
  API -->|no| PB{"PriceBook has live price?"}
  PB -->|yes| C2["tokens × OpenRouter /models price"]
  PB -->|no| ST
  P -->|openai / anthropic| ST{"static PRICING table has model?"}
  ST -->|yes| C3["tokens × table price"]
  ST -->|no| NULL["null (unknown cost)"]
```

- **OpenRouter** asks for `usage: { include: true }` and sums `usage.cost` across attempts. Only
  if no attempt reported a cost does it call the injected estimator:
  `reviewer-core/src/llm/openrouter.ts:127` (`apiCost`), `reviewer-core/src/llm/openrouter.ts:137` (`costUsd`).
- The injected estimator is `PriceBook.estimate`: live prices from OpenRouter `/models`, cached for
  6 h, refreshed lazily in the background. It is synchronous, so the first call after a cold start
  returns the fallback: `server/src/platform/price-book.ts:34` (`PriceBook.estimate`).
  The fallback is the static table: `server/src/platform/container.ts:114` (`Container.priceBook`).
- **OpenAI and Anthropic** use only the static table, per 1M tokens:
  `server/src/adapters/llm/anthropic.ts:135` (`estimateCost`),
  `server/src/adapters/llm/pricing.ts:37` (`estimateCost`). An unknown model gives `null`, never 0.

## From call cost to run cost

- The engine adds up chunk costs, and **one** null chunk makes the whole run cost null:
  `reviewer-core/src/review/run.ts:188` (`costUsd`). In single-pass there is one chunk.
- Success: the executor stores that value in `agent_runs.cost_usd`.
- Failure or cancel: `cost_usd = null` and tokens `0/0`, whatever was spent
  ([run-events-and-trace.md](run-events-and-trace.md#failure-and-cancel)).

So `cost_usd = null` has three meanings today: the model is not priced, the run failed or was
cancelled, or the run predates cost storage. The UI shows these as "—", never `$0.00`.

## Present but not wired

These exist in `server/src/platform/` but nothing in `src/` imports them:

- `routeModel` (cheap vs capable model per task kind) and `PromptCache` (TTL cache by prompt
  hash): `server/src/platform/model-router.ts:27` (`routeModel`),
  `server/src/platform/model-router.ts:44` (`PromptCache`). Agents use exactly `agent.model`.
- `buildRunTrace`: `server/src/platform/trace-builder.ts:37` (`buildRunTrace`). The executor builds
  its trace inline instead.

## Pitfalls

- The static table has approximate prices and few models. A new OpenAI or Anthropic model gives a
  null cost until it is added to `PRICING`.
- `server/src/platform/model-router.ts` contains a literal NUL character, so `grep` treats it as
  binary. Use `grep -a`.
