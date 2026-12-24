## Development Plan: Multi-Agent Review
Status: ready
Spec: specs/2026-12-23-multi-agent-review/spec.md (SPEC-04)

### Acceptance criteria (from the spec)
- AC-01: `agentIds` creates one multi-agent run + N linked agent runs, returns `multi_run_id` and `runs`
- AC-02: invalid `agentIds` / mixed fields / none → 400 `invalid_run_request`, no rows
- AC-03: unknown agent id → 404, no rows
- AC-04: `{agentId}` / `{all:true}` unchanged, `multi_run_id: null`
- AC-05: diff loaded and intent derived once per request
- AC-06: at most 4 agents at the same time, next starts when one ends
- AC-07: one agent's failure/cancel does not affect the others; failed run keeps status, error, trace
- AC-08: diff load failure fails every run with the same error and a trace each
- AC-09: agent name and version snapshot stored with the run
- AC-10: deleted agent keeps its runs and findings in multi-agent runs (stored name, `agent_id: null`)
- AC-11: trace stores the findings dropped by the grounding gate; legacy traces still parse
- AC-12: `GET /multi-agent-runs/:id` shape; 404 for unknown / other workspace
- AC-13: multi-agent run status and derived `queued` column status
- AC-14: total wall time, cost and token sums
- AC-15: `GET /multi-agent-runs/latest`
- AC-16: every finding carries a full `FindingAttribution`
- AC-17: location clusters (same file, overlapping lines, transitive)
- AC-18: duplicate groups (title Jaccard ≥ 0.3 or same category + severity, transitive)
- AC-19: representative, highest severity, all members; stored findings unchanged
- AC-20: order-independent grouping
- AC-21: one location row per cluster with one take per agent run
- AC-22: conflict rule
- AC-23: "Show only conflicts" + empty texts
- AC-24: `pending` takes while agents run, updated live, never a conflict
- AC-25: PR page picker lists all agents, enabled preselected, Select all / Clear
- AC-26: picker button labels
- AC-27: picker with ≥ 2 agents starts `agentIds` run and opens results
- AC-28: picker with 1 agent starts a single-agent run and stays on the PR page
- AC-29: "Configure agents…" opens Configure run with the PR
- AC-30: more than 8 selected → disabled + "At most 8 agents per run"
- AC-31: Configure run PR choice (no stale PRs) and "Pick a pull request first"
- AC-32: agent cards with estimates from the last 10 done local runs
- AC-33: total estimate with cap 4
- AC-34: Configure run button labels and start
- AC-35: start failure keeps selection, shows error
- AC-36: `/multi-agent-review` lands on latest run or Configure run
- AC-37: "Start new review" opens Configure run with the PR
- AC-38: deep link / reload; "Multi-agent run not found"
- AC-39: sidebar GLOBAL group "Multi-Agent Review", active, no MISSING_MESSAGE
- AC-40: Columns layout (≥ 220 px, 5 side by side, horizontal scroll)
- AC-41: column header content and score ring colours
- AC-42: Queued / Running with elapsed time, live end status
- AC-43: Failed / Cancelled columns
- AC-44: column findings list / "No findings from this agent"
- AC-45: Tabs mode tab strip and summary card
- AC-46: finding detail and actions in Tabs mode (no "Reply to author")
- AC-47: accept / dismiss persisted and shown in both modes and on the PR page
- AC-48: "Turn into eval case" opens the existing eval-case flow
- AC-49: "Learn" disabled with tooltip, no request
- AC-50: "Grouped findings" list
- AC-51: "View trace" drawer: live log + Stop run while running; stats and dropped list after
- AC-52: late trace → loading, then trace
- AC-53: "Stop run" cancels one run only
- AC-54: results header text, toggle, "Start new review"
- AC-55: loading skeleton, error + Retry, "Could not refresh"
- AC-56: mode switch keeps run, conflicts toggle, expanded groups
- AC-57: "No agents yet" in Configure run and picker
- AC-58: "estimate unavailable", run still allowed
- AC-59: API restart reaps unfinished runs; multi status `partial` / `failed`
- AC-60: model and author text rendered as text / sanitised markdown
- AC-61: merged/closed warning in picker and Configure run
- AC-62: PR run history lists child runs
- AC-63: queued child runs appear in PR active runs
- AC-64: estimates in one request, only agents with counted runs
- AC-65: run without stored name → current agent name or "Deleted agent"
- AC-66: broken live stream → column keeps updating from re-reads
- AC-67: intent failure → agents run without intent, logged
- AC-68: Configure run "Select all" / "Clear all"
- AC-69: "No agent runs left in this review"
- AC-70: CI-run trace shows "Prompt not recorded for CI runs"
- AC-71: CI runs and findings on the PR page with Accept, Dismiss, Turn into eval case
- NFR-01: no added tokens or model calls; N reviews identical to single reviews
- NFR-02: cap 4 at once, max 8 per request
- NFR-03: `GET /multi-agent-runs/:id` (8 agents, 400 findings) < 500 ms
- NFR-04: deterministic groups and rows
- NFR-05: status change visible within 3 s
- NFR-06: estimates over 10 000 runs < 300 ms
- NFR-07: start log line + multi-run id in per-agent log lines
- NFR-08: rate limit 10/min stays
- NFR-09: 8-agent run + open drawer: all columns live within 3 s, no stalled requests

### Scope
In: `server/src/modules/reviews/**` (start flow, parallel executor, snapshot, multi-agent read side, estimates, run
history names), `server/test/multi-agent-*.test.ts` / `*.it.test.ts`; client PR page picker, new route
`client/src/app/multi-agent-review/**`, promoted `client/src/components/{run-trace-drawer,run-log,finding-card,eval-case-action}/**`,
`client/src/lib/hooks/{reviews,trace,multi-agent}.ts`, `client/src/lib/{finding-location,agent-selection}.ts`, messages
`multiAgentReview.json` (new), `prReview.json`, `runs.json`; shared files `client/src/vendor/ui/nav.ts` (GLOBAL group
only), `client/src/test/render.tsx` (own namespaces only).
Out of scope: shared contracts (both `vendor/shared` copies), `server/src/db/schema/**`, migrations (none needed:
0018 already has every column), `server/src/modules/{ci,agents}/**`, `agent-runner/**`, `server/src/composition.ts`,
`server/src/kernel/errors.ts`, `server/src/http/error-status.ts`, `server/src/adapters/mocks.ts`, `reviewer-core/**`,
`scripts/**`, `e2e/**`, CI Runs pages, agent CI tab, the cancel defect, PR-page Timeline grouping (P-1), P-2, P-3.

### Context used
- `specs/2026-12-23-multi-agent-review/spec.md` — all ACs, NFRs, ECs, Shared agreements (file owners, ports, checks).
- `specs/2026-12-23-export-to-ci/spec.md:676-687` — B writes CI `agent_runs`/`reviews`/`findings` with `source='ci'`
  and the local `agent_id`; A's PR page must list them (AC-71), estimates exclude them (AC-32).
- Root `CLAUDE.md`, `server/CLAUDE.md`, `client/CLAUDE.md` — commands, conventions, two `vendor/shared` copies.
- `docs/adr/0001-onion-architecture-for-server.md`, `docs/adr/0002-frontend-architecture-for-client.md` (via the
  `onion-architecture` / `frontend-architecture` skills) — ring placement, promotion rule, import direction.
- Code verified: `server/src/modules/reviews/{routes,service,run-executor,index,runtime,helpers,repository}.ts`,
  `repository/{run,review}.repo.ts`, `application/ports.ts`; `server/src/db/schema/runs.ts` (0018 columns present);
  `server/src/vendor/shared/contracts/{observability,trace,review-api}.ts` (all SPEC-04 contracts present);
  `server/src/kernel/{errors,ports}.ts`, `server/src/http/error-status.ts` (`invalid_run_request: 400` exists);
  `reviewer-core/src/review/run.ts:98-104` (`ReviewOutcome.dropped` already returned); `server/src/platform/run-logger.ts`;
  `server/test/{reviews.it.test.ts,helpers/runs.ts}`; client PR page `page.tsx`, `RunReviewDropdown`, `RunTraceDrawer`,
  `FindingCard`, `EvalCaseAction`, `run-log.ts`, `finding-location.ts`, `lib/hooks/{reviews,trace}.ts`,
  `vendor/ui/{nav.ts,shell/Sidebar.tsx,primitives/CircularScore.tsx}`, `components/app-shell/helpers.ts`,
  `messages/en/{shell,runs}.json`, `test/render.tsx`, `i18n/request.ts`, `lib/architecture.test.ts`.
- `server/insights.md`:
  - "server unit tests that call `buildApp` write to the dev database" → `DATABASE_URL=…127.0.0.1:1…` on every server vitest.
  - "a new LLM step in the review run makes integration suites use the developer's real keys" → `MockSecretsProvider` + `MockGitHubClient`.
  - "a run is `done` before its trace row is saved" → tests wait for the `run_traces` row; drawer retries (AC-52).
  - "cancelling a running review does not stop it" → AC-53 tests assert only the other runs.
  - "a `done` run can have no review" / "PR-list SCORE and FINDINGS use different bases" → join findings by `reviews.run_id = agent_runs.id AND kind='review'`.
  - "an invalid `:id` answers 422" → multi-run `:id` param is a plain string, uuid checked in the use case (404, AC-12).
  - "a route-level `rateLimit` is only testable with `nodeEnv: 'production'`" → NFR-08 test.
  - "a zod response schema drops unknown fields and 500s" → new routes assert every field in integration tests.
  - "`import type` cycles still fail `pnpm arch:check`" → shared types in `application/ports.ts`, not in service/executor.
  - "`pnpm typecheck` does not type-check `server/test/**`" → tests must actually execute the changed paths.
  - "NFR-03 500 documents … flake" (2026-12-17 fix) → timing tests take the fastest of 3 attempts.
  - "model text with NUL … `jsonb` rejects the insert" → grounding dropped titles pass through a clean step before the trace insert.
- `client/insights.md`:
  - "`RunTraceDrawer` live-log path is unreachable" → pass `running` from both callers (AC-51).
  - "`src/test/render.tsx` lists message namespaces explicitly" → add `runs`, `multiAgentReview`.
  - "`architecture.test.ts` also checks test files" → `@/` imports in moved tests.
  - "a value import from `@devdigest/shared` breaks the Next build" → `import type` only.
  - "`FindingCard.defaultExpanded` is read only on mount" → key lists by mode/filter.
  - "absolute-positioned popovers … get clipped" → picker renders through `AnchoredPopover`.
  - "no `@testing-library/user-event`" → `fireEvent` only.
  - "`mockApi` routes match the URL path only".
  - "a dialog rendered after an early `return` is lost" → keep drawer/eval dialog mounted beside every branch.
- Root `insights.md`: "Claude Code shell check blocks `cd`/`cat` into `[repoId]` route folders" → moves of PR-route files with Read/Write/Edit or a scratch script, not `cd`; "test-writer … red proof stops at module missing".

### Constraints
- No change to shared contracts, migrations, `db/schema`, adapter methods, `server/src/modules/ci/**`, `agent-runner/**`, `composition.ts`, `kernel/errors.ts`, `http/error-status.ts`, `adapters/mocks.ts`, `reviewer-core/**` — spec "Owned directories and files", caller hard constraints.
- No new migration and no new dependency — caller; `p-queue` exists but the pool is plain TS so `application/` stays dependency-free.
- New server code in rings inside `modules/reviews/`; legacy `routes.ts`/`service.ts`/`run-executor.ts`/`repository/*.ts` change by one-line calls or by fields on existing statements, never new `db.*` calls — onion-architecture skill, "Transition period".
- Every new route declares params and `response`; errors are `AppError` codes only (`invalid_run_request`, `not_found`) — onion-architecture, `server/CLAUDE.md`.
- Every query scoped by `workspaceId` — `server/CLAUDE.md`.
- Server vitest commands start with `DATABASE_URL=postgres://devdigest:devdigest@127.0.0.1:1/devdigest`; suites that start runs pass `MockSecretsProvider` and `MockGitHubClient` — caller, server insights.
- A test importing `test/helpers/pg.ts` is named `*.it.test.ts` — `server/CLAUDE.md`.
- New server test files are prefixed `multi-agent-` so they never collide with B's tests in `server/test/` — Shared agreements item 4 (overlap check).
- Client: API only via `lib/hooks/*` + `apiFetch`; strings in `messages/en/*.json`; `@devdigest/shared` as `import type`; named exports; `@/` across folders; routes never import sibling routes (promote to `src/components/`) — `client/CLAUDE.md`, frontend-architecture.
- Shared files: `nav.ts` gets only a GLOBAL group with key `multi-agent`; `shell.json` needs no change (`nav.multi-agent` exists); `render.tsx` gets only `runs` and `multiAgentReview` — Shared agreements item 4.
- No e2e flows; browser checks are manual in the worktree stack (Postgres `devdigest-review-pg` :5434, API 3201, web 3200); `./scripts/e2e.sh` only with `E2E_PG_CONTAINER=devdigest-review-e2e-pg E2E_PG_PORT=5444 E2E_API_PORT=3211 E2E_WEB_PORT=3210`; never the dev DB or ports 3000/3001 — spec item 5, caller.
- Paid live checks only with `deepseek/deepseek-v4-flash`, total ≤ $2 — caller.
- The implementer works in the current branch; no commit/push/branch steps.

### Spec clarifications (user-approved 2026-12-24)
The spec file stays unchanged in this stage; these decisions are binding for the plan and are cited as C1–C3.
- **C1 (EC-2 vs AC-21/AC-23):** "No overlapping findings" appears only when the run has no location rows, i.e. with a
  single agent only when that agent has no findings. A single agent with findings gets one row per cluster
  (one take each, never a conflict). AC-21 and AC-22 stay as written. Used by steps 7 and 20.
- **C2 (AC-42 elapsed time):** for a column whose stored run is `running` and that the executor has started, the server
  reports the time since the executor started it in the existing nullable `AgentColumn.duration_ms`; the UI counts on
  locally between re-reads. A `queued` column has `duration_ms: null`, and the UI shows the time since the multi-agent
  run started (`ran_at`). No contract shape change. Used by steps 3, 8 and 18.
- **C3 (finished_at after restart):** the boot reaper sets `multi_agent_runs.finished_at` to the reap time for every
  multi-agent run with a reaped child and a null `finished_at` (wall time then includes the downtime). Used by steps 3
  and 9.

### Affected modules and contracts
- `reviews` module (server) — new domain rules, use cases, Drizzle writer/readers, in-memory run-start tracker, routes
  `GET /multi-agent-runs/latest`, `GET /multi-agent-runs/:id`, `GET /run-estimates`; `POST /pulls/:id/review` gains the
  `agentIds` mode and `multi_run_id`; executor runs agents through a pool of 4; traces gain `grounding_dropped`;
  run history and active runs fall back to the stored agent name.
- Tables (read/write, no schema change): `multi_agent_runs` (insert, `finished_at`), `agent_runs` (`multi_run_id`,
  `agent_name`, `agent_version`), `run_traces.trace` (`grounding_dropped`); `reviews`, `findings` read only.
- Contracts used, not changed: `RunRequest`, `ReviewRunResponse`, `MultiAgentRun`, `AgentColumn`, `AgentColumnFinding`,
  `FindingAttribution`, `FindingGroup`, `Conflict`, `ConflictTake`, `MultiAgentRunLatest`, `AgentRunEstimate`,
  `RunTrace.grounding_dropped`.
- Client: PR page header picker (replaces `RunReviewDropdown`), promoted components, new route, hooks, nav entry.

### Steps
1. Add the request-mode rule: `parseRunMode({agentId, all, agentIds})` returns `{kind:'single',agentId}` /
   `{kind:'all'}` / `{kind:'multi',agentIds}`; throws `AppError('invalid_run_request')` when `agentIds` is empty, has more
   than 8 ids, has a duplicate, is combined with `agentId` or `all` (field present, any value), or when none of the
   three is present. Add `isUuidShape(id)` and the constants `MAX_AGENTS_PER_RUN = 8`, `MAX_PARALLEL_AGENTS = 4`.
   covers: AC-02, AC-03, NFR-02
   files: `server/src/modules/reviews/domain/run-request.ts` (new), `server/src/modules/reviews/domain/constants.ts` (existing), `server/test/multi-agent-run-request.test.ts` (new)
   skills: onion-architecture, zod
   insights: server/insights.md — "an invalid `:id` answers 422 `validation_error`, not 400"
   verify: `cd server && DATABASE_URL=postgres://devdigest:devdigest@127.0.0.1:1/devdigest pnpm exec vitest run test/multi-agent-run-request.test.ts` → all `AC-02: …` cases green
   depends on: none

2. Add a dependency-free bounded pool `runWithLimit(items, limit, worker)`: starts up to `limit` workers, starts the next
   item (in input order) as soon as one settles, never lets one rejection stop the others, resolves when all settled
   (returns per-item `fulfilled`/`rejected`).
   covers: AC-06, AC-07, NFR-02
   files: `server/src/modules/reviews/application/run-pool.ts` (new), `server/test/multi-agent-run-pool.test.ts` (new)
   skills: onion-architecture, typescript-expert
   insights: none
   verify: `cd server && DATABASE_URL=postgres://devdigest:devdigest@127.0.0.1:1/devdigest pnpm exec vitest run test/multi-agent-run-pool.test.ts` → "AC-06: 8 items, controllable fake worker, max observed concurrency 4, all 8 end", "AC-06: next starts when the earliest ends", "AC-07: one rejecting worker, the other 7 fulfil" green
   depends on: none

3. Add the write-side ports and implementations:
   - `application/ports.ts`: `RunStartTracker` (`markStarted(runId, atMs)`, `startedAt(runId): number | undefined`, `forget(runId)`), `MultiAgentRunWriter` (`createWithRuns(workspaceId, prId, agents[]) → { multiRunId, runIds[] }`, `markFinishedIfSettled(workspaceId, multiRunId)`, `markReapedFinished()`), agent snapshot input type `{ id, name, version, provider, model }`.
   - `infrastructure/in-memory-run-start.tracker.ts`: a `Map`; one instance per module.
   - `infrastructure/drizzle-multi-agent-run.writer.ts`: one transaction inserts the `multi_agent_runs` row and N `agent_runs` rows (`status 'running'`, `source 'local'`, `multi_run_id`, `agent_name`, `agent_version`, `ran_at = clock_timestamp()` so ran_at follows the request order; plain `now()` is equal for all rows of one transaction). `markFinishedIfSettled` sets `finished_at = now()` only when it is null and no linked run is `running`. `markReapedFinished` (C3) sets `finished_at = now()` for multi-agent runs with null `finished_at` and no `running` child, called right after the existing reaper.
   - Legacy `repository/run.repo.ts` `createAgentRun` (and the `ReviewRepository` wrapper) take optional `agentName`/`agentVersion` and write them (fields on the existing insert), so single-agent runs carry the snapshot too.
   covers: AC-01, AC-09, AC-13, AC-59
   files: `server/src/modules/reviews/application/ports.ts` (existing), `server/src/modules/reviews/infrastructure/in-memory-run-start.tracker.ts` (new), `server/src/modules/reviews/infrastructure/drizzle-multi-agent-run.writer.ts` (new), `server/src/modules/reviews/repository/run.repo.ts` (existing), `server/src/modules/reviews/repository.ts` (existing), `server/test/multi-agent-tracker.test.ts` (new)
   skills: onion-architecture, drizzle-orm-patterns, postgresql-table-design
   insights: server/insights.md — "`import type` cycles still fail `pnpm arch:check` (`no-circular`)"
   verify: `cd server && DATABASE_URL=postgres://devdigest:devdigest@127.0.0.1:1/devdigest pnpm exec vitest run test/multi-agent-tracker.test.ts && pnpm typecheck` → green, 0 type errors (writer proven by the it-tests of steps 4, 5, 9)
   depends on: none

4. Wire the start flow:
   - `routes.ts` POST `/pulls/:id/review`: call `parseRunMode`.
   - `service.resolveTargets`: resolves `multi` ids with `agents.getById` per id. A non-uuid id or a missing agent throws `NotFoundError` before any write (AC-03).
   - `service.runReview(…, { multi })`: for `multi` it uses `MultiAgentRunWriter.createWithRuns` (passed in through `ReviewService` deps from `index.ts`). Otherwise it uses `createAgentRun` with the snapshot fields.
   - The response is `{ pr_id, runs, reviews: [], multi_run_id }` with `multi_run_id: null` for single/all.
   - One API log line `review: multi-agent run started` with `{ multiRunId, prId, agentCount }` (NFR-07).
   - The rate-limit config stays as it is (NFR-08).
   - `service.reapStaleRuns` also calls `markReapedFinished` (C3).
   - Integration tests in `multi-agent-start.it.test.ts`, each named after its AC:
     - AC-01, AC-02 (each invalid case is 400 with code `invalid_run_request`, row counts unchanged), AC-03, AC-04, AC-09 (rename the agent after the run; the run keeps the old name and version).
     - AC-62 (`GET /pulls/:id/runs` lists the children). AC-63 (with a gated LLM double holding 6 agents, `GET /pulls/:id/runs/active` lists all 6).
     - EC-21 (two parallel starts give two parents). EC-25 (the seed review is in no multi-run).
     - NFR-08 (the 11th request in a minute gets 429, with `nodeEnv: 'production'`). NFR-07 (a captured logger has the start line).
   covers: AC-01, AC-02, AC-03, AC-04, AC-09, AC-59, AC-62, AC-63, NFR-02, NFR-07, NFR-08
   files: `server/src/modules/reviews/routes.ts`, `server/src/modules/reviews/service.ts`, `server/src/modules/reviews/index.ts` (existing), `server/test/multi-agent-start.it.test.ts` (new), `server/test/helpers/gated-llm.ts` (new: test-local `LLMProvider` double whose calls wait on a gate, counts in-flight calls and records prompts)
   skills: onion-architecture, fastify-best-practices
   insights: server/insights.md — "a route-level `rateLimit` is only testable with `nodeEnv: 'production'`, and a 409 counts"; "a new LLM step in the review run makes integration suites use the developer's real keys"
   verify: `cd server && DATABASE_URL=postgres://devdigest:devdigest@127.0.0.1:1/devdigest pnpm exec vitest run test/multi-agent-run-request.test.ts && pnpm typecheck` → green (the it-file runs at the end of the run)
   depends on: 1, 3

5. Make the executor parallel and observable:
   - `executeRuns` runs the jobs through `runWithLimit(jobs, MAX_PARALLEL_AGENTS, …)`. The diff and intent stay once per request (AC-05, AC-67 unchanged).
   - At each job start: `tracker.markStarted(runId, Date.now())`. At its end: `forget`. After each job settles and inside `failAll`: `writer.markFinishedIfSettled` when the job has a multi-run id.
   - Per-agent start/done/failed log lines include `multiRunId` (NFR-07).
   - The done trace gets `grounding_dropped` from `outcome.dropped` mapped to `{file, line: start_line, title, reason}`, with titles and reasons cleaned of NUL and lone surrogates. It is `[]` when none were dropped. `traceFromBuffer` (failed/cancelled) leaves the field absent.
   - The executor gets tracker and writer through its `options`. Job type: `{ agent, runId, multiRunId: string | null }`.
   - Integration tests in `multi-agent-executor.it.test.ts`:
     - Built with `buildApp` (gated LLM, counting git double) and, where an intent double is needed, a directly constructed `ReviewRunExecutor` over the test DB.
     - AC-05: one diff load per request, the same "Diff ready" line in every run log.
     - AC-06: 8 agents, max in-flight 4, all end.
     - AC-07: one agent's provider throws; the others are `done` with reviews; the failed run has `error` and a `run_traces` row.
     - AC-08: the diff loader throws and no `pr_files` exist; all runs `failed` with the same error, trace rows present.
     - AC-11: `REVIEW_FIXTURE`'s off-diff finding is listed with its reason in `GET /runs/:id/trace`.
     - AC-53: cancel 1 of 3 via `POST /runs/:id/cancel`; the other two end `done`.
     - AC-67: the intent double throws; all runs `done`; each log has "Intent skipped".
     - NFR-01: 3 single-pass agents give exactly 3 provider calls; one agent's prompt is byte-equal to its single-agent prompt on the same PR.
     - NFR-07: log lines carry `multiRunId`.
   covers: AC-05, AC-06, AC-07, AC-08, AC-11, AC-13, AC-53, AC-67, NFR-01, NFR-02, NFR-07
   files: `server/src/modules/reviews/run-executor.ts`, `server/src/modules/reviews/service.ts`, `server/src/modules/reviews/index.ts` (existing), `server/test/multi-agent-executor.it.test.ts` (new)
   skills: onion-architecture
   insights: server/insights.md — "a run is `done` before its trace row is saved"; "cancelling a running review does not stop it"; "model text with NUL or a lone surrogate passes Zod and JSON, then `jsonb` rejects the insert"
   verify: `cd server && DATABASE_URL=postgres://devdigest:devdigest@127.0.0.1:1/devdigest pnpm exec vitest run test/multi-agent-run-pool.test.ts test/reviews-helpers.test.ts && pnpm typecheck` → green
   depends on: 2, 3, 4

6. Add the pure read rules for status, totals, attribution and estimates. Types are domain-own: no `@devdigest/shared`.
   - `domain/multi-agent-status.ts`: `columnStatus(stored, startedAtMs)` gives `queued` when stored `running` and not started; otherwise the stored status (AC-13). `multiRunStatus(statuses[])` gives running / done / partial / failed (AC-13). `liveDurationMs(startedAtMs, nowMs)` (C2). `runTotals(runs, ranAt, finishedAt)` gives wall time = `finished_at − ran_at`, null while any run is running or queued or while `finished_at` is null. It also gives the cost sum of known costs (null when none is known) and the token sums with null as 0 (AC-14).
   - `domain/attribution.ts`: `attributionName(snapshot, currentName)`: snapshot, else the current name, else "Deleted agent" (AC-65). `buildAttribution(run, multiRunId)` (AC-16).
   - `domain/run-estimate.ts`: `estimateFor(runs ≤ 10)` gives the mean duration over all runs and the mean cost over the runs with a known cost, null when none is known (AC-32, AC-64).
   covers: AC-10, AC-13, AC-14, AC-16, AC-24, AC-32, AC-64, AC-65
   files: `server/src/modules/reviews/domain/multi-agent-status.ts`, `server/src/modules/reviews/domain/attribution.ts`, `server/src/modules/reviews/domain/run-estimate.ts` (new), `server/test/multi-agent-status.test.ts`, `server/test/multi-agent-estimate.test.ts` (new)
   skills: onion-architecture
   insights: client/insights.md — "failed runs report 0/0 tokens, not null"
   verify: `cd server && DATABASE_URL=postgres://devdigest:devdigest@127.0.0.1:1/devdigest pnpm exec vitest run test/multi-agent-status.test.ts test/multi-agent-estimate.test.ts` → "AC-13: status for each combination", "AC-14: cost and token sums including null costs", "AC-65: …", "AC-32: …" green
   depends on: none

7. Add the grouping and the location rows (pure, deterministic). Inputs are sorted by `(file, start, end, runOrder, id)` first.
   - **Location clusters** (`finding-grouping.ts`): same file and overlapping inclusive ranges, merged transitively by a sweep plus union-find (AC-17).
   - **Duplicate groups** (`finding-grouping.ts`), built inside each cluster, merged transitively (AC-18). Two findings join when either holds:
     - Jaccard ≥ 0.3 on the title word sets: lowercased, split on `[^\p{L}\p{N}]+`, empty tokens dropped.
     - The same category and the same severity.
   - **Representative:** highest severity, then highest confidence, then earliest run (`runOrder` = `ran_at` order), then lowest finding id (AC-19). The group carries every member's attribution. Group id = `g-<representative id>`.
   - **Location rows** (`location-rows.ts`): one row per cluster, titled by the AC-19 order (AC-21).
     - One take per run, in column order. A flagging run's take is its highest severity. Otherwise the take is `ignored` for done, `failed` or `cancelled` for those end states, and `pending` for running or queued (AC-24).
     - `is_conflict` is computed over done takes only: some flagged and some ignored, or different severities among the flagged (AC-22).
     - With a single run, every row has one take and is never a conflict (C1).
   - Same input in any order gives byte-identical output (AC-20, NFR-04).
   covers: AC-17, AC-18, AC-19, AC-20, AC-21, AC-22, AC-24, AC-50, NFR-04
   files: `server/src/modules/reviews/domain/finding-grouping.ts`, `server/src/modules/reviews/domain/location-rows.ts` (new), `server/test/multi-agent-grouping.test.ts`, `server/test/multi-agent-location-rows.test.ts` (new)
   skills: onion-architecture, typescript-expert
   insights: none
   verify: `cd server && DATABASE_URL=postgres://devdigest:devdigest@127.0.0.1:1/devdigest pnpm exec vitest run test/multi-agent-grouping.test.ts test/multi-agent-location-rows.test.ts` → these cases green:
     - AC-17: 10–12/12–20/19–25 form one cluster; the same lines on another file do not join (EC-8, EC-9).
     - AC-18: Jaccard pairs just above and below 0.3; same category and severity with unrelated titles; different clusters never share a group.
     - AC-19: representative choice and member list.
     - AC-20 / NFR-04: shuffled and repeated input gives a deep-equal result and an equal `JSON.stringify`.
     - AC-21: three agents (one flags, one does not, one failed); a severity and confidence tie is resolved by run order and finding id; EC-7.
     - AC-22: each case, including all flagged with one severity, and flagged plus failed only.
     - AC-24: a running agent gets `pending` and that does not make the row a conflict.
     - C1: a single agent with findings gives rows that are not conflicts.
   depends on: none

8. Add the read ports, readers and use cases:
   - **Ports:** `MultiAgentRunReader` (`get(workspaceId, id)` returns the PR id, number and title, `ran_at`, `finished_at`, and the linked runs in `ran_at, id` order with snapshot plus current agent name, status, error, duration, tokens, cost, provider, model, `source`, verdict/score/summary of its `kind='review'` review, and the findings joined by `reviews.run_id`; `latest(workspaceId)`). `RunEstimateReader` (`lastDoneLocalRuns(workspaceId, 10)`, per workspace agent, joined to `agents`, `source='local'`, `status='done'`, `ROW_NUMBER() OVER (PARTITION BY agent_id ORDER BY ran_at DESC) <= 10`). All take `workspaceId` first.
   - **Use cases:** `GetMultiAgentRun` (uuid check → `NotFoundError`; applies steps 6/7; `queued` from the tracker; C2 live duration from `Clock`; returns a domain view), `GetLatestMultiAgentRun`, `GetRunEstimates` (only agents with ≥ 1 counted run).
   - **Unit tests with in-memory fakes:**
     - AC-12: non-uuid id and unknown id both give `not_found`.
     - AC-13: a run not yet started is `queued` while stored `running`.
     - C2: a started running column has `duration_ms = now − startedAt`; a queued one has null.
     - AC-10: an agent gone gives `agent_id` null and the stored name.
     - AC-65: no snapshot gives the current name or "Deleted agent".
     - AC-69 (server side): no linked runs gives empty columns, rows and groups.
     - EC-20: totals follow the remaining runs.
   covers: AC-10, AC-12, AC-13, AC-14, AC-15, AC-16, AC-24, AC-32, AC-64, AC-65, AC-69
   files: `server/src/modules/reviews/application/ports.ts` (existing), `server/src/modules/reviews/application/get-multi-agent-run.ts`, `server/src/modules/reviews/application/get-latest-multi-agent-run.ts`, `server/src/modules/reviews/application/get-run-estimates.ts` (new), `server/src/modules/reviews/infrastructure/drizzle-multi-agent-run.reader.ts`, `server/src/modules/reviews/infrastructure/drizzle-run-estimate.reader.ts`, `server/src/modules/reviews/infrastructure/multi-agent-run.mapper.ts` (new), `server/test/multi-agent-use-cases.test.ts` (new)
   skills: onion-architecture, drizzle-orm-patterns
   insights: server/insights.md — "a `done` run can have no review (DELETE /reviews/:id)"; "PR-list SCORE and FINDINGS use different bases"; "a review without an agent disappears from per agent aggregates"
   verify: `cd server && DATABASE_URL=postgres://devdigest:devdigest@127.0.0.1:1/devdigest pnpm exec vitest run test/multi-agent-use-cases.test.ts && pnpm typecheck` → green
   depends on: 3, 6, 7

9. Expose the read side:
   - `http/multi-agent.routes.ts`: `GET /multi-agent-runs/latest` (response `MultiAgentRunLatest`), `GET /multi-agent-runs/:id` (params `{ id: z.string() }`, response `MultiAgentRun`), `GET /run-estimates` (response `z.array(AgentRunEstimate)`). Each handler parses input, calls one use case, applies `toDto` and returns.
   - `http/multi-agent.dto.ts`: domain view → contract.
   - Register the routes in `index.ts`, sharing the tracker instance with the executor.
   - Unit test: `toDto` output parses with `MultiAgentRun`, and every finding has all six attribution fields (AC-16).
   - Integration tests in `multi-agent-read.it.test.ts`:
     - AC-12: contract parse, 404 for an unknown id and for another workspace's id.
     - AC-13: 6 agents with the cap reached; 2 columns `queued` while their stored rows are `running`.
     - AC-14: `total_duration_ms = finished_at − ran_at` against the last run end.
     - AC-15: two runs return the newer one; an empty workspace returns null.
     - AC-10: DELETE the agent; the column and findings stay with `agent_id: null`.
     - AC-19: stored findings are identical before and after the read.
     - AC-32/AC-64: seeded 11 done local runs (2 without cost), 1 failed and 3 CI runs; counts 10, cost mean over 8; an agent without runs has no entry.
     - AC-47: accept and dismiss through the existing routes are reflected in `GET /multi-agent-runs/:id`.
     - AC-59: insert running children and boot `buildApp`; children `failed`, status `partial`/`failed`, `finished_at` set (C3).
     - AC-65: a row without a snapshot, with and without its agent.
     - EC-20: delete one child.
     - NFR-03: 8 runs and 400 findings < 500 ms, fastest of 3 attempts.
     - NFR-06: 10 000 runs < 300 ms, fastest of 3 attempts.
   covers: AC-10, AC-12, AC-13, AC-14, AC-15, AC-16, AC-19, AC-32, AC-47, AC-59, AC-64, AC-65, NFR-03, NFR-06
   files: `server/src/modules/reviews/http/multi-agent.routes.ts`, `server/src/modules/reviews/http/multi-agent.dto.ts` (new), `server/src/modules/reviews/index.ts` (existing), `server/test/multi-agent-dto.test.ts`, `server/test/multi-agent-read.it.test.ts` (new)
   skills: onion-architecture, fastify-best-practices, zod
   insights: server/insights.md — "a zod response schema drops unknown fields and 500s on a type mismatch"; "an invalid `:id` answers 422"; "the NFR-03 \"500 documents\" load flake is fixed"
   verify: `cd server && DATABASE_URL=postgres://devdigest:devdigest@127.0.0.1:1/devdigest pnpm exec vitest run test/multi-agent-dto.test.ts && pnpm typecheck` → green
   depends on: 8

10. Make the PR-page run reads attribute like AC-65: in `repository/run.repo.ts`, `listRunsForPull` and
    `activeRunsForPull` select `agent_runs.agent_name` (existing statements) and return `agent_name = agents.name ?? snapshot`.
    `reviewsForPull` stays as is: it already returns every review whatever the source. Integration tests in
    `multi-agent-pr-page.it.test.ts`: AC-71 (a seeded run with `source='ci'`, its review and one finding appear in
    `GET /pulls/:id/reviews` and `GET /pulls/:id/runs`, and accept works on the finding); AC-65 (the run history of a
    deleted agent shows the snapshot name); AC-62.
    covers: AC-62, AC-65, AC-71
    files: `server/src/modules/reviews/repository/run.repo.ts` (existing), `server/test/multi-agent-pr-page.it.test.ts` (new)
    skills: drizzle-orm-patterns, onion-architecture
    insights: server/insights.md — "a review without an agent disappears from per agent aggregates"
    verify: `cd server && DATABASE_URL=postgres://devdigest:devdigest@127.0.0.1:1/devdigest pnpm typecheck && node ../.claude/skills/onion-architecture/scripts/check-layers.mjs` → 0 type errors, no new error-level violations
    depends on: 3

11. Promote the shared client pieces (move with tests, update imports, delete old locations, no re-export shims):
    - PR-route `_components/FindingCard/**` → `client/src/components/finding-card/`. Its prop type becomes a structural `FindingCardFinding` (the fields it reads), so it accepts both `FindingRecord` and `AgentColumnFinding`. It gains an optional `learnAction?: ReactNode` slot placed before `evalAction`.
    - `_components/EvalCaseAction/**` → `client/src/components/eval-case-action/`, with `finding` narrowed to `{ id, accepted_at, dismissed_at }`.
    - `_components/RunTraceDrawer/**` → `client/src/components/run-trace-drawer/`.
    - `run-log.ts` (+ test) → `client/src/components/run-log/` (with `index.ts`).
    - `finding-location.ts` (+ test) → `client/src/lib/finding-location.ts`. Only `FindingCard` and the drawer's `FindingsSection` use it.
    - Update the importers: `DiffTab.tsx`, `FindingsPanel.tsx`, `RunStatus.tsx`, `page.tsx`, the moved tests.
    - Do the moves with Read/Write (or a scratchpad script taking the client root as an argument), never `cd` into `[repoId]`.
    - Add a unit test "AC-71: a CI finding card shows Accept, Dismiss and Turn into eval case".
    covers: AC-46, AC-48, AC-51, AC-71
    files: the paths above (new under `client/src/components/{finding-card,eval-case-action,run-trace-drawer,run-log}/`, `client/src/lib/finding-location.ts` + `.test.ts`; deleted under `client/src/app/repos/[repoId]/pulls/[number]/_components/{FindingCard,EvalCaseAction,RunTraceDrawer}/`, `…/[number]/run-log.ts`, `run-log.test.ts`, `finding-location.ts`, `finding-location.test.ts`); existing `…/_components/DiffTab/DiffTab.tsx`, `…/_components/FindingsPanel/FindingsPanel.tsx`, `…/_components/RunStatus/RunStatus.tsx`, `…/[number]/page.tsx`
    skills: frontend-architecture, react-testing-library, typescript-expert
    insights: client/insights.md — "`architecture.test.ts` also checks test files"; root insights.md — "Claude Code shell check blocks `cd`/`cat` into `[repoId]` route folders"
    verify: `cd client && pnpm exec vitest run src/lib/architecture.test.ts src/components/finding-card src/components/eval-case-action src/components/run-trace-drawer src/components/run-log src/lib/finding-location.test.ts && pnpm typecheck` → green; old paths no longer exist
    depends on: none

12. Make the trace drawer meet AC-51/52/70:
    - `lib/hooks/trace.ts` `useRunTrace` retries a 404 (`ApiError.status === 404`) every 1 s up to 15 times, and keeps loading meanwhile (AC-52).
    - `RunTraceDrawer`:
      - With `running`, it opens on the log tab with the live SSE stream (one stream) and shows a "Stop run" button. The button calls a new `onStop` prop, which sends `POST /runs/:id/cancel` for that run only (AC-53).
      - `TraceBody` adds a "Dropped by grounding" section listing `grounding_dropped` (file:line, title, reason) or "None dropped". When the field is absent (legacy) the section is hidden without error (AC-11).
      - When `config.source === 'ci'` and the prompt sections are empty, it shows "Prompt not recorded for CI runs" in their place (AC-70).
      - All model text is rendered as text or `Markdown` (AC-60).
    - The PR page passes `running={liveRunIds.includes(traceRunId)}` and `onStop`.
    - Strings go in `runs.json`.
    covers: AC-11, AC-51, AC-52, AC-53, AC-60, AC-70
    files: `client/src/lib/hooks/trace.ts`, `client/src/components/run-trace-drawer/RunTraceDrawer.tsx`, `…/run-trace-drawer/_components/TraceBody/TraceBody.tsx`, `…/run-trace-drawer/RunTraceDrawer.test.tsx`, `…/run-trace-drawer/_components/TraceBody/TraceBody.test.tsx`, `client/src/app/repos/[repoId]/pulls/[number]/page.tsx`, `client/messages/en/runs.json` (existing after step 11)
    skills: react-testing-library, react-best-practices, frontend-architecture
    insights: client/insights.md — "`RunTraceDrawer` live-log path is unreachable"; server/insights.md — "a run is `done` before its trace row is saved"
    verify: `cd client && pnpm exec vitest run src/components/run-trace-drawer` → these cases green:
      - AC-52: first trace request 404, second 200; loading, then the trace.
      - AC-51: running opens the log tab; the dropped list is shown.
      - AC-53: Stop sends one cancel for this run.
      - AC-70: CI notice.
      - AC-60: an `<img onerror>` title renders as text.
    depends on: 11

13. Add the client data layer:
    - `client/src/lib/hooks/multi-agent.ts`:
      - A `multiAgentKeys` factory.
      - `useMultiAgentRun(id)`: `refetchInterval` 2000 ms while `status === 'running'`, previous data kept on refetch error (NFR-05, NFR-09, AC-66).
      - `useLatestMultiAgentRun()` and `useRunEstimates()`.
    - `lib/hooks/reviews.ts`:
      - `useRunReview` accepts `agentIds` and returns `multi_run_id`.
      - `useFindingAction` also invalidates `multiAgentKeys.all` (AC-47).
    - `client/src/lib/agent-selection.ts`: pure `MAX_AGENTS_PER_RUN = 8`, `toggleAll`, `isOverLimit`, `selectedInListOrder`.
    - Tests:
      - AC-30: helpers.
      - AC-66: stream breaks, column still turns `done` (mocked GET sequence `running` → `done`).
      - Polling stops once the run is not `running`.
    covers: AC-27, AC-30, AC-34, AC-47, AC-66, NFR-05, NFR-09
    files: `client/src/lib/hooks/multi-agent.ts` (new), `client/src/lib/hooks/multi-agent.test.tsx` (new), `client/src/lib/hooks/reviews.ts` (existing), `client/src/lib/agent-selection.ts`, `client/src/lib/agent-selection.test.ts` (new)
    skills: frontend-architecture, react-testing-library
    insights: client/insights.md — "`mockApi` routes match the URL path only, not the query string"
    verify: `cd client && pnpm exec vitest run src/lib/hooks/multi-agent.test.tsx src/lib/agent-selection.test.ts` → green
    depends on: 11

14. Replace `RunReviewDropdown` with `_components/RunAgentsPicker/`, rendered through `AnchoredPopover`:
    - It lists every agent with a checkbox, the enabled ones preselected, plus "Select all" / "Clear" (AC-25).
    - Button label: "Select agents" (disabled) / "Run <name>" / "Run multi-agent review (N)" (AC-26).
    - More than 8 selected: disabled with "At most 8 agents per run" (AC-30).
    - 2 or more: `{agentIds}`, then `router.push('/multi-agent-review/<multi_run_id>')` (AC-27). Exactly 1: `{agentId}`, stays on the page, calls the existing `onRunStart`/`onRunsStarted` (AC-28).
    - "Configure agents…" goes to `/multi-agent-review/new?pr=<prId>` (AC-29).
    - Zero agents: "No agents yet" with a link to `/agents` (AC-57).
    - The merged/closed warning stays and the run is still allowed (AC-61).
    - Update `PrDetailHeader`; delete `RunReviewDropdown/**`; strings in `prReview.json`. Pure label logic goes in `helpers.ts`.
    covers: AC-25, AC-26, AC-27, AC-28, AC-29, AC-30, AC-57, AC-61
    files: `client/src/app/repos/[repoId]/pulls/[number]/_components/RunAgentsPicker/{RunAgentsPicker.tsx,helpers.ts,helpers.test.ts,RunAgentsPicker.test.tsx,styles.ts,index.ts}` (new), `…/_components/PrDetailHeader/PrDetailHeader.tsx` + `PrDetailHeader.test.tsx` (existing), `…/_components/RunReviewDropdown/**` (deleted), `client/messages/en/prReview.json` (existing)
    skills: frontend-architecture, react-best-practices, react-testing-library
    insights: client/insights.md — "absolute-positioned popovers inside the PR list get clipped"; "no `@testing-library/user-event` in `client/`"
    verify: `cd client && pnpm exec vitest run "src/app/repos/[repoId]/pulls/[number]/_components/RunAgentsPicker" "src/app/repos/[repoId]/pulls/[number]/_components/PrDetailHeader"` → these cases green:
      - AC-26: labels and disabled state for 0, 1 and 3 selected.
      - AC-30: 9 selected.
      - AC-27: request body and push target.
      - AC-28: body `{agentId}`, no navigation.
      - AC-57, AC-61.
    depends on: 13

15. Add the nav entry and the message plumbing:
    - `nav.ts` gets a `{ section: "GLOBAL", items: [{ key: "multi-agent", label: "Multi-Agent Review", icon: "Layers", href: "/multi-agent-review" }] }` group. The key matches `shell.json` `nav.multi-agent` and `activeKeyFor`, so the command palette's `t(nav.<key>)` resolves (AC-39). The sidebar renders the static `label`, which equals that message.
    - New `client/messages/en/multiAgentReview.json` (base keys).
    - `client/src/test/render.tsx` adds the `runs` and `multiAgentReview` namespaces only.
    - Test `client/src/lib/nav-messages.test.ts`: every `NAV` key has a `shell.nav.<key>` message; the GLOBAL group holds `multi-agent`; `activeKeyFor('/multi-agent-review/x') === 'multi-agent'` (AC-39).
    covers: AC-39
    files: `client/src/vendor/ui/nav.ts`, `client/src/test/render.tsx` (existing, shared), `client/messages/en/multiAgentReview.json` (new), `client/src/lib/nav-messages.test.ts` (new)
    skills: frontend-architecture
    insights: client/insights.md — "`src/test/render.tsx` lists message namespaces explicitly"
    verify: `cd client && pnpm exec vitest run src/lib/nav-messages.test.ts src/lib/architecture.test.ts` → green
    depends on: none

16. Build Configure run at `client/src/app/multi-agent-review/new/page.tsx` (thin) with `_components/ConfigureRun/`:
    - **Step 1, PR choice:** the active repository's PRs without `status === 'stale'`. `?pr=<prId>` preselects; a PR that is not in the active repo's list is loaded with `usePullDetail` and shown (AC-29, AC-37). Until a PR is chosen: "Pick a pull request first" (AC-31).
    - **Agent cards:** checkbox, name, description and the caption "≈ Ns · $x", "cost unknown", "no history" or "estimate unavailable" (AC-32, AC-58, AC-64). "Select all" / "Clear all" (AC-68). "No agents yet" (AC-57). More than 8: disabled with the message (AC-30). Merged warning (AC-61).
    - **Total (pure `helpers.ts`):** cap-4 simulation in list order; cost = sum of known costs; "+N without history", "+N cost unknown" (AC-33).
    - **Run button:** "Select agents" / "Run 1 agent" / "Run multi-agent review (N)", disabled with no PR. It always sends `agentIds`, then pushes the results URL (AC-34). On error it shows the message and keeps the selection and the page (AC-35). Strings in `multiAgentReview.json`.
    covers: AC-29, AC-30, AC-31, AC-32, AC-33, AC-34, AC-35, AC-37, AC-57, AC-58, AC-61, AC-64, AC-68
    files: `client/src/app/multi-agent-review/new/page.tsx` (new), `client/src/app/multi-agent-review/_components/ConfigureRun/{ConfigureRun.tsx,helpers.ts,helpers.test.ts,ConfigureRun.test.tsx,styles.ts,index.ts}` (new), `client/messages/en/multiAgentReview.json` (existing after 15)
    skills: frontend-architecture, next-best-practices, react-best-practices, react-testing-library
    insights: client/insights.md — "the active repository silently differs between a `/repos/:id` page and `/agents`"
    verify: `cd client && pnpm exec vitest run src/app/multi-agent-review/_components/ConfigureRun` → these cases green:
      - AC-33: 10/10/10/10/5/5 s give 15 s; a mixed selection.
      - AC-35: mocked 429 and 500.
      - AC-58: estimates 500, button enabled.
      - AC-64: no entry gives "no history".
      - AC-68, AC-57, AC-61, AC-30, AC-34.
    depends on: 13, 15

17. Build the landing page and the results shell:
    - **`multi-agent-review/page.tsx` (AC-36):** `useLatestMultiAgentRun`, then `router.replace` to `/multi-agent-review/<id>` or `/multi-agent-review/new`.
    - **`[multiRunId]/page.tsx`:** renders `_components/ResultsView/`. Its parent state holds mode (Columns first), "Show only conflicts" and the expanded group ids, and survives the mode switch (AC-56).
    - **`ResultsHeader`:** `#<n> <title>`, "<N> agents · parallel fan-out · <s>s · $<cost>", with the elapsed time since `ran_at` while `running`. It has the mode toggle and "Start new review", which goes to `/multi-agent-review/new?pr=<pr_id>` (AC-37, AC-54).
    - **States:**
      - First load: skeleton.
      - Error: ErrorState with Retry.
      - A failed refetch after data was shown: keep the data and show "Could not refresh" (AC-55).
      - 404 or 422: "Multi-agent run not found" with a link to Configure run (AC-38).
      - No columns: "No agent runs left in this review" with "Start new review" (AC-69).
    - **Trace drawer:** `?trace=<runId>` mounts the promoted `RunTraceDrawer`. `running` is true when that column is queued or running, and `onStop` uses `useCancelRun` (AC-51, AC-53). It is the page's only SSE connection (NFR-09).
    covers: AC-36, AC-37, AC-38, AC-51, AC-53, AC-54, AC-55, AC-56, AC-69, NFR-09
    files: `client/src/app/multi-agent-review/page.tsx`, `client/src/app/multi-agent-review/[multiRunId]/page.tsx` (new), `client/src/app/multi-agent-review/_components/ResultsView/{ResultsView.tsx,ResultsView.test.tsx,styles.ts,index.ts}`, `client/src/app/multi-agent-review/_components/ResultsHeader/{ResultsHeader.tsx,ResultsHeader.test.tsx,helpers.ts,helpers.test.ts,index.ts}` (new), `client/messages/en/multiAgentReview.json`
    skills: frontend-architecture, next-best-practices, react-best-practices, react-testing-library
    insights: client/insights.md — "a dialog rendered after an early `return` is lost when a refetch changes that branch"
    verify: `cd client && pnpm exec vitest run src/app/multi-agent-review/_components/ResultsView src/app/multi-agent-review/_components/ResultsHeader` → "AC-55: loading, 500, failed refetch", "AC-56: toggle preserves state", "AC-69: empty run", "AC-38: 404 shows not found", "AC-54: header text" green
    depends on: 12, 13, 15

18. Build the Columns view: `_components/ColumnsView/` with `_components/AgentColumnCard/`.
    - **Layout:** each column has `minWidth: 220`, at most 5 fit in view, and the strip has `overflowX: auto` (AC-40).
    - **Header:** name, status badge, duration, cost, `CircularScore` (≥ 75 green, 50–74 amber, < 50 red, in both modes), findings count, "View trace" (AC-41).
    - **Queued / Running:** shows the elapsed time, ticked every second by a component-local hook. A running column counts from `duration_ms` (C2); a queued column counts from the run's `ran_at` (AC-42).
    - **Failed:** badge, error text truncated, no ring, "View trace" kept. **Cancelled:** badge (AC-43).
    - **Done:** a findings list with severity, title and `file:line`, or "No findings from this agent" (AC-44).
    - All text is rendered as text (AC-60).
    covers: AC-40, AC-41, AC-42, AC-43, AC-44, AC-51, AC-60, AC-66
    files: `client/src/app/multi-agent-review/_components/ColumnsView/{ColumnsView.tsx,ColumnsView.test.tsx,styles.ts,index.ts}`, `…/ColumnsView/_components/AgentColumnCard/{AgentColumnCard.tsx,AgentColumnCard.test.tsx,helpers.ts,helpers.test.ts,hooks/useElapsed.ts,styles.ts,index.ts}` (new)
    skills: frontend-architecture, react-best-practices, react-testing-library
    insights: client/insights.md — "mixing `border` shorthand with `borderColor` in inline styles"
    verify: `cd client && pnpm exec vitest run src/app/multi-agent-review/_components/ColumnsView` → "AC-41: ring colour at 49, 50, 74, 75", "AC-42/C2: running uses duration_ms, queued uses ran_at", "AC-43: failed and cancelled", "AC-44: empty", "AC-60: hostile title as text" green
    depends on: 17

19. Build the Tabs view: `_components/TabsView/`.
    - One tab per agent with name and score. The selected tab shows a summary card: score, verdict sentence, duration, cost, "View trace" (AC-45).
    - Findings use the promoted `FindingCard`: severity, title, category, `file:line`, confidence, rationale, suggested fix (AC-46).
    - Card actions:
      - Accept and Dismiss through `useFindingAction` with the run's `pr_id` (AC-47).
      - `EvalCaseAction` (AC-48).
      - A `learnAction`: a disabled "Learn" button with the tooltip "Memory arrives in a later lesson" that sends no request (AC-49).
      - No "Reply to author".
    - Card lists are keyed by mode and tab.
    covers: AC-45, AC-46, AC-47, AC-48, AC-49, AC-60
    files: `client/src/app/multi-agent-review/_components/TabsView/{TabsView.tsx,TabsView.test.tsx,styles.ts,index.ts}` (new), `client/messages/en/multiAgentReview.json`
    skills: frontend-architecture, react-best-practices, react-testing-library
    insights: client/insights.md — "`FindingCard.defaultExpanded` is read only on mount"
    verify: `cd client && pnpm exec vitest run src/app/multi-agent-review/_components/TabsView` → "AC-49: disabled, tooltip, no request", "AC-46: card content and actions, no Reply to author", "AC-47: accept sends the existing route and invalidates" green
    depends on: 17

20. Build the grouped findings and the disagree block, and mount both in both modes.
    - **`_components/GroupedFindings/`:** groups whose members come from ≥ 2 distinct runs, each showing the representative title, severity, `file:start–end` and agent names. Expanding a group (state in ResultsView) shows every member's original title, rationale, severity and agent (AC-50).
    - **`_components/DisagreeBlock/`:** one row per location with each take rendered ("did not flag" for `ignored`, "Pending" for `pending`, "Failed", "Cancelled", or a severity).
      - The "Show only conflicts" toggle filters to `is_conflict` rows (AC-23).
      - "No conflicts in this run" when the filter leaves none.
      - "No overlapping findings" only when the run has no location rows at all (C1).
      - It updates from the re-read data without a reload (AC-24).
    covers: AC-21, AC-22, AC-23, AC-24, AC-50, AC-56, AC-60
    files: `client/src/app/multi-agent-review/_components/GroupedFindings/{GroupedFindings.tsx,GroupedFindings.test.tsx,helpers.ts,helpers.test.ts,index.ts}`, `client/src/app/multi-agent-review/_components/DisagreeBlock/{DisagreeBlock.tsx,DisagreeBlock.test.tsx,index.ts}` (new), `…/_components/ResultsView/ResultsView.tsx` (existing after 17), `client/messages/en/multiAgentReview.json`
    skills: frontend-architecture, react-best-practices, react-testing-library
    insights: none
    verify: `cd client && pnpm exec vitest run src/app/multi-agent-review/_components/GroupedFindings src/app/multi-agent-review/_components/DisagreeBlock` → these cases green:
      - AC-23: toggle and both empty texts.
      - C1: a single agent with findings shows rows; with no rows, "No overlapping findings".
      - AC-24: pending changes to the final take on a re-render with new data.
      - AC-50: only groups with ≥ 2 agents; expanding shows the originals.
    depends on: 17

### Traceability
| AC-ID | Steps | Test or check |
|---|---|---|
| AC-01 | 3, 4 | `multi-agent-start.it.test.ts` "AC-01: …" |
| AC-02 | 1, 4 | `multi-agent-run-request.test.ts`; `multi-agent-start.it.test.ts` "AC-02: …" (400, rows unchanged) |
| AC-03 | 1, 4 | `multi-agent-start.it.test.ts` "AC-03: …" |
| AC-04 | 4 | `multi-agent-start.it.test.ts` "AC-04: …" |
| AC-05 | 5 | `multi-agent-executor.it.test.ts` "AC-05: …" |
| AC-06 | 2, 5 | `multi-agent-run-pool.test.ts`; `multi-agent-executor.it.test.ts` |
| AC-07 | 2, 5 | `multi-agent-run-pool.test.ts`; `multi-agent-executor.it.test.ts` |
| AC-08 | 5 | `multi-agent-executor.it.test.ts` "AC-08: …" |
| AC-09 | 3, 4 | `multi-agent-start.it.test.ts` "AC-09: rename after the run" |
| AC-10 | 6, 8, 9 | `multi-agent-use-cases.test.ts`; `multi-agent-read.it.test.ts` "AC-10: …" |
| AC-11 | 5, 12 | `multi-agent-executor.it.test.ts`; `TraceBody.test.tsx` (legacy trace) |
| AC-12 | 8, 9 | `multi-agent-use-cases.test.ts`; `multi-agent-read.it.test.ts` |
| AC-13 | 3, 5, 6, 8, 9 | `multi-agent-status.test.ts`; `multi-agent-read.it.test.ts` (2 queued of 6) |
| AC-14 | 6, 8, 9 | `multi-agent-status.test.ts`; `multi-agent-read.it.test.ts` |
| AC-15 | 8, 9 | `multi-agent-read.it.test.ts` "AC-15: …" |
| AC-16 | 6, 8, 9 | `multi-agent-dto.test.ts` |
| AC-17 | 7 | `multi-agent-grouping.test.ts` |
| AC-18 | 7 | `multi-agent-grouping.test.ts` |
| AC-19 | 7, 9 | `multi-agent-grouping.test.ts`; `multi-agent-read.it.test.ts` (stored unchanged) |
| AC-20 | 7 | `multi-agent-grouping.test.ts` (shuffled) |
| AC-21 | 7, 20 | `multi-agent-location-rows.test.ts`; `DisagreeBlock.test.tsx` |
| AC-22 | 7, 20 | `multi-agent-location-rows.test.ts` |
| AC-23 | 20 | `DisagreeBlock.test.tsx` (C1); browser |
| AC-24 | 6, 7, 8, 20 | `multi-agent-location-rows.test.ts`; `DisagreeBlock.test.tsx`; browser |
| AC-25 | 14 | `RunAgentsPicker.test.tsx`; browser |
| AC-26 | 14 | `RunAgentsPicker/helpers.test.ts` |
| AC-27 | 13, 14 | `RunAgentsPicker.test.tsx`; browser |
| AC-28 | 14 | `RunAgentsPicker.test.tsx`; browser |
| AC-29 | 14, 16 | `RunAgentsPicker.test.tsx`; `ConfigureRun.test.tsx`; browser |
| AC-30 | 13, 14, 16 | `agent-selection.test.ts`; `RunAgentsPicker.test.tsx`; `ConfigureRun.test.tsx` |
| AC-31 | 16 | `ConfigureRun.test.tsx`; browser |
| AC-32 | 6, 8, 9, 16 | `multi-agent-estimate.test.ts`; `multi-agent-read.it.test.ts` (seeded runs); `ConfigureRun.test.tsx` |
| AC-33 | 16 | `ConfigureRun/helpers.test.ts` (15 s case) |
| AC-34 | 13, 16 | `ConfigureRun.test.tsx`; browser |
| AC-35 | 16 | `ConfigureRun.test.tsx` (429, 500) |
| AC-36 | 17 | browser (both cases) |
| AC-37 | 16, 17 | `ResultsHeader.test.tsx`; browser |
| AC-38 | 17 | `ResultsView.test.tsx`; browser (reload) |
| AC-39 | 15 | `nav-messages.test.ts`; browser (no MISSING_MESSAGE) |
| AC-40 | 18 | `ColumnsView.test.tsx` (styles); browser 3 and 7 agents |
| AC-41 | 18 | `AgentColumnCard.test.tsx` (49/50/74/75); browser |
| AC-42 | 18 | `AgentColumnCard.test.tsx` (C2); browser (manual, 6 agents) |
| AC-43 | 18 | `AgentColumnCard.test.tsx`; browser |
| AC-44 | 18 | `AgentColumnCard.test.tsx`; browser |
| AC-45 | 19 | `TabsView.test.tsx`; browser |
| AC-46 | 11, 19 | `TabsView.test.tsx`; browser |
| AC-47 | 9, 13, 19 | `multi-agent-read.it.test.ts`; `TabsView.test.tsx`; browser |
| AC-48 | 11, 19 | `TabsView.test.tsx`; browser |
| AC-49 | 19 | `TabsView.test.tsx` |
| AC-50 | 7, 20 | `GroupedFindings.test.tsx`; browser |
| AC-51 | 11, 12, 17, 18 | `RunTraceDrawer.test.tsx`; browser |
| AC-52 | 12 | `RunTraceDrawer.test.tsx` (404 then 200) |
| AC-53 | 5, 12, 17 | `multi-agent-executor.it.test.ts` (cancel 1 of 3); `RunTraceDrawer.test.tsx` |
| AC-54 | 17 | `ResultsHeader.test.tsx`; browser (manual) |
| AC-55 | 17 | `ResultsView.test.tsx` |
| AC-56 | 17, 20 | `ResultsView.test.tsx` |
| AC-57 | 14, 16 | `RunAgentsPicker.test.tsx`; `ConfigureRun.test.tsx` |
| AC-58 | 16 | `ConfigureRun.test.tsx` |
| AC-59 | 3, 4, 9 | `multi-agent-read.it.test.ts` "AC-59: boot reaper" (C3) |
| AC-60 | 12, 18, 19, 20 | `TraceBody.test.tsx`, `AgentColumnCard.test.tsx` (hostile title) |
| AC-61 | 14, 16 | `RunAgentsPicker.test.tsx`; `ConfigureRun.test.tsx` |
| AC-62 | 4, 10 | `multi-agent-start.it.test.ts`; `multi-agent-pr-page.it.test.ts` |
| AC-63 | 4 | `multi-agent-start.it.test.ts` (active runs with cap reached) |
| AC-64 | 6, 8, 9, 16 | `multi-agent-read.it.test.ts`; `ConfigureRun.test.tsx` ("no history") |
| AC-65 | 6, 8, 9, 10 | `multi-agent-use-cases.test.ts`; `multi-agent-read.it.test.ts`; `multi-agent-pr-page.it.test.ts` |
| AC-66 | 13, 18 | `multi-agent.test.tsx` (stream breaks, column done) |
| AC-67 | 5 | `multi-agent-executor.it.test.ts` "AC-67: …" |
| AC-68 | 16 | `ConfigureRun.test.tsx` |
| AC-69 | 8, 17 | `multi-agent-use-cases.test.ts`; `ResultsView.test.tsx` |
| AC-70 | 12 | `TraceBody.test.tsx` |
| AC-71 | 10, 11 | `multi-agent-pr-page.it.test.ts`; `FindingCard.test.tsx` |
| NFR-01 | 5 | `multi-agent-executor.it.test.ts` (N calls, byte-equal prompt) |
| NFR-02 | 1, 2, 5 | `multi-agent-run-pool.test.ts`; `multi-agent-start.it.test.ts` (9 ids → 400) |
| NFR-03 | 9 | `multi-agent-read.it.test.ts` (timed, fastest of 3) |
| NFR-04 | 7 | `multi-agent-grouping.test.ts`, `multi-agent-location-rows.test.ts` |
| NFR-05 | 13 | `multi-agent.test.tsx` (2 s interval); browser |
| NFR-06 | 9 | `multi-agent-read.it.test.ts` (timed, fastest of 3) |
| NFR-07 | 4, 5 | `multi-agent-start.it.test.ts`, `multi-agent-executor.it.test.ts` (captured logs) |
| NFR-08 | 4 | `multi-agent-start.it.test.ts` (11th → 429) |
| NFR-09 | 13, 17 | browser (manual, 8 agents + drawer) |

### Execution mode (ask the user before implementation)
Recommended: multi-agent. The server groups and the client groups are in different packages and share no file. Neither needs the other's result: the contracts already exist in both `vendor/shared` copies, and client tests mock the API. Neither touches `vendor/shared`, the schema or migrations, a `package.json` or lock file, or e2e. There are two real pairs of work.
Parallel groups: G1 ‖ G3, then G2 ‖ G4; G5 runs alone after G2 and G4.

### Commit plan
| group | steps | package | commit message (with AC-IDs) | may run beside |
|---|---|---|---|---|
| G1 | 1, 2, 3, 4, 5 | server | feat(multi-agent): start multi-agent runs with parallel executor and agent snapshot (AC-01–AC-09, AC-11, AC-53, AC-59, AC-62, AC-63, AC-67, NFR-01, NFR-02, NFR-07, NFR-08) | G3 |
| G2 | 6, 7, 8, 9, 10 | server | feat(multi-agent): multi-agent run read model, grouping, disagreements and estimates (AC-10, AC-12–AC-22, AC-24, AC-32, AC-47, AC-59, AC-64, AC-65, AC-71, NFR-03, NFR-04, NFR-06) | G4 |
| G3 | 11, 12 | client | refactor(multi-agent): promote finding card, eval action, run trace drawer; live trace drawer (AC-11, AC-46, AC-48, AC-51, AC-52, AC-53, AC-60, AC-70, AC-71) | G1 |
| G4 | 13, 14, 15, 16 | client | feat(multi-agent): agent picker, Configure run, nav entry (AC-25–AC-35, AC-37, AC-39, AC-47, AC-57, AC-58, AC-61, AC-64, AC-66, AC-68, NFR-05, NFR-09) | G2 |
| G5 | 17, 18, 19, 20 | client | feat(multi-agent): results page with columns, tabs, groups and disagreements (AC-21–AC-24, AC-36–AC-38, AC-40–AC-56, AC-60, AC-69, NFR-09) | none |

Group verification, at the end of each group:
- **G1, G2 (from `server/`):**
  - `DATABASE_URL=postgres://devdigest:devdigest@127.0.0.1:1/devdigest pnpm exec vitest run --exclude '**/*.it.test.ts'`
  - `pnpm typecheck`
  - `pnpm arch:check`
  - `node ../.claude/skills/onion-architecture/scripts/check-layers.mjs --base main` → no new error-level violations
  - G2 also: `DATABASE_URL=postgres://devdigest:devdigest@127.0.0.1:1/devdigest pnpm verify:l06`
- **G3, G4, G5 (from `client/`):** `pnpm typecheck && pnpm test`.

### Test plan
- **Per step:** the targeted files named in each step's `verify` (server unit files, client component folders).
- **Per group:** the whole unit suite, typecheck, `arch:check` and `check-layers` of its package (see Commit plan). G2 also runs `verify:l06` (shared-copy test).
- **End of run, by `/run-plan`:** `cd server && DATABASE_URL=postgres://devdigest:devdigest@127.0.0.1:1/devdigest pnpm exec vitest run .it.test` (Docker, Testcontainers). It runs the new `multi-agent-start`, `multi-agent-executor`, `multi-agent-read` and `multi-agent-pr-page` `.it.test.ts` files plus every existing suite, notably `reviews.it.test.ts` and `intent.it.test.ts` for regressions.
- **Overlap check:** `git -C ../devdigest-review diff --name-only main...` against B's list; only `nav.ts`, `shell.json` and `render.tsx` may overlap.
- **No e2e flows.**
- **Manual browser checks** run in the worktree stack (Postgres `devdigest-review-pg` :5434, API :3201, web :3200; `DATABASE_URL`, `API_PORT`, `WEB_PORT`, `NEXT_PUBLIC_API_BASE` exported; `pnpm db:migrate` and `pnpm db:seed` in `server/`). They cover every `Verify: browser` criterion: AC-23–AC-25, AC-27–AC-29, AC-31, AC-34, AC-36–AC-48, AC-50, AC-51, AC-54 on the demo PR with 3 agents, plus one 8-agent run for NFR-05 and NFR-09 (column updates within 3 s; accept, dismiss and trace load complete while live).
- **"1 agent vs 3 agents" measurement** (tokens, cost, wall time, recorded as measured): real model calls with `deepseek/deepseek-v4-flash` only, total ≤ $2. Configure the agents on that model first. The run stops once the estimated spend reaches $1.50.
- **New tests are named `AC-NN: …`** (or `NFR-NN: …`, `C1/C2/C3: …` for the clarifications). Docker is needed only for `*.it.test.ts`.

### Recommendations
- After merge, record in `server/docs/run-events-and-trace.md`: the derived `queued` state, the `grounding_dropped` field and the 2 s re-read strategy. A later doc-writer task could do it; it is not a step here.
- P-2 (one repo-intel context per request) would cut CPU for 8-agent runs. It is a candidate follow-up.
- A follow-up spec could add a `started_at` to `AgentColumn` in a contracts PR, so C2 no longer overloads `duration_ms`.
- The cancel defect (server insight 2026-11-22) makes "Stop run" weak for multi-agent runs. It is worth its own spec next.

### Risks, assumptions, open questions
- **Queued state is in-process:** `queued` is derived from the in-memory tracker. That relies on the existing assumption of one API instance per DB (`server/CLAUDE.md` Gotchas). After a restart the reaper fails the rows, so no stale "queued" is shown.
- **Run order uses `clock_timestamp()`:** it orders `ran_at` inside the creating transaction. The "earliest run" tie-break (AC-19, AC-21) and column order depend on it.
- **Wall time:** when a child is cancelled and the executor is still finishing it (cancel defect), all stored statuses can be ended while `finished_at` is still null. `total_duration_ms` stays null until the executor settles. AC-14 tolerates this; the user sees it as a short delay.
- **NFR-06 without a new index:** it relies on the existing `agent_runs_workspace_ran_at_idx` and `agent_runs_agent_ran_at_idx`, since no migration is allowed. If 300 ms is missed at 10 000 rows, ask the user before any index work (that would need a coordinated migration 0020 through `main`).
- **NFR-09:** the results page opens no per-column SSE stream; it re-reads every 2 s while running. That is 8 columns × 1 request per 2 s, plus at most 1 drawer stream.
- **AC-39:** the sidebar renders `nav.ts`'s static label (vendor UI has no i18n). The message check covers the command palette, which reads `shell.nav.<key>`.
- **AC-71 depends on B:** CI findings with a deleted agent show Turn into eval case blocked with its existing reason ("no agent"), as for local findings.
- **The PR page still lists child runs one by one (P-1 is out of scope).** With 8 agents the run history gets long.
- **Possible new lessons (for `engineering-insights` later):**
  - `now()` inside one transaction gives equal `ran_at` values.
  - The SSE connection limit (6 per origin) makes per-column streams unusable.
  - `ReviewOutcome.dropped` was never persisted before.

### For reviewers
- **architecture:**
  - New code sits in `reviews/{domain,application,infrastructure,http}`; legacy files gain only one-line calls or fields on existing statements.
  - `domain/` imports neither `@devdigest/shared` nor `zod`.
  - Use cases take named ports, never `Container`.
  - All reader and writer methods take `workspaceId` first.
  - Route handlers call one use case each and declare response schemas.
  - Promoted client components sit in `src/components/` with no route imports; there are no re-export shims; `architecture.test.ts` is green.
  - `git diff --name-only main...` shows no path outside A's owned list and the shared files.
- **security:**
  - Every `agentIds` id is validated (uuid shape plus workspace lookup) before any write; the 10/min rate limit stays.
  - Multi-run reads and estimates are workspace-scoped (other workspace → 404).
  - Model and author text (finding fields, grounding reasons, error texts, agent names) renders as text or `Markdown`, never as HTML.
  - Grounding-dropped strings are cleaned before the `jsonb` insert.
  - The reused `/runs/:id/trace` and `/runs/:id/cancel` stay unscoped, as the spec accepts.
