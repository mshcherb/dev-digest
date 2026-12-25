# Multi-agent review

How one `POST /pulls/:id/review` starts 1–8 agents as one **multi-agent run**, how they are executed,
and how the results are read back as columns, finding groups and location rows. Spec:
[`../../specs/2026-12-23-multi-agent-review/spec.md`](../../specs/2026-12-23-multi-agent-review/spec.md).
The single-agent path it extends is in [review-execution.md](review-execution.md); the derived `queued`
state, `finished_at`, the 2 s re-read and `grounding_dropped` are in
[run-events-and-trace.md](run-events-and-trace.md#multi-agent-runs-queued-finished_at-and-the-2-s-re-read).
The UI is in [`../../client/docs/multi-agent-review-pages.md`](../../client/docs/multi-agent-review-pages.md).

All new code is in the onion rings of the `reviews` module (`domain/`, `application/`, `infrastructure/`,
`http/`); the legacy files only gained calls and fields.

## Starting a run

```mermaid
sequenceDiagram
  participant UI as client
  participant R as POST /pulls/:id/review
  participant S as ReviewService
  participant W as DrizzleMultiAgentRunWriter
  participant X as ReviewRunExecutor (background)
  UI->>R: { agentIds: [1..8 ids] }
  R->>S: parseRunMode → resolveTargets (404 if an id is unknown)
  S->>W: createWithRuns (one transaction)
  W-->>S: multiRunId + one runId per agent
  S-->>UI: { runs, reviews: [], multi_run_id }
  S-)X: executeRuns (not awaited)
  X->>X: diff + intent once, then pool of 4
```

- **Body.** `RunRequest` has `agentId`, `all` and `agentIds`; the schema only types them, the rule is in
  `parseRunMode`: `server/src/vendor/shared/contracts/platform.ts:315` (`RunRequest`),
  `server/src/modules/reviews/domain/run-request.ts:29` (`parseRunMode`).
- **Validation, before any row is written.** `agentIds` empty, longer than 8 (`MAX_AGENTS_PER_RUN`),
  with a duplicate, or sent next to `agentId` or `all`, and a body with none of the three, are all
  `AppError('invalid_run_request')`, which is HTTP **400**: `server/src/modules/reviews/domain/run-request.ts:31`,
  `server/src/http/error-status.ts:17`. The 400 comes from the use case, not from the schema (so it is not a 422).
- **Unknown agent.** `resolveTargets` looks every id up in the workspace; an id that is not a uuid shape or
  not an agent of the workspace is a **404** `Agent not found`, and nothing was written:
  `server/src/modules/reviews/service.ts:84` (`resolveTargets`).
- **`multi_run_id`.** Only the `agentIds` form creates a parent row. `{agentId}` and `{all:true}` behave
  as before and answer `multi_run_id: null`: `server/src/modules/reviews/routes.ts:34`
  (`{ multi: mode.kind === 'multi' }`), `server/src/modules/reviews/service.ts:165` (`runReview`).
  A single id in `agentIds` is still a multi-agent run of one column; the PR-page picker sends
  `agentId` for exactly one agent and `agentIds` for two or more (client side, see the client doc).
- **One transaction** inserts the `multi_agent_runs` row and one `agent_runs` row per agent, status
  `running`, `source: 'local'`, `multi_run_id` set: `server/src/modules/reviews/infrastructure/drizzle-multi-agent-run.writer.ts:15`
  (`createWithRuns`). Each run row is a separate insert with `ran_at = clock_timestamp()`, because `now()` is
  the same for a whole transaction and column order and the "earliest run" tie-break use `ran_at`
  (`:27-43`). The response `runs` are in the order of `agentIds`.
- **Agent name and version snapshot.** Each run row stores `agent_name` and `agent_version` as they are at
  start (`:41-42`; single runs too: `server/src/modules/reviews/service.ts:195`). Renaming or deleting the agent
  later does not change them. The name shown is the snapshot, else the agent's current name, else
  `Deleted agent`: `server/src/modules/reviews/domain/attribution.ts:16` (`attributionName`).
  `agent_runs.agent_id` is `ON DELETE SET NULL`, so a deleted agent's runs and findings stay in the multi-agent
  run with `agent_id: null`: `server/src/db/schema/runs.ts:17`.
- The route keeps its 10 per minute rate limit: `server/src/modules/reviews/routes.ts:29`.

## Executing

`ReviewRunExecutor.executeRuns` is the same executor as for a single run; per request it:

1. loads the diff once and derives the intent once, so every agent gets the same ones; a diff failure fails
   **every** run with the same error and a trace each (`failAll`):
   `server/src/modules/reviews/run-executor.ts:115`, `:139`, `:150`;
2. runs the agents through a bounded pool, at most `MAX_PARALLEL_AGENTS = 4` at a time, in request order; the
   next waiting agent starts when one ends and one rejection never stops the others:
   `server/src/modules/reviews/run-executor.ts:154` (`runWithLimit`),
   `server/src/modules/reviews/application/run-pool.ts:6`, `server/src/modules/reviews/domain/constants.ts:57`;
3. persists each failure or cancel of an agent itself (status, error text, trace), so the other agents run to
   their own end status: `server/src/modules/reviews/run-executor.ts:186` (`catch`);
4. calls `markFinishedIfSettled` after each agent (see the run-events doc for `finished_at`).

The pool is per request: two requests at once can run 8 agents together.

## Reading a run: `GET /multi-agent-runs/:id`

`GetMultiAgentRun` reads the run, its linked `agent_runs` (ordered by `ran_at`, then id) and, per run, its
`kind = 'review'` review and findings: `server/src/modules/reviews/infrastructure/drizzle-multi-agent-run.reader.ts:10`
(`get`). It builds the response in `server/src/modules/reviews/application/get-multi-agent-run.ts:29` (`execute`):

| Part | Rule | Code |
|---|---|---|
| `columns` | one per linked run, in start order; status per the run-events doc; `duration_ms` live while running | `get-multi-agent-run.ts:35` |
| `status` | `running` while any column is `queued` or `running`; `done` when all are `done`; `partial` when some are; else `failed` | `server/src/modules/reviews/domain/multi-agent-status.ts:29` (`multiRunStatus`) |
| `attribution` | `FindingAttribution` on every column and every finding: `run_id`, `agent_id` (or null), `agent_name`, `agent_version` (or null), `source`, `multi_run_id` | `server/src/modules/reviews/domain/attribution.ts:25` (`buildAttribution`), contract `server/src/vendor/shared/contracts/observability.ts:26` |
| `groups` | findings of one location cluster (same file, overlapping inclusive line ranges, merged transitively) that are duplicates (same category and same severity, **or** title word Jaccard at least 0.3), merged transitively; only groups of 2+ members; representative = highest severity, then confidence, then earliest run, then lowest id; no stored finding is changed | `server/src/modules/reviews/domain/finding-grouping.ts:68` (`clusterByLocation`), `:96` (`areDuplicates`), `:164` (`buildFindingGroups`) |
| `conflicts` | one location row per cluster (it is the contract's name for the rows), with one take per column: the agent's best severity, `ignored` ("did not flag") for a `done` agent without a finding there, `failed`, `cancelled`, or `pending` for a `queued` / `running` agent | `server/src/modules/reviews/domain/location-rows.ts:40` (`takeFor`), `:71` (`buildLocationRows`) |
| `is_conflict` | among `done` agents only: some flagged and some did not, or the flagging agents gave different severities; `failed`, `cancelled` and `pending` never make a conflict | `server/src/modules/reviews/domain/location-rows.ts:62` (`isConflict`) |
| totals | see the run-events doc | `server/src/modules/reviews/domain/multi-agent-status.ts:57` (`runTotals`) |

Grouping and rows depend only on the set of findings, not on their order (the sorts are canonical:
`finding-grouping.ts:31`). The DTO maps the domain view to the snake_case contract
`MultiAgentRun`: `server/src/modules/reviews/http/multi-agent.dto.ts:90` (`toMultiAgentRunDto`).

Differences from the other run reads: `GET /pulls/:id/runs` and `/runs/active` know nothing of `queued`,
and the PR page still lists the child runs one by one.

## Estimates: `GET /run-estimates`

For every agent of the workspace with at least one counted run, the mean of its **last 10 done local runs**
(`ESTIMATE_RUN_LIMIT`): `server/src/modules/reviews/application/get-run-estimates.ts:5`.

- The reader ranks each agent's runs with `row_number() over (partition by agent_id order by ran_at desc, id desc)`
  and keeps `status = 'done'`, `source = 'local'` rows of agents that still exist (inner join on `agents`):
  `server/src/modules/reviews/infrastructure/drizzle-run-estimate.reader.ts:9` (`lastDoneLocalRuns`).
- `est_duration_ms` = rounded mean duration, a null duration counting as 0. `est_cost_usd` = mean over the runs
  with a known cost, `null` when none has one. `runs_counted` is how many runs were used:
  `server/src/modules/reviews/domain/run-estimate.ts:16` (`estimateFor`).
- An agent without runs has no entry (the contract requires `runs_counted >= 1`); the list is ordered by agent
  id. The client treats a failed estimate call as "no estimate" and still lets the run start.
- It uses the existing indexes `agent_runs_agent_ran_at_idx` and `agent_runs_workspace_ran_at_idx`
  (`server/src/db/schema/runs.ts:63`); no migration was added for it.

## Schema

`agent_runs.multi_run_id` (nullable, `ON DELETE SET NULL`, indexed), `agent_runs.agent_name`,
`agent_runs.agent_version` (the snapshot) and `multi_agent_runs.finished_at` (nullable):
`server/src/db/schema/runs.ts:37`, `:39`, `:41`, `:65`, `:106`; migration
`server/src/db/migrations/0018_multi_agent_runs.sql`, which also backfills `agent_name` of existing runs from
the agent's current name (`agent_version` of old runs stays null). `multi_agent_runs` is no longer an empty
table; see [data-model.md](data-model.md).

## Known limits

- Whole-run cancel does not exist. Each child is cancelled through `POST /runs/:id/cancel`, which has the
  known defect described in [run-events-and-trace.md](run-events-and-trace.md#pitfalls).
- `queued` depends on in-process memory (one API instance per database).
- There is no `started_at` on a column; a running column's `duration_ms` is the time since the executor
  started it, a finished column's is the stored value.
- The pool of 4 is per request, not global.
