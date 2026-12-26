# Run events, trace and lifecycle

How a review run reports progress live, what is saved as its trace, and how runs are listed,
cancelled, deleted and reaped. The run itself is in [review-execution.md](review-execution.md).

## Two stores: memory while running, Postgres after

| What | Where | Lifetime |
|---|---|---|
| live events (`RunEvent`: `seq`, `kind`, `msg`, `t`, `data`) | `RunBus` buffers + EventEmitters, in process memory | this process |
| run row (status, tokens, cost, score, error) | `agent_runs` | permanent |
| full log + prompt + raw output | `run_traces.trace` (one jsonb doc, PK = run id) | permanent, cascades with the run |
| start time of each run (for the derived `queued` state) | `InMemoryRunStartTracker`, a `Map<runId, startMs>` | this process; see [Multi-agent runs](#multi-agent-runs-queued-finished_at-and-the-2-s-re-read) |

`RunEventKind` is `info | tool | result | error`:
`server/src/vendor/shared/contracts/trace.ts:9` (`RunEventKind`).

## Publishing: RunLogger → RunBus

```mermaid
flowchart LR
  EX["ReviewRunExecutor"] -->|"pre-work (diff load, intent)"| FAN["RunLogger(runIds = all queued)"]
  FAN -->|"forRun(runId)"| ONE["RunLogger(runId)"]
  ENG["reviewer-core onEvent"] --> ONE
  FAN --> BUS["RunBus.publish → buffer + emit"]
  ONE --> BUS
  BUS --> SSE["GET /runs/:id/events"]
  BUS -->|"buffer(runId) on finish"| TR["run_traces.trace.log"]
  FAN -.-> PINO["pino stdout (same message)"]
```

- One `RunLogger` covers all runs of a request, so the shared diff loading and intent step show up
  in every run's Live Log. `forRun` narrows it to one run: `server/src/platform/run-logger.ts:45` (`RunLogger.forRun`).
- `event` publishes to every target run and mirrors the line to pino:
  `server/src/platform/run-logger.ts:50` (`RunLogger.event`).
- `step(label, fn)` emits `label…`, then `label done (Nms)` or an `error` line, and re-throws:
  `server/src/platform/run-logger.ts:75` (`RunLogger.step`).
- `RunBus.publish` assigns a per-run `seq`, stamps wall-clock `HH:MM:SS`, appends to the buffer
  and emits: `server/src/platform/sse.ts:52` (`RunBus.publish`).

## Intent lines

The intent step ([review-execution.md](review-execution.md#the-intent-step)) writes only `info`
lines, never `error` (which the client toasts), and does not use `RunLogger.step`:
`server/src/modules/reviews/run-executor.ts:218` (`deriveIntent`). First `Deriving PR intent…`,
then one of:

| Line | When |
|---|---|
| `Intent computed via <provider>/<model> · <in>→<out> tok · $0.0003` | a model call was made; `cost unknown` for a null cost; ` · missing: …` is appended when something is missing |
| `Intent reused (<confidence>; sources: …; missing: …)` | the stored intent was taken; `sources: none` when nothing was used, `missing` only when non-empty |
| `Intent skipped: <reason>` | the message of an `AppError` (for example a missing model key), the timeout message, or `unexpected error` |

The first two are built by `server/src/modules/reviews/helpers.ts:115` (`intentLogLine`). `missing`
lists unread links with their status, including document paths and external URLs (without query or
user info), and `description (empty)` for a missing or short description:
`server/src/modules/intent/domain/prompt-slot.ts:19` (`summarizeSources`),
`server/src/modules/intent/domain/links.ts:110` (`externalLink`).

pino messages of the step:

| Message | Level | Where |
|---|---|---|
| `intent: computed` | info | `server/src/modules/intent/application/ensure-pr-intent.ts:196` (`compute`); ids, model, tokens, cost, confidence, source counts, duration, `trigger` |
| `intent: reused` | info | `server/src/modules/intent/application/ensure-pr-intent.ts:171`; `reason` is `unchanged` or `github_unavailable` |
| `intent: extraction call` | info | `server/src/modules/intent/infrastructure/llm-intent.extractor.ts:88`; provider, model, tokens, cost |
| `intent: extraction failed` | error | `server/src/modules/intent/infrastructure/llm-intent.extractor.ts:102`; error message and known diagnostic fields |
| `intent: skipped` | warn | `server/src/modules/intent/index.ts:102` (`forReview`), and `server/src/modules/reviews/run-executor.ts:249` on a timeout or a throwing port; an unknown error is logged by name only |

## Consuming: the SSE route

`GET /runs/:id/events` is exempt from rate limiting. It bridges the bus to an async generator:
`server/src/modules/reviews/routes.ts:48` (`/runs/:id/events`).

- `subscribe` **replays the buffer first**, then streams live events, so a late subscriber still
  sees the whole run: `server/src/platform/sse.ts:63` (`RunBus.subscribe`).
- Each SSE message has `id = seq`, `event = kind`, `data = JSON(RunEvent)`:
  `server/src/modules/reviews/routes.ts:80` (`yield`).
- The stream ends on `done`. For a run that already completed, `onDone` fires on the next
  microtask so the stream closes right after the replay:
  `server/src/platform/sse.ts:90` (`RunBus.onDone`).

The client-side consumers are described in
[`../../client/docs/pr-page-data-flow.md`](../../client/docs/pr-page-data-flow.md).

## The trace document

On success the executor saves a full `RunTrace`: config (agent, version, provider, model, PR,
`source: 'local'`), stats, `prompt_assembly` from the engine, one `tool_calls` entry per chunk,
`raw_output`, `log` = the run's whole bus buffer, and `grounding_dropped` (below):
`server/src/modules/reviews/run-executor.ts:394` (`trace`). It is upserted by run id:
`server/src/modules/reviews/repository/run.repo.ts:187` (`saveRunTrace`), and read back by
`GET /runs/:id/trace` (404 when missing): `server/src/modules/reviews/routes.ts:120` (`/runs/:id/trace`).

`prompt_assembly.intent` holds the intent slot as it went into the prompt (cut to the engine's
limit), or null when the run had none: `reviewer-core/src/prompt.ts:163` (`assembly.intent`),
contract at `server/src/vendor/shared/contracts/trace.ts:54`.

## Grounding decisions in the trace (`grounding_dropped`)

The grounding gate in `reviewer-core` splits the model's findings into `kept` and `dropped`, each
dropped one with a reason (`reviewer-core/src/grounding.ts:94`, returns `{ kept, dropped }`), and the
engine passes the dropped list out as `ReviewOutcome.dropped` (`reviewer-core/src/review/run.ts:214`).
Before multi-agent review nothing saved it; now the executor writes it into the trace:
`server/src/modules/reviews/run-executor.ts:427` (`grounding_dropped: groundingDroppedOf(outcome.dropped)`).

| Field | Type | Meaning |
|---|---|---|
| `grounding_dropped` | `{ file, line, title, reason }[]`, optional | every finding the gate dropped; `line` is the finding's `start_line`; `[]` when the gate dropped none |

- `file`, `title` and `reason` pass through `cleanText` (no NUL, no lone surrogates) because the trace
  is a `jsonb` document: `server/src/modules/reviews/helpers.ts:139` (`groundingDroppedOf`).
- Contract: `server/src/vendor/shared/contracts/trace.ts:107` (`grounding_dropped`, `.optional()`).
  The client copy has the same field.
- Absent, not `[]`, in a legacy trace (saved before the field) and in the minimal trace of a failed or
  cancelled run (`traceFromBuffer` does not set it): `server/src/modules/reviews/run-executor.ts:582`
  (`traceFromBuffer`). Both still parse, and both show no list.
- The run log has the same drops as `info` lines, `grounding dropped "<title>": <reason>`
  (`reviewer-core/src/review/run.ts:203`).
- The trace drawer shows the list with a count badge when the field is present, a "none dropped" state
  for `[]`, and nothing when it is absent:
  `client/src/components/run-trace-drawer/_components/TraceBody/TraceBody.tsx:126` (`trace.grounding_dropped`).

## Project context in the trace

How the documents are chosen and read: [review-execution.md](review-execution.md#project-context).
The trace fields, all in `RunTrace` (`server/src/vendor/shared/contracts/trace.ts:96`; the client copy
is identical):

| Field | Type | Meaning |
|---|---|---|
| `specs_read` | `string[]` (required, as before) | paths injected, in injection order |
| `specs_read_tokens` | `{ path, tokens }[]`, nullish | tokens per injected document, same order |
| `specs_tokens` | `int`, nullish | total tokens of the injected documents |
| `specs_skipped` | `{ path, reason }[]`, nullish | documents that were attached but not injected; `reason` is one of `missing`, `unreadable`, `too large`, `refused`, `over budget` (`SpecSkipReason`, `trace.ts:66`) |
| `prompt_assembly.specs` | `string`, nullish | the whole `## Project context` section exactly as placed in the user message; null when none was injected |

When they are written, `server/src/modules/reviews/run-executor.ts:26` (`specsTraceFields`):

| Run | `specs_read` | the three new fields | `prompt_assembly.specs` |
|---|---|---|---|
| nothing attached (or no repo checkout, or the facade threw) | `[]` | absent | null |
| attached, at least one read | the read paths | present (`specs_skipped` may be `[]`) | the section |
| attached, all skipped | `[]` | present: `[]`, `0`, the skipped list | null |
| failed or cancelled run (`traceFromBuffer`) | `[]` | absent | null |
| legacy trace (before this feature) | as saved | absent, parsed as before | as saved |

Evidence for the last two rows: `server/src/modules/reviews/run-executor.ts:582` (`traceFromBuffer`),
`server/src/vendor/shared/contracts/trace.ts:100` (the new fields are `.nullish()`). The client shows
"none" for "Specs read" when `specs_read` and `specs_skipped` are both empty, a total and the skipped
list otherwise, and a "Project context — attached specs" block in prompt position:
`client/src/components/run-trace-drawer/_components/TraceBody/TraceBody.tsx:64`
(`specsRead` row), `:177` (`prompt_assembly.specs`).

Log lines of the step (`project context: …`) are in the run's `log`, like every other line; they
are listed in [review-execution.md](review-execution.md#log-lines).

## Failure and cancel

- **Failure** (provider missing, LLM error, schema failure): the run is completed as `failed` with
  `tokensIn: 0, tokensOut: 0, costUsd: null`, the error message, and a minimal trace built from the
  buffer: `server/src/modules/reviews/run-executor.ts:434` (`catch`),
  `server/src/modules/reviews/run-executor.ts:582` (`traceFromBuffer`). Tokens actually spent by a
  failed call are **not** recorded. That minimal trace has no `prompt_assembly.intent`, no
  project-context trace fields and no `grounding_dropped`; the intent and project-context lines are
  still in its `log`.
- **Cancel**: `POST /runs/:id/cancel` → `ReviewService.cancelRun` publishes an info line, sets the
  cancel flag, marks the row `cancelled` if still `running`, and completes the bus at once. That is
  why it also works for orphaned runs: `server/src/modules/reviews/service.ts:122` (`ReviewService.cancelRun`),
  `server/src/modules/reviews/repository/run.repo.ts:97` (`cancelRunIfRunning`).
- The engine checks `checkCancelled` only **before each chunk's LLM call**:
  `reviewer-core/src/review/run.ts:168` (`checkCancelled`). The executor's callback throws
  `RunCancelledError`, which becomes `status: 'cancelled'`:
  `server/src/modules/reviews/run-executor.ts:344` (`checkCancelled`).

## Run lifecycle routes

| Route | What it does | Code |
|---|---|---|
| `GET /pulls/:id/runs/active` | runs with `status='running'`, joined with agent name | `server/src/modules/reviews/repository/run.repo.ts:10` (`activeRunsForPull`) |
| `GET /pulls/:id/runs` | all runs, any status, newest first | `server/src/modules/reviews/repository/run.repo.ts:42` (`listRunsForPull`) |
| `DELETE /runs/:id` | deletes the run's reviews (findings cascade), then the run (trace cascades) | `server/src/modules/reviews/repository/run.repo.ts:81` (`deleteAgentRun`) |
| `DELETE /reviews/:id` | deletes one review and its findings | `server/src/modules/reviews/routes.ts:134` (`/reviews/:id`) |

The multi-agent read routes are in [Multi-agent runs](#multi-agent-runs-queued-finished_at-and-the-2-s-re-read).

## Multi-agent runs: `queued`, `finished_at` and the 2 s re-read

How a multi-agent run is started: [multi-agent-review.md](multi-agent-review.md). This section covers
the three things that differ from a single run: a state that is derived, an end time that is stamped,
and a read that is repeated.

### Derived `queued`

At most 4 agents of a request run at once (`MAX_PARALLEL_AGENTS`), but **every** run row is inserted up
front with `status = 'running'`. So a run still waiting for a slot looks like a running one in the
database. `queued` is therefore never stored; it is derived on read:

- The executor calls `tracker.markStarted(runId, Date.now())` when its pool takes the agent, and
  `tracker.forget(runId)` in `finally`: `server/src/modules/reviews/run-executor.ts:154` (`runWithLimit`
  worker), `:201`. The tracker is one in-memory map per module:
  `server/src/modules/reviews/infrastructure/in-memory-run-start.tracker.ts:4` (`InMemoryRunStartTracker`).
- `columnStatus(stored, startedAtMs)`: stored `running` with no start time is `queued`, with one it is
  `running`; `done`, `failed` and `cancelled` pass through; a null or unknown stored status is
  `failed`: `server/src/modules/reviews/domain/multi-agent-status.ts:11` (`columnStatus`).
- `queued` appears only in the `columns[].status` of `GET /multi-agent-runs/:id`. The multi-agent
  `status` is `running` while any column is `queued` or `running`:
  `server/src/modules/reviews/domain/multi-agent-status.ts:29` (`multiRunStatus`). Every other route
  (`/pulls/:id/runs`, `/pulls/:id/runs/active`) still says `running`.
- A queued column has `duration_ms: null`; a running one shows the time since `markStarted` (not the
  stored `duration_ms`, which is written only when the run ends):
  `server/src/modules/reviews/application/get-multi-agent-run.ts:49` (`durationMs`),
  `server/src/modules/reviews/domain/multi-agent-status.ts:37` (`liveDurationMs`).
- The tracker is read right after the database. A run that ends between the two reads can show
  `queued` for one re-read; the next read shows its real status
  (`server/src/modules/reviews/application/get-multi-agent-run.ts:18`, `GetMultiAgentRun`).
- It is in process memory, so it relies on one API instance per database. After a restart the tracker is
  empty but the boot reaper has already failed every `running` row, so no stale `queued` is shown.
- A run that fails before the pool starts it (the diff cannot be loaded) never gets `markStarted`; its
  stored status is `failed`, so it is not `queued`:
  `server/src/modules/reviews/run-executor.ts:115` (`failAll`).

### `finished_at` and the total duration

`multi_agent_runs.finished_at` (nullable, `server/src/db/schema/runs.ts:106`) is the wall-clock end of the
whole run, and `ran_at` its start.

| Who sets it | When | Code |
|---|---|---|
| executor, after each agent | `markFinishedIfSettled`: `finished_at = now()` where it is still null **and** no linked run is `running`; called in `finally` of every agent and after `failAll` | `server/src/modules/reviews/infrastructure/drizzle-multi-agent-run.writer.ts:52`, `server/src/modules/reviews/run-executor.ts:208` (`settleMulti`) |
| boot reaper (C3) | `markReapedFinished`: the same condition over all workspaces, run right after `reapStaleRunningRuns` has failed the orphans | `server/src/modules/reviews/infrastructure/drizzle-multi-agent-run.writer.ts:66`, `server/src/modules/reviews/service.ts:130` (`reapStaleRuns`) |

`settleMulti` swallows its own error, so a failed stamp never fails a run. Without the reaper's stamp, a
multi-agent run interrupted by a restart would keep `finished_at = null` for good.

`total_duration_ms` is `finished_at - ran_at`, and `null` while any column is `queued` or `running`
or while `finished_at` is still null: `server/src/modules/reviews/domain/multi-agent-status.ts:57`
(`runTotals`). Because the cancel defect (below) lets an executor go on after its row was set to
`cancelled`, all stored statuses can be ended while `finished_at` is still null; the total then stays
`null` until the executor settles. `total_cost_usd` sums the known costs (null when none is known) and
the token totals are sums with null counted as 0 (same function).

### The 2 s re-read (no SSE per column)

The results page does **not** open one SSE stream per agent: a browser allows 6 per origin. While the
multi-agent run is `running`, the client re-reads `GET /multi-agent-runs/:id` every 2 s and stops when
the status settles: `client/src/lib/hooks/multi-agent.ts:11` (`MULTI_AGENT_POLL_MS`), `:29`
(`refetchInterval`). A failed re-read keeps the data already shown. The only SSE stream on that page is
the one of the open trace drawer (`useRunEvents`, only while its run is queued or running):
`client/src/components/run-trace-drawer/RunTraceDrawer.tsx:49`. In numbers: at most 8 columns are read
by 1 request per 2 s, plus at most 1 stream.

### The three read routes

| Route | Returns | Code |
|---|---|---|
| `GET /multi-agent-runs/latest` | `{ id, pr_id, pr_number }` of the workspace's newest multi-agent run (by `ran_at`, then id), or `null` | `server/src/modules/reviews/http/multi-agent.routes.ts:18`, `server/src/modules/reviews/infrastructure/drizzle-multi-agent-run.reader.ts:79` (`latest`) |
| `GET /multi-agent-runs/:id` | the PR, status, `ran_at`, `finished_at`, totals, `columns`, `conflicts` (location rows) and `groups`; 404 for an unknown id, a non-uuid id or another workspace's id | `server/src/modules/reviews/http/multi-agent.routes.ts:28`, `server/src/modules/reviews/application/get-multi-agent-run.ts:29` (`execute`) |
| `GET /run-estimates` | per agent with at least one counted run: `est_duration_ms`, `est_cost_usd` (null when no cost is known), `runs_counted` | `server/src/modules/reviews/http/multi-agent.routes.ts:37`, `server/src/modules/reviews/application/get-run-estimates.ts:18` (`execute`) |

`latest` is a static segment and wins over `:id`. The `:id` param is a plain string so that a non-uuid
id is a 404 from the use case, not a 422 from the schema:
`server/src/modules/reviews/http/multi-agent.routes.ts:27`.

## Boot reaper

Before listening, `app.ts` awaits `reapStaleRuns`, which sets every `running` row to `failed` and then
stamps `finished_at` on every multi-agent run that has none and no `running` child
(`markReapedFinished`, see above). It assumes one API instance per database:
`server/src/app.ts:92` (`reapStaleRuns`), `server/src/modules/reviews/service.ts:130`
(`ReviewService.reapStaleRuns`), `server/src/modules/reviews/repository/run.repo.ts:108`
(`reapStaleRunningRuns`).

## Pitfalls

- **Cancel does not stop a running review, in single-pass or map-reduce.** `cancelRun` sets the
  cancel flag, awaits `cancelRunIfRunning`, then calls `runBus.complete` right away
  (`server/src/modules/reviews/service.ts:122`, `ReviewService.cancelRun`), and `complete` deletes
  the flag (`server/src/platform/sse.ts:79`). The runner reads the flag only at chunk checkpoints
  (`reviewer-core/src/review/run.ts:168`, `checkCancelled`), so it sees it only if a checkpoint
  falls inside that one-UPDATE window; every later chunk sees `false`. When the run finishes,
  `completeAgentRun` has no `status = 'running'` guard
  (`server/src/modules/reviews/repository/run.repo.ts:150`), so the review is saved and the row
  turns from `cancelled` back to `done`. Not fixed yet (see `server/insights.md`). It also makes
  "Stop run" weak for the agents of a multi-agent run: each child is cancelled one by one with this
  route, and there is no call that cancels a whole multi-agent run.
- `RunBus.complete` deletes the emitter but never the buffer
  (`server/src/platform/sse.ts:76`, `RunBus.complete`): buffers stay in memory until restart.
- Failed and cancelled runs report `0/0` tokens, not null. Treat "both zero" as "no usage"
  (see `client/insights.md`).
