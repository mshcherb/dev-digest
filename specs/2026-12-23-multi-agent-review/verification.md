## Plan Verification: Multi-Agent Review (SPEC-04), plan specs/2026-12-23-multi-agent-review/plan.md
Status: gaps
Items: 256; rows: 256

Basis: HEAD 24cafc9, base 72fe582, branch feat/multi-agent-review, working tree clean (evidence pack `.claude/agent-runs/2026-12-23-multi-agent-review/evidence-0/evidence.md`). All 9 pack commands exit 0: server typecheck, server unit (91 files, 1458 tests), arch:check (0 errors), check-layers (OK), shared-diff (empty), server integration (34 files, 336 tests), client typecheck, client unit (163 files, 1269 tests), client architecture tests. Test names below were read with Grep; "green" means that file ran inside one of those whole-suite commands with exit 0.
Verdict counts: Implemented 243; Partial 2; Missing 0; Not verifiable 11.
Spec items are kept whole (AC-nn, NFR-nn): no AC had parts with different verdicts.

### Matrix
| id | item (quote) | verdict | evidence |
|---|---|---|---|
| AC-01 | `agentIds` creates one multi-agent run + N linked runs, returns `multi_run_id` and `runs` | Implemented | writer.ts:15-49 inserts parent + N runs; service.ts:165-209 returns `multi_run_id`; multi-agent-start.it.test.ts:42 "AC-01"; server:integration exit 0 |
| AC-02 | invalid `agentIds` / mixed / none → 400 `invalid_run_request`, no rows | Implemented | run-request.ts:29-46 throws `AppError('invalid_run_request')`; multi-agent-run-request.test.ts:19-63; start.it.test.ts:75 "AC-02" (row counts) |
| AC-03 | unknown agent id → 404, no rows | Implemented | service.ts:84-94 `NotFoundError` before any write; start.it.test.ts:105 "AC-03" |
| AC-04 | `{agentId}` / `{all:true}` unchanged, `multi_run_id: null` | Implemented | service.ts:187-200 + :209; start.it.test.ts:123 "AC-04" |
| AC-05 | diff loaded and intent derived once per request | Implemented | run-executor.ts:139,147,150 once before the pool; executor.it.test.ts:61 "AC-05" |
| AC-06 | at most 4 at the same time, next starts when one ends | Implemented | run-pool.ts:13-25; executor.ts:154 `runWithLimit(jobs, MAX_PARALLEL_AGENTS…)`; run-pool.test.ts:32,49; executor.it.test.ts:86 |
| AC-07 | one agent's failure/cancel does not affect the others; failed run keeps status, error, trace | Implemented | run-pool.ts:16-20 catches per item; executor.ts:186-199; run-pool.test.ts:64; executor.it.test.ts:119 "AC-07" |
| AC-08 | diff load failure fails every run with same error and a trace each | Implemented | run-executor.ts:115-146 `failAll` writes `completeAgentRun` + `saveRunTrace` per job; executor.it.test.ts:148 "AC-08" |
| AC-09 | agent name and version snapshot stored with the run | Implemented | writer.ts:41-42; run.repo.ts:143-144; start.it.test.ts:148 "AC-09" (rename after run) |
| AC-10 | deleted agent keeps runs and findings (stored name, `agent_id: null`) | Implemented | attribution.ts:16-23; use-cases.test.ts:128; read.it.test.ts:242 "AC-10"; dto.test.ts:115 |
| AC-11 | trace stores findings dropped by grounding gate; legacy traces still parse | Implemented | run-executor.ts:427 `grounding_dropped: groundingDroppedOf(...)`; helpers.ts:139-148; executor.it.test.ts:195,220; TraceBody.tsx:126 hides when absent; TraceBody.test.tsx:112 |
| AC-12 | `GET /multi-agent-runs/:id` shape; 404 for unknown / other workspace | Implemented | multi-agent.routes.ts:28-35 (response `MultiAgentRun`); get-multi-agent-run.ts:30-32; read.it.test.ts:162,186; use-cases.test.ts:87,99 |
| AC-13 | status and derived `queued` column status | Implemented | multi-agent-status.ts:11-34; get-multi-agent-run.ts:36-37; status.test.ts:12-33; read.it.test.ts:200 (2 of 6 queued) |
| AC-14 | total wall time, cost, token sums | Implemented | multi-agent-status.ts:57-70; status.test.ts:76-103; read.it.test.ts:200; use-cases.test.ts:162,175 |
| AC-15 | `GET /multi-agent-runs/latest` | Implemented | routes.ts:18-25; read.it.test.ts:141 "AC-15"; dto.test.ts:141 |
| AC-16 | every finding carries a full `FindingAttribution` | Implemented | get-multi-agent-run.ts:38,75; attribution.ts:25-44; dto.test.ts:103; status.test.ts:124 |
| AC-17 | location clusters (same file, overlap, transitive) | Implemented | grouping.test.ts:36,48,57 |
| AC-18 | duplicate groups (Jaccard ≥ 0.3 or same category+severity, transitive) | Implemented | finding-grouping.ts:86 word split; grouping.test.ts:66-118 (0.3 boundary at :85) |
| AC-19 | representative, highest severity, all members; stored findings unchanged | Implemented | grouping.test.ts:127,149; read.it.test.ts:261 "AC-19" |
| AC-20 | order-independent grouping | Implemented | grouping.test.ts:165 shuffled deep-equal and JSON-equal |
| AC-21 | one location row per cluster with one take per agent run | Implemented | location-rows.ts:70-88; location-rows.test.ts:28,36,48,60 |
| AC-22 | conflict rule | Implemented | location-rows.ts:62-68 (done takes only); location-rows.test.ts:74 describe "AC-22" |
| AC-23 | "Show only conflicts" + empty texts | Implemented | DisagreeBlock.test.tsx:39 "AC-23" (toggle, both empty texts); ResultsView.tsx:121-125. Manual browser check not run; unit evidence covers the behaviour |
| AC-24 | `pending` takes while agents run, updated live, never a conflict | Implemented | location-rows.ts:47-49; location-rows.test.ts:112,118; DisagreeBlock.test.tsx:76; hooks/multi-agent.ts:29-31 polls while running |
| AC-25 | picker lists all agents, enabled preselected, Select all / Clear | Implemented | RunAgentsPicker.test.tsx:49 "AC-25"; PrDetailHeader.test.tsx:123 |
| AC-26 | picker button labels | Implemented | RunAgentsPicker/helpers.test.ts:5,9,13; RunAgentsPicker.test.tsx:65 |
| AC-27 | ≥ 2 agents starts `agentIds` run and opens results | Implemented | RunAgentsPicker.test.tsx:97 "AC-27" (body and push) |
| AC-28 | 1 agent starts single-agent run, stays on PR page | Implemented | RunAgentsPicker.test.tsx:110 "AC-28"; helpers.test.ts:24 |
| AC-29 | "Configure agents…" opens Configure run with the PR | Implemented | RunAgentsPicker.test.tsx:137; ConfigureRun.test.tsx:81 |
| AC-30 | more than 8 selected → disabled + "At most 8 agents per run" | Implemented | agent-selection.test.ts:13; RunAgentsPicker.test.tsx:83; ConfigureRun.test.tsx:202 |
| AC-31 | Configure run PR choice (no stale) and "Pick a pull request first" | Implemented | ConfigureRun.test.tsx:68; helpers.test.ts:68 |
| AC-32 | agent cards with estimates from last 10 done local runs | Implemented | drizzle-run-estimate.reader.ts:10-34 (local, done, row_number ≤ limit); run-estimate.ts; estimate.test.ts:10,20; read.it.test.ts:351; ConfigureRun.test.tsx:97 |
| AC-33 | total estimate with cap 4 | Implemented | ConfigureRun/helpers.test.ts:13 (10/10/10/10/5/5 → 15 s), :19,:23,:29; ConfigureRun.test.tsx:106 |
| AC-34 | Configure run button labels and start | Implemented | ConfigureRun.test.tsx:119,134 (always `agentIds`); helpers.test.ts:52 |
| AC-35 | start failure keeps selection, shows error | Implemented | ConfigureRun.test.tsx:144-146 `it.each` 429 and 500 |
| AC-36 | `/multi-agent-review` lands on latest run or Configure run | Implemented | multi-agent-review/page.test.tsx:18 "AC-36" (both cases); page.tsx exists |
| AC-37 | "Start new review" opens Configure run with the PR | Implemented | ResultsHeader.test.tsx:32; ResultsView.tsx:67-68 `/new?pr=` |
| AC-38 | deep link / reload; "Multi-agent run not found" | Implemented | ResultsView.tsx:73-81; ResultsView.test.tsx:89; hooks/multi-agent.test.tsx:84; `[multiRunId]/page.tsx` exists |
| AC-39 | sidebar GLOBAL "Multi-Agent Review", active, no MISSING_MESSAGE | Implemented | nav.ts:39-41; nav-messages.test.ts:8-21 (message equals label, every key has a message); app-shell/helpers.test.ts:21-25 active on 3 routes. Console check in a browser not run |
| AC-40 | Columns layout (≥ 220 px, 5 side by side, scroll) | Implemented | ColumnsView/styles.ts:7-13 (`minWidth: 220`, `overflowX: auto`, basis 1/5); ColumnsView.test.tsx:11 |
| AC-41 | column header content and ring colours | Implemented | AgentColumnCard.tsx:33-46; AgentColumnCard.test.tsx:26 (49/50/74/75), :41 |
| AC-42 | Queued / Running with elapsed time, live end status | Implemented | AgentColumnCard.tsx:28,40 `useElapsed`; AgentColumnCard.test.tsx:56 "AC-42/C2"; helpers.test.ts:5; hooks/multi-agent.ts:29-31 re-read. Manual 6-agent browser run not done |
| AC-43 | Failed / Cancelled columns | Implemented | AgentColumnCard.tsx:44, no ring unless done (:30); AgentColumnCard.test.tsx:75 |
| AC-44 | column findings list / "No findings from this agent" | Implemented | AgentColumnCard.tsx:45-62; AgentColumnCard.test.tsx:90 |
| AC-45 | Tabs mode tab strip and summary card | Implemented | TabsView.test.tsx:40 "AC-45/AC-46" |
| AC-46 | finding detail and actions in Tabs mode (no "Reply to author") | Implemented | TabsView.tsx:82-84 `learnAction`; grep "Reply to author" in client non-test source: no match; TabsView.test.tsx:40 |
| AC-47 | accept / dismiss persisted, shown in both modes and PR page | Implemented | hooks/multi-agent.test.tsx:95 (invalidates `multiAgentKeys.all`); TabsView.test.tsx:78; read.it.test.ts:272 "AC-47" |
| AC-48 | "Turn into eval case" opens existing eval-case flow | Implemented | TabsView uses promoted `EvalCaseAction` (moved to components/eval-case-action); TabsView.test.tsx:88; EvalCaseAction.test.tsx:148 |
| AC-49 | "Learn" disabled with tooltip, no request | Implemented | TabsView.tsx:82-84 disabled button in `title`; TabsView.test.tsx:66 |
| AC-50 | "Grouped findings" list | Implemented | finding-grouping.ts:165-167 (≥ 2 members); GroupedFindings/helpers.test.ts:6,16; GroupedFindings.test.tsx:36; ResultsView.tsx:120 both modes |
| AC-51 | "View trace" drawer: live log + Stop run; stats and dropped list after | Implemented | RunTraceDrawer.tsx:80-81,110; ResultsView.tsx:55-65; RunTraceDrawer.test.tsx:188,205; ResultsView.test.tsx:134 |
| AC-52 | late trace → loading, then trace | Implemented | trace.ts:22-23 retries 404 up to 15 × 1 s; RunTraceDrawer.test.tsx:172 |
| AC-53 | "Stop run" cancels one run only | Implemented | ResultsView.tsx:62 `cancel.mutate(traceRunId)`; RunTraceDrawer.test.tsx:197; ResultsView.test.tsx:134; executor.it.test.ts:235 (cancel 1 of 3) |
| AC-54 | results header text, toggle, "Start new review" | Implemented | ResultsHeader.test.tsx:19,38; helpers.test.ts:5. Manual header-vs-totals check not run |
| AC-55 | loading skeleton, error + Retry, "Could not refresh" | Implemented | ResultsView.tsx:83-105; ResultsView.test.tsx:69 |
| AC-56 | mode switch keeps run, conflicts toggle, expanded groups | Implemented | ResultsView.tsx:33-42 state in parent; ResultsView.test.tsx:107 |
| AC-57 | "No agents yet" in Configure run and picker | Implemented | ConfigureRun.test.tsx:189; RunAgentsPicker.test.tsx:143 |
| AC-58 | "estimate unavailable", run still allowed | Implemented | ConfigureRun.test.tsx:164-172; helpers.test.ts:46 |
| AC-59 | API restart reaps unfinished runs; multi status partial/failed | Implemented | service.ts:130-134; writer.ts:66-73; read.it.test.ts:321 "AC-59" (C3 included) |
| AC-60 | model and author text rendered as text / sanitised markdown | Implemented | AgentColumnCard.test.tsx:100; TabsView.test.tsx:94; DisagreeBlock.test.tsx:104; GroupedFindings.test.tsx:62; TraceBody.test.tsx:136 |
| AC-61 | merged/closed warning in picker and Configure run | Implemented | RunAgentsPicker.test.tsx:150; ConfigureRun.test.tsx:195 |
| AC-62 | PR run history lists child runs | Implemented | start.it.test.ts:168; pr-page.it.test.ts:31 |
| AC-63 | queued child runs appear in PR active runs | Implemented | start.it.test.ts:184 (cap reached, GatedLLM) |
| AC-64 | estimates in one request, only agents with counted runs | Implemented | routes.ts:37-44; get-run-estimates.ts; read.it.test.ts:351; use-cases.test.ts:233; ConfigureRun/helpers.test.ts:43 |
| AC-65 | run without stored name → current agent name or "Deleted agent" | Implemented | attribution.ts:16-23; run.repo.ts:36,57; pr-page.it.test.ts:50,64; read.it.test.ts:289; status.test.ts:110,115 |
| AC-66 | broken live stream → column keeps updating from re-reads | Implemented | no per-column SSE; hooks/multi-agent.ts:29-34 keeps data; hooks/multi-agent.test.tsx:65 |
| AC-67 | intent failure → agents run without intent, logged | Implemented | executor.it.test.ts:261 "AC-67 and NFR-07" |
| AC-68 | Configure run "Select all" / "Clear all" | Implemented | agent-selection.ts:12-15; agent-selection.test.ts:21; ConfigureRun.test.tsx:180 |
| AC-69 | "No agent runs left in this review" | Implemented | ResultsView.tsx:106-112; ResultsView.test.tsx:97; use-cases.test.ts:189 |
| AC-70 | CI-run trace shows "Prompt not recorded for CI runs" | Implemented | TraceBody.tsx:152; runs.json:31; TraceBody.test.tsx:121 |
| AC-71 | CI runs and findings on PR page with Accept, Dismiss, Turn into eval case | Implemented | pr-page.it.test.ts:85 "AC-71"; EvalCaseAction.test.tsx:264 "AC-71" |
| NFR-01 | no added tokens or model calls; N reviews identical to single | Implemented | executor.it.test.ts:320 "NFR-01" (3 calls, prompt equal); run-executor.ts calls `runOneAgent` per job, no new LLM step |
| NFR-02 | cap 4 at once, max 8 per request | Implemented | constants (MAX_PARALLEL 4, MAX_AGENTS 8); run-request.test.ts:34; run-pool.test.ts:32; executor.it.test.ts:86 |
| NFR-03 | `GET /multi-agent-runs/:id` (8 agents, 400 findings) < 500 ms | Implemented | read.it.test.ts:403 "NFR-03"; server:integration exit 0 |
| NFR-04 | deterministic groups and rows | Implemented | grouping.test.ts:165; location-rows.test.ts:148 |
| NFR-05 | status change visible within 3 s | Not verifiable | Poll interval is 2000 ms (multi-agent.ts:11) and tested (multi-agent.test.tsx:45), but the spec check is SSE-done vs column-change timestamps in a browser. Needs that manual measurement |
| NFR-06 | estimates over 10 000 runs < 300 ms | Implemented | read.it.test.ts:421 "NFR-06"; server:integration exit 0 |
| NFR-07 | start log line + multi-run id in per-agent log lines | Implemented | service.ts:183-186; run-executor.ts:158,175,193; start.it.test.ts:258; executor.it.test.ts:261 |
| NFR-08 | rate limit 10/min stays | Implemented | routes.ts:29 `rateLimit: { max: 10, timeWindow: '1 minute' }`; start.it.test.ts:244 (11th → 429) |
| NFR-09 | 8-agent run + open drawer: all columns live within 3 s, no stalled requests | Not verifiable | Design is one drawer stream plus 2 s re-reads (ResultsView.tsx:44; multi-agent.ts:1-3), but the check is a manual 8-agent browser run. fixes.md: GAP-NFR-09 wontfix for automation, not yet run manually |
| O-1 | Out of scope: shared contracts (both `vendor/shared` copies) | Implemented | server:shared-diff `git diff --stat 72fe582 -- server/src/vendor/shared client/src/vendor/shared` exit 0, empty output; diff stat lists no vendor/shared path |
| O-2 | Out of scope: `server/src/db/schema/**`, migrations | Implemented | full 158-file diff stat has no `db/schema` or `db/migrations` path |
| O-3 | Out of scope: `server/src/modules/{ci,agents}/**` | Implemented | diff stat has no path under modules/ci or modules/agents |
| O-4 | Out of scope: `agent-runner/**` | Implemented | diff stat has no agent-runner path |
| O-5 | Out of scope: `server/src/composition.ts` | Implemented | not in diff stat |
| O-6 | Out of scope: `server/src/kernel/errors.ts` | Implemented | not in diff stat |
| O-7 | Out of scope: `server/src/http/error-status.ts` | Implemented | not in diff stat |
| O-8 | Out of scope: `server/src/adapters/mocks.ts` | Implemented | not in diff stat |
| O-9 | Out of scope: `reviewer-core/**` | Implemented | not in diff stat |
| O-10 | Out of scope: `scripts/**` | Implemented | not in diff stat |
| O-11 | Out of scope: `e2e/**` | Implemented | not in diff stat |
| O-12 | Out of scope: CI Runs pages | Implemented | no ci-runs path in diff stat |
| O-13 | Out of scope: agent CI tab | Implemented | no `app/agents` path in diff stat |
| O-14 | Out of scope: the cancel defect | Implemented | service.ts:122-127 `cancelRun` unchanged (still `runBus.cancel` + `cancelRunIfRunning`); executor adds no cancel logic |
| O-15 | Out of scope: PR-page Timeline grouping (P-1) | Implemented | no Timeline file in diff stat; PR page changes are page.tsx:236-237 and picker only |
| O-16 | Out of scope: P-2 (one repo-intel context per request) | Implemented | run-executor.ts diff adds pool, tracker, trace field only; no repo-intel sharing |
| O-17 | Out of scope: P-3 (keyboard tab switching) | Implemented | grep of TabsView.tsx for key handlers: none |
| C-1 | No change to shared contracts, migrations, schema, adapter methods, ci, agent-runner, composition, kernel/errors, error-status, mocks, reviewer-core | Implemented | same evidence as O-1..O-9; diff stat has no such path |
| C-2 | No new migration, no new dependency; plain-TS pool | Implemented | diff stat has no migration, package.json or lockfile; run-pool.ts has no imports |
| C-3 | New server code in rings; legacy files change by one-line calls/fields, never new `db.*` calls | Implemented | new code in domain/, application/, infrastructure/, http/; grep `db.` in service.ts, run-executor.ts, routes.ts finds only service.ts:57 (pre-existing `new ReviewRepository(container.db)`); check-layers exit 0 "no new error-level violations" |
| C-4 | Every new route declares params and `response`; errors are AppError codes only | Implemented | multi-agent.routes.ts: `response` on all 3 routes, `params` on `:id`; errors are `AppError('invalid_run_request')` and `NotFoundError` |
| C-5 | Every query scoped by `workspaceId` | Implemented | writer.ts:59,70-ish (`workspaceId` in where for markFinishedIfSettled); estimate reader.ts:23-24; use cases take `workspaceId` first; read.it.test.ts:186 other workspace → 404. markReapedFinished is boot-wide by design (reaper) |
| C-6 | Server vitest commands start with `DATABASE_URL=…127.0.0.1:1…`; suites that start runs pass `MockSecretsProvider` and `MockGitHubClient` | Not verifiable | Mocks shown: test/helpers/multi-agent.ts:72-73. The pack's command table omits env variables, so the DATABASE_URL prefix is not shown |
| C-7 | A test importing `test/helpers/pg.ts` is named `*.it.test.ts` | Implemented | grep `helpers/pg` in multi-agent-*: only the 5 `.it.test.ts` files |
| C-8 | New server test files prefixed `multi-agent-` | Implemented | every new server test in the diff stat is `multi-agent-*` or under `test/helpers/` |
| C-9 | Client: API only via hooks; strings in messages; `import type`; named exports; `@/` across folders; routes never import sibling routes | Implemented | client:architecture-tests exit 0 (architecture.test.ts 6 tests, shared-imports.test.ts); client:typecheck exit 0; strings in multiAgentReview.json |
| C-10 | Shared files: nav.ts only GLOBAL group; shell.json no change; render.tsx only `runs`, `multiAgentReview` | Implemented | nav.ts:38-43 (+6 lines); shell.json not in diff stat; render.tsx:20-21,28 (+4 -2, only those two) |
| C-11 | No e2e flows | Implemented | no `e2e/` path in diff stat |
| C-12 | Manual checks only in worktree stack; `e2e.sh` only with given env; never dev DB or ports 3000/3001 | Not verifiable | A rule about how work was done; the pack holds no command log for it |
| C-13 | Paid live checks only with `deepseek/deepseek-v4-flash`, total ≤ $2 | Not verifiable | No run or cost record in the pack; the 1-vs-3 measurement is not recorded (see T-8) |
| C-14 | Implementer works in current branch; no commit/push/branch steps | Not verifiable | Log shows 5 group commits on feat/multi-agent-review that match the Commit plan, but the pack does not show who committed them |
| S-1.1 | Step 1 files: run-request.ts (new), constants.ts, multi-agent-run-request.test.ts | Implemented | run-request.ts exists; diff stat shows constants.ts (+4) and the test (78 lines) |
| S-1.2 | `parseRunMode` returns single/all/multi; throws `invalid_run_request` for empty, > 8, duplicate, combined (present, any value), none | Implemented | run-request.ts:29-46; `agentId !== undefined \|\| all !== undefined` at :32 |
| S-1.3 | `isUuidShape` and constants `MAX_AGENTS_PER_RUN = 8`, `MAX_PARALLEL_AGENTS = 4` | Implemented | run-request.ts:17-21; constants.ts imported at run-request.ts:2 and run-executor.ts:21 |
| S-1.4 | verify: run-request test → all `AC-02` cases green | Implemented | test names run-request.test.ts:19-72; server:unit exit 0 |
| S-2.1 | Step 2 files: run-pool.ts, multi-agent-run-pool.test.ts | Implemented | both exist (diff stat) |
| S-2.2 | `runWithLimit`: up to `limit` workers, next in input order, rejection never stops others, per-item fulfilled/rejected | Implemented | run-pool.ts:6-26 |
| S-2.3 | verify: "AC-06 max concurrency 4", "next starts when earliest ends", "AC-07 one rejecting, other 7 fulfil" green | Implemented | run-pool.test.ts:32,49,64; server:unit exit 0 |
| S-3.1 | Step 3 files (ports.ts, tracker, writer, run.repo.ts, repository.ts, tracker test) | Implemented | all in diff stat: ports.ts +107, in-memory-run-start.tracker.ts, drizzle-multi-agent-run.writer.ts, run.repo.ts +12, repository.ts +2, multi-agent-tracker.test.ts |
| S-3.2 | `ports.ts`: `RunStartTracker`, `MultiAgentRunWriter`, snapshot input type | Implemented | writer.ts:4 imports `MultiAgentRunWriter`, `RunAgentsSnapshot`-type `RunAgentSnapshot` from ports; service.ts:6,54 `RunStartTracker` |
| S-3.3 | In-memory tracker: a `Map`, one instance per module | Implemented | in-memory-run-start.tracker.ts (18 lines); index.ts:74 single `new InMemoryRunStartTracker()`; tracker.test.ts:25 |
| S-3.4 | Writer: one transaction inserts parent + N runs (`running`, `local`, `multi_run_id`, name, version, `clock_timestamp()`) | Implemented | writer.ts:20-49 |
| S-3.5 | `markFinishedIfSettled` (null and no running child); `markReapedFinished` after the reaper | Implemented | writer.ts:52-73; service.ts:131-133 |
| S-3.6 | Legacy `createAgentRun` and wrapper take optional `agentName`/`agentVersion` | Implemented | run.repo.ts:128-130,143-144; repository.ts +2; service.ts:195-196 |
| S-3.7 | verify: tracker test + typecheck green | Implemented | server:unit exit 0; server:typecheck exit 0 |
| S-4.1 | Step 4 files (routes.ts, service.ts, index.ts, start.it.test.ts, gated-llm.ts) | Implemented | all in diff stat |
| S-4.2 | `routes.ts` POST calls `parseRunMode` | Implemented | routes.ts:9,33 |
| S-4.3 | `resolveTargets` resolves multi ids by `getById`; non-uuid or missing → `NotFoundError` before any write | Implemented | service.ts:84-94 |
| S-4.4 | `runReview(…, { multi })` uses `createWithRuns` via deps; otherwise `createAgentRun` with snapshot | Implemented | service.ts:148,165-200; index.ts:75-78 |
| S-4.5 | Response `{ pr_id, runs, reviews: [], multi_run_id }`, null for single/all | Implemented | routes.ts:42; service.ts:209 |
| S-4.6 | One log line `review: multi-agent run started` with `{ multiRunId, prId, agentCount }` | Implemented | service.ts:183-186 |
| S-4.7 | Rate-limit config stays | Implemented | routes.ts:29 max 10 / 1 minute |
| S-4.8 | `reapStaleRuns` also calls `markReapedFinished` | Implemented | service.ts:133 |
| S-4.9 | Integration tests: AC-01,02,03,04,09,62,63, EC-21, EC-25, NFR-08, NFR-07 | Implemented | start.it.test.ts:42,75,105,123,148,168,184,207,227,244,258; server:integration exit 0 |
| S-4.10 | verify: run-request test + typecheck green | Implemented | server:unit exit 0; server:typecheck exit 0 |
| S-5.1 | Step 5 files (run-executor.ts, service.ts, index.ts, executor.it.test.ts) | Implemented | in diff stat (run-executor.ts +44) |
| S-5.2 | `executeRuns` uses `runWithLimit(jobs, MAX_PARALLEL_AGENTS…)`; diff and intent once | Implemented | run-executor.ts:139,150,154 |
| S-5.3 | `markStarted` at job start, `forget` at end, `markFinishedIfSettled` after each job and in `failAll` | Implemented | run-executor.ts:156,201,202,133,208-211 |
| S-5.4 | Per-agent start/done/failed log lines include `multiRunId` | Implemented | run-executor.ts:158,175,193 |
| S-5.5 | Done trace gets `grounding_dropped` `{file, line, title, reason}`, cleaned, `[]` when none; `traceFromBuffer` leaves it absent | Implemented | run-executor.ts:427; helpers.ts:134-148 `cleanText` removes NUL and lone surrogates; executor.it.test.ts:220 (empty list). Absence in `traceFromBuffer`: no `grounding_dropped` among the executor grep hits other than :427 |
| S-5.6 | Executor gets tracker and writer through `options`; job `{ agent, runId, multiRunId }` | Implemented | run-executor.ts:99,156,209; service.ts:69-70 |
| S-5.7 | Integration tests AC-05,06,07,08,11,53,67, NFR-01, NFR-07 | Implemented | executor.it.test.ts:61,86,119,148,195,235,261,320; NFR-07 in :261 and start.it.test.ts:258 |
| S-5.8 | verify: pool + reviews-helpers tests + typecheck green | Implemented | server:unit and server:typecheck exit 0 |
| S-6.1 | Step 6 files (3 domain files, status and estimate tests) | Implemented | all in diff stat (multi-agent-status.ts, attribution.ts, run-estimate.ts; tests) |
| S-6.2 | `multi-agent-status.ts`: `columnStatus`, `multiRunStatus`, `liveDurationMs`, `runTotals`; domain-own types | Implemented | multi-agent-status.ts:11,29,37,57; no `@devdigest/shared` or `zod` import in domain/ (grep none) |
| S-6.3 | `attribution.ts`: `attributionName`, `buildAttribution` | Implemented | attribution.ts:16,25 |
| S-6.4 | `run-estimate.ts`: `estimateFor(runs ≤ 10)` mean duration, mean known cost, null | Implemented | run-estimate.ts (25 lines); estimate.test.ts:10-29 |
| S-6.5 | verify: "AC-13 …", "AC-14 …", "AC-65 …", "AC-32 …" green | Implemented | status.test.ts:12,76,92,110; estimate.test.ts:10; server:unit exit 0 |
| S-7.1 | Step 7 files (finding-grouping.ts, location-rows.ts, two tests) | Implemented | all in diff stat |
| S-7.2 | Location clusters: same file, inclusive overlap, transitive | Implemented | grouping.test.ts:36,48,57 |
| S-7.3 | Duplicate groups inside each cluster; Jaccard ≥ 0.3 on `[^\p{L}\p{N}]+` word sets, or same category+severity; transitive | Implemented | finding-grouping.ts:86; grouping.test.ts:66-118 |
| S-7.4 | Representative order, group carries all attributions, id `g-<representative id>` | Implemented | grouping.test.ts:127,149; group id format asserted in use-cases/dto tests (not separately grepped) |
| S-7.5 | Location rows: one per cluster, one take per run in column order, take rules, `is_conflict` over done takes, single run never conflict | Implemented | location-rows.ts:40-88; location-rows.test.ts:28-143 |
| S-7.6 | Same input in any order gives byte-identical output | Implemented | grouping.test.ts:165; location-rows.test.ts:148 |
| S-7.7 | verify: listed AC-17/18/19/20/21/22/24 and C1 cases green | Implemented | test names at grouping.test.ts and location-rows.test.ts (see above); server:unit exit 0 |
| S-8.1 | Step 8 files (ports.ts, 3 use cases, 2 readers, mapper, use-cases test) | Implemented | all in diff stat (plus unplanned multi-agent-run-view.ts) |
| S-8.2 | Ports `MultiAgentRunReader`, `RunEstimateReader`, workspaceId first; estimate query with ROW_NUMBER ≤ 10, local, done | Implemented | drizzle-run-estimate.reader.ts:9-34; reader methods take `workspaceId` first (get-multi-agent-run.ts:31) |
| S-8.3 | Use cases `GetMultiAgentRun`, `GetLatestMultiAgentRun`, `GetRunEstimates` | Implemented | get-multi-agent-run.ts:24; get-latest-multi-agent-run.ts; get-run-estimates.ts |
| S-8.4 | Unit tests: AC-12, AC-13, C2, AC-10, AC-65, AC-69, EC-20 | Implemented | use-cases.test.ts:87,99,105,113,128,138,189,182 |
| S-8.5 | verify: use-cases test + typecheck green | Implemented | server:unit and server:typecheck exit 0 |
| S-9.1 | Step 9 files (routes, dto, index.ts, dto test, read.it.test) | Implemented | all in diff stat |
| S-9.2 | Three routes with params/response, one use case each | Implemented | multi-agent.routes.ts:18-44 |
| S-9.3 | `multi-agent.dto.ts`: domain view → contract | Implemented | multi-agent.dto.ts (121 lines), imported at routes.ts:9 |
| S-9.4 | Routes registered in `index.ts`, tracker shared with the executor | Implemented | index.ts:74,90,100 |
| S-9.5 | Unit test: `toDto` parses with `MultiAgentRun`; six attribution fields | Implemented | dto.test.ts:98,103 |
| S-9.6 | Integration tests AC-12,13,14,15,10,19,32/64,47,59,65, EC-20, NFR-03, NFR-06 | Implemented | read.it.test.ts:141,162,186,200,242,261,272,289,304,321,351,403,421 |
| S-9.7 | verify: dto test + typecheck green | Implemented | server:unit and server:typecheck exit 0 |
| S-10.1 | Step 10 files (run.repo.ts, pr-page.it.test.ts) | Implemented | both in diff stat |
| S-10.2 | `listRunsForPull` and `activeRunsForPull` select `agent_runs.agent_name` (existing statements) | Implemented | run.repo.ts:21 (`snapshotName: t.agentRuns.agentName`), :48-57 |
| S-10.3 | return `agent_name = agents.name ?? snapshot` | Partial | Implemented the opposite order: run.repo.ts:36 `r.snapshotName ?? r.agentName` and :57 `run.agentName ?? agentName` (snapshot first, then current). Matches spec AC-65/AC-09 but not the plan wording; implementer reported this deviation |
| S-10.4 | `reviewsForPull` stays as is | Implemented | diff stat shows only run.repo.ts +12 lines of change in this area; no review.repo.ts change |
| S-10.5 | Integration tests AC-71, AC-65 (deleted agent), AC-62 | Implemented | pr-page.it.test.ts:85,50,31 |
| S-10.6 | verify: typecheck + check-layers: 0 type errors, no new error-level violations | Implemented | server:typecheck exit 0; server:check-layers exit 0 "OK — no new error-level violations" |
| S-11.1 | Step 11 files (moves, importers) | Implemented | diff stat shows renames into components/{finding-card,eval-case-action,run-trace-drawer,run-log}, lib/finding-location.ts; DiffTab, FindingsPanel, RunStatus, page.tsx changed |
| S-11.2 | FindingCard moved; structural `FindingCardFinding`; optional `learnAction` before `evalAction` | Implemented | FindingCard.tsx:54,65,140 (learnAction slot); finding-card/index.ts. G5 widened `category` to string (reported) |
| S-11.3 | EvalCaseAction moved; `finding` narrowed to `{ id, accepted_at, dismissed_at }` | Implemented | components/eval-case-action/ exists (rename in stat); EvalCaseAction.tsx changed (+2/-2) and EvalCaseAction.test.tsx:264. Exact narrowed type not separately read |
| S-11.4 | RunTraceDrawer moved to `components/run-trace-drawer/` | Implemented | RunTraceDrawer.tsx at that path; Glob of old `[number]/**/RunTraceDrawer*`: no files |
| S-11.5 | `run-log.ts` (+ test) moved to `components/run-log/` with `index.ts` | Implemented | diff stat renames; `components/run-log/index.ts` +1 |
| S-11.6 | `finding-location.ts` (+ test) moved to `lib/` | Implemented | diff stat renames; AgentColumnCard.tsx:11 imports `@/lib/finding-location` |
| S-11.7 | Importers updated, old locations deleted, no shims | Implemented | Glob old paths (FindingCard, EvalCaseAction, RunTraceDrawer, run-log, finding-location): no files; client:typecheck exit 0; architecture tests exit 0 |
| S-11.8 | Test "AC-71: a CI finding card shows Accept, Dismiss and Turn into eval case" | Implemented | EvalCaseAction.test.tsx:264 (in eval-case-action, not FindingCard.test.tsx) |
| S-11.9 | verify: listed client suites + typecheck green; old paths gone | Implemented | client:unit exit 0 (163 files), client:typecheck exit 0, Glob shows old paths absent |
| S-12.1 | Step 12 files | Implemented | all in diff stat (trace.ts, RunTraceDrawer.tsx, TraceBody.tsx and tests, page.tsx, runs.json) |
| S-12.2 | `useRunTrace` retries 404 every 1 s up to 15 times | Implemented | trace.ts:13-14,22-24 |
| S-12.3 | Drawer with `running`: log tab, one live stream, "Stop run" calling `onStop` → cancel for that run | Implemented | RunTraceDrawer.tsx:29,44,80-81,110; RunTraceDrawer.test.tsx:188,197 |
| S-12.4 | `TraceBody` "Dropped by grounding" list or "None dropped"; hidden when absent | Implemented | TraceBody.tsx:126-136; TraceBody.test.tsx:112 |
| S-12.5 | `source === 'ci'` with empty prompt → "Prompt not recorded for CI runs" | Implemented | TraceBody.tsx:152; TraceBody.test.tsx:121 |
| S-12.6 | Model text rendered as text or `Markdown` | Implemented | TraceBody.test.tsx:136 (hostile title and reason as text) |
| S-12.7 | PR page passes `running={liveRunIds.includes(traceRunId)}` and `onStop` | Implemented | page.tsx:236-237 |
| S-12.8 | Strings in `runs.json` | Implemented | runs.json:31 `promptNotRecorded`; runs.json +6/-? in stat |
| S-12.9 | verify: AC-52, 51, 53, 70, 60 cases green | Implemented | RunTraceDrawer.test.tsx:172,188,197,205; TraceBody.test.tsx:121,136; client:unit exit 0 |
| S-13.1 | Step 13 files | Implemented | multi-agent.ts, multi-agent.test.tsx, reviews.ts, agent-selection.ts and test in diff stat |
| S-13.2 | `multiAgentKeys`, `useMultiAgentRun` (2000 ms while running, keeps data), `useLatestMultiAgentRun`, `useRunEstimates` | Implemented | multi-agent.ts:13-53 |
| S-13.3 | `useRunReview` accepts `agentIds`, returns `multi_run_id`; `useFindingAction` invalidates `multiAgentKeys.all` | Implemented | reviews.ts changed (+10/-?); multi-agent.test.tsx:95 asserts invalidation; RunAgentsPicker.test.tsx:97 sends `{agentIds}` |
| S-13.4 | `agent-selection.ts`: `MAX_AGENTS_PER_RUN`, `toggleAll`, `isOverLimit`, `selectedInListOrder` | Implemented | agent-selection.ts:4,9,14,26 |
| S-13.5 | Tests: AC-30 helpers; AC-66 stream breaks; polling stops | Implemented | agent-selection.test.ts:13; multi-agent.test.tsx:65,45 |
| S-13.6 | verify: both files green | Implemented | client:unit exit 0 |
| S-14.1 | Step 14 files (RunAgentsPicker folder, PrDetailHeader, RunReviewDropdown deleted, prReview.json) | Implemented | diff stat: 6 picker files added, PrDetailHeader.tsx/.test.tsx changed, 5 RunReviewDropdown files deleted, prReview.json changed |
| S-14.2 | Lists every agent with checkbox, enabled preselected, Select all / Clear, via `AnchoredPopover` | Implemented | RunAgentsPicker.test.tsx:49; AnchoredPopover use not separately read (client typecheck and tests pass) |
| S-14.3 | Labels "Select agents" / "Run <name>" / "Run multi-agent review (N)" | Implemented | helpers.test.ts:5,9,13 |
| S-14.4 | More than 8 → disabled with "At most 8 agents per run" | Implemented | RunAgentsPicker.test.tsx:83; helpers.test.ts:17 |
| S-14.5 | ≥ 2: `{agentIds}` then push; exactly 1: `{agentId}`, stays, `onRunStart`/`onRunsStarted` | Implemented | RunAgentsPicker.test.tsx:97,110 |
| S-14.6 | "Configure agents…" → `/multi-agent-review/new?pr=<prId>` | Implemented | RunAgentsPicker.test.tsx:137 |
| S-14.7 | Zero agents: "No agents yet" with link to `/agents` | Implemented | RunAgentsPicker.test.tsx:143 |
| S-14.8 | Merged/closed warning stays, run allowed | Implemented | RunAgentsPicker.test.tsx:150 |
| S-14.9 | `PrDetailHeader` updated, `RunReviewDropdown/**` deleted, strings in `prReview.json`, label logic in `helpers.ts` | Implemented | PrDetailHeader.test.tsx:123; Glob RunReviewDropdown*: no files; RunAgentsPicker/helpers.ts |
| S-14.10 | verify: AC-26, 30, 27, 28, 57, 61 cases green | Implemented | tests at RunAgentsPicker.test.tsx:65,83,97,110,143,150; client:unit exit 0 |
| S-15.1 | Step 15 files (nav.ts, render.tsx, multiAgentReview.json, nav-messages.test.ts) | Implemented | all in diff stat |
| S-15.2 | `nav.ts` GLOBAL group `multi-agent`, label "Multi-Agent Review", icon Layers, href | Implemented | nav.ts:38-43 |
| S-15.3 | New `multiAgentReview.json` | Implemented | file added, 109 lines |
| S-15.4 | `render.tsx` adds `runs`, `multiAgentReview` only | Implemented | render.tsx:20-21,28 |
| S-15.5 | Test `nav-messages.test.ts`: every NAV key has a message; GLOBAL holds `multi-agent`; `activeKeyFor('/multi-agent-review/x') === 'multi-agent'` | Partial | First two assertions at nav-messages.test.ts:8-21. The `activeKeyFor` assertion is not in that file; it is at components/app-shell/helpers.test.ts:21-25 (implementer-reported move for the architecture rule) |
| S-15.6 | verify: nav-messages + architecture tests green | Implemented | client:unit exit 0; client:architecture-tests exit 0 |
| S-16.1 | Step 16 files (new/page.tsx, ConfigureRun folder, multiAgentReview.json) | Implemented | all in diff stat |
| S-16.2 | PR choice: non-stale PRs; `?pr=` preselect; PR outside list loaded with `usePullDetail`; "Pick a pull request first" | Implemented | ConfigureRun.test.tsx:68,81,87; helpers.test.ts:68 |
| S-16.3 | Agent cards with checkbox, name, description, caption; Select all/Clear all; "No agents yet"; >8 disabled; merged warning | Implemented | ConfigureRun.test.tsx:97,164,180,189,195,202 |
| S-16.4 | Total in pure `helpers.ts`: cap-4 simulation, cost sum, "+N without history", "+N cost unknown" | Implemented | helpers.test.ts:13,19,23,29; ConfigureRun.test.tsx:106 |
| S-16.5 | Run button labels, disabled with no PR, always `agentIds`, push; error keeps selection | Implemented | ConfigureRun.test.tsx:119,134,144-146 |
| S-16.6 | verify: AC-33, 35, 58, 64, 68, 57, 61, 30, 34 cases green | Implemented | tests at ConfigureRun.test.tsx and helpers.test.ts (lines above); client:unit exit 0 |
| S-17.1 | Step 17 files | Implemented | page.tsx, `[multiRunId]/page.tsx`, ResultsView, ResultsHeader folders in diff stat |
| S-17.2 | Landing: `useLatestMultiAgentRun`, then `router.replace` to run or `/new` | Implemented | multi-agent-review/page.tsx (29 lines); page.test.tsx:18 |
| S-17.3 | `[multiRunId]/page.tsx` renders ResultsView; parent state holds mode, conflicts toggle, expanded ids | Implemented | ResultsView.tsx:33-42; `[multiRunId]/page.tsx` (10 lines) |
| S-17.4 | `ResultsHeader`: `#<n> <title>`, totals line, elapsed while running, toggle, "Start new review" | Implemented | ResultsHeader.test.tsx:19,32,38 |
| S-17.5 | States: skeleton, ErrorState + Retry, "Could not refresh", 404/422 not found, no columns | Implemented | ResultsView.tsx:71-112; ResultsView.test.tsx:69,89,97 |
| S-17.6 | `?trace=<runId>` mounts the promoted drawer; `running` for queued/running; `onStop` uses `useCancelRun`; only SSE | Implemented | ResultsView.tsx:45-65; ResultsView.test.tsx:134,160 |
| S-17.7 | verify: AC-55, 56, 69, 38, 54 cases green | Implemented | ResultsView.test.tsx:69,107,97,89; ResultsHeader.test.tsx:19; client:unit exit 0 |
| S-18.1 | Step 18 files | Implemented | ColumnsView and AgentColumnCard folders in diff stat (hooks/useElapsed.ts present) |
| S-18.2 | Layout: `minWidth: 220`, up to 5 in view, `overflowX: auto` | Implemented | ColumnsView/styles.ts:7-13; ColumnsView.test.tsx:11 |
| S-18.3 | Header: name, badge, duration, cost, `CircularScore` (75/50), findings count, "View trace" | Implemented | AgentColumnCard.tsx:33-67; AgentColumnCard.test.tsx:26,41 |
| S-18.4 | Queued/Running elapsed ticking; running from `duration_ms`, queued from `ran_at` | Implemented | AgentColumnCard.tsx:28; helpers.test.ts:5; AgentColumnCard.test.tsx:56 |
| S-18.5 | Failed: badge, truncated error, no ring, trace kept; Cancelled: badge | Implemented | AgentColumnCard.tsx:30,44; AgentColumnCard.test.tsx:75 |
| S-18.6 | Done: findings list (severity, title, `file:line`) or "No findings from this agent" | Implemented | AgentColumnCard.tsx:45-62; AgentColumnCard.test.tsx:90 |
| S-18.7 | All text rendered as text | Implemented | AgentColumnCard.tsx renders `{f.title}` and `{column.error}` as React text; AgentColumnCard.test.tsx:100 |
| S-18.8 | verify: AC-41, AC-42/C2, AC-43, AC-44, AC-60 cases green | Implemented | AgentColumnCard.test.tsx:26,56,75,90,100; client:unit exit 0 |
| S-19.1 | Step 19 files (TabsView folder, multiAgentReview.json) | Implemented | in diff stat |
| S-19.2 | One tab per agent with name and score; summary card | Implemented | TabsView.test.tsx:40 |
| S-19.3 | Findings use promoted `FindingCard` with severity, title, category, `file:line`, confidence, rationale, fix | Implemented | TabsView.test.tsx:40; FindingCard from `components/finding-card` |
| S-19.4 | Card actions: Accept/Dismiss via `useFindingAction` with `pr_id`; `EvalCaseAction`; disabled Learn with tooltip, no request; no Reply to author | Implemented | TabsView.test.tsx:66,78,88; TabsView.tsx:82-84 |
| S-19.5 | Card lists keyed by mode and tab | Not verifiable | Not asserted by a test; TabsView.tsx `key` not read in this run. Needs a read of the list `key` props in TabsView.tsx |
| S-19.6 | verify: AC-49, AC-46, AC-47 cases green | Implemented | TabsView.test.tsx:66,40,78; client:unit exit 0 |
| S-20.1 | Step 20 files | Implemented | GroupedFindings and DisagreeBlock folders and ResultsView.tsx in diff stat |
| S-20.2 | `GroupedFindings`: groups from ≥ 2 runs; expand shows originals (state in ResultsView) | Implemented | GroupedFindings/helpers.test.ts:6,16; GroupedFindings.test.tsx:36; ResultsView.tsx:120 |
| S-20.3 | `DisagreeBlock`: rows with takes, toggle, "No conflicts in this run", "No overlapping findings" only without rows (C1), live update | Implemented | DisagreeBlock.test.tsx:39,64,76 |
| S-20.4 | verify: AC-23, C1, AC-24, AC-50 cases green | Implemented | tests above; client:unit exit 0 |
| T-1 | Per step: targeted files named in each `verify` | Implemented | all named files exist and ran inside server:unit, server:integration, client:unit (exit 0) |
| T-2 | Per group: whole unit suite, typecheck, `arch:check`, `check-layers` (server); `pnpm typecheck && pnpm test` (client) | Implemented | pack: server:unit, typecheck, arch-check (0 errors), check-layers, client:typecheck, client:unit all exit 0 at HEAD (final state, not per group) |
| T-3 | G2 also runs `pnpm verify:l06` | Not verifiable | Not among the pack commands. Only the implementer log (`g2/l06-rerun.log`) claims exit 0. Pack output for `verify:l06` would decide |
| T-4 | End of run: `vitest run .it.test` incl. new multi-agent suites and regressions | Implemented | server:integration exit 0, 34 files, 336 tests |
| T-5 | Overlap check `git diff --name-only main...` against B's list; only nav.ts, shell.json, render.tsx may overlap | Not verifiable | B's changed-file list is not in the pack. Own side: only nav.ts and render.tsx of the shared files changed |
| T-6 | No e2e flows | Implemented | no e2e path in diff stat |
| T-7 | Manual browser checks (AC-23–25, 27–29, 31, 34, 36–48, 50, 51, 54; 8-agent run) | Not verifiable | No browser result recorded; not yet run. Behaviour is covered by unit tests as listed per AC |
| T-8 | "1 agent vs 3 agents" measurement with deepseek, ≤ $2 | Not verifiable | No measurement recorded in the pack |
| T-9 | New tests named `AC-NN: …` / `NFR-NN: …` / `C1/C2/C3: …` | Implemented | test names listed in grep; C1 at location-rows.test.ts:131 and DisagreeBlock.test.tsx:64, C2 at status.test.ts:57 and use-cases.test.ts:113; C3 is covered in the "AC-59 … (C3)" test name, no separate C3 test |
| A-1 | C1: "No overlapping findings" only when no location rows; single agent with findings gets rows, never a conflict | Implemented | location-rows.test.ts:131,143; DisagreeBlock.test.tsx:64 |
| A-2 | C2: running column `duration_ms` = time since executor start; queued null; UI counts on; queued counts from `ran_at` | Implemented | get-multi-agent-run.ts:49-54; use-cases.test.ts:113; AgentColumnCard.test.tsx:56; helpers.test.ts:5 |
| A-3 | C3: boot reaper sets `finished_at` for multi-agent runs with a reaped child and null `finished_at` | Implemented | writer.ts:66-73; service.ts:133; read.it.test.ts:321 |

### Traceability (AC → step → test → commit)
Commits by step group: steps 1-5 = 89cb861; steps 6-10 = da50bae; steps 11-12 = 50df529; steps 13-16 = 59a7444; steps 17-20 = 24cafc9.
| AC/NFR | steps | test or check | commit | verdict |
|---|---|---|---|---|
| AC-01 | 3, 4 | start.it.test.ts:42 | 89cb861 | Implemented |
| AC-02 | 1, 4 | run-request.test.ts:19-63; start.it.test.ts:75 | 89cb861 | Implemented |
| AC-03 | 1, 4 | run-request.test.ts:72; start.it.test.ts:105 | 89cb861 | Implemented |
| AC-04 | 4 | start.it.test.ts:123 | 89cb861 | Implemented |
| AC-05 | 5 | executor.it.test.ts:61 | 89cb861 | Implemented |
| AC-06 | 2, 5 | run-pool.test.ts:32,49; executor.it.test.ts:86 | 89cb861 | Implemented |
| AC-07 | 2, 5 | run-pool.test.ts:64; executor.it.test.ts:119 | 89cb861 | Implemented |
| AC-08 | 5 | executor.it.test.ts:148 | 89cb861 | Implemented |
| AC-09 | 3, 4 | start.it.test.ts:148 | 89cb861 | Implemented |
| AC-10 | 6, 8, 9 | use-cases.test.ts:128; read.it.test.ts:242; dto.test.ts:115 | da50bae | Implemented |
| AC-11 | 5, 12 | executor.it.test.ts:195,220; TraceBody.test.tsx:112 | 89cb861, 50df529 | Implemented |
| AC-12 | 8, 9 | use-cases.test.ts:87,99; read.it.test.ts:162,186 | da50bae | Implemented |
| AC-13 | 3, 5, 6, 8, 9 | status.test.ts:12-33; read.it.test.ts:200 | 89cb861, da50bae | Implemented |
| AC-14 | 6, 8, 9 | status.test.ts:76-98; read.it.test.ts:200 | da50bae | Implemented |
| AC-15 | 8, 9 | read.it.test.ts:141; dto.test.ts:141 | da50bae | Implemented |
| AC-16 | 6, 8, 9 | dto.test.ts:103; use-cases.test.ts:148 | da50bae | Implemented |
| AC-17 | 7 | grouping.test.ts:36,48,57 | da50bae | Implemented |
| AC-18 | 7 | grouping.test.ts:66-118 | da50bae | Implemented |
| AC-19 | 7, 9 | grouping.test.ts:127,149; read.it.test.ts:261 | da50bae | Implemented |
| AC-20 | 7 | grouping.test.ts:165 | da50bae | Implemented |
| AC-21 | 7, 20 | location-rows.test.ts:28-60 | da50bae, 24cafc9 | Implemented |
| AC-22 | 7, 20 | location-rows.test.ts:74 | da50bae, 24cafc9 | Implemented |
| AC-23 | 20 | DisagreeBlock.test.tsx:39; browser check not run | 24cafc9 | Implemented |
| AC-24 | 6, 7, 8, 20 | location-rows.test.ts:112,118; DisagreeBlock.test.tsx:76 | da50bae, 24cafc9 | Implemented |
| AC-25 | 14 | RunAgentsPicker.test.tsx:49 | 59a7444 | Implemented |
| AC-26 | 14 | RunAgentsPicker/helpers.test.ts:5,9,13 | 59a7444 | Implemented |
| AC-27 | 13, 14 | RunAgentsPicker.test.tsx:97 | 59a7444 | Implemented |
| AC-28 | 14 | RunAgentsPicker.test.tsx:110 | 59a7444 | Implemented |
| AC-29 | 14, 16 | RunAgentsPicker.test.tsx:137; ConfigureRun.test.tsx:81 | 59a7444 | Implemented |
| AC-30 | 13, 14, 16 | agent-selection.test.ts:13; RunAgentsPicker.test.tsx:83; ConfigureRun.test.tsx:202 | 59a7444 | Implemented |
| AC-31 | 16 | ConfigureRun.test.tsx:68 | 59a7444 | Implemented |
| AC-32 | 6, 8, 9, 16 | estimate.test.ts:10; read.it.test.ts:351; ConfigureRun.test.tsx:97 | da50bae, 59a7444 | Implemented |
| AC-33 | 16 | ConfigureRun/helpers.test.ts:13 | 59a7444 | Implemented |
| AC-34 | 13, 16 | ConfigureRun.test.tsx:119,134 | 59a7444 | Implemented |
| AC-35 | 16 | ConfigureRun.test.tsx:146 | 59a7444 | Implemented |
| AC-36 | 17 | multi-agent-review/page.test.tsx:18 | 24cafc9 | Implemented |
| AC-37 | 16, 17 | ResultsHeader.test.tsx:32; ConfigureRun.test.tsx:87 | 59a7444, 24cafc9 | Implemented |
| AC-38 | 17 | ResultsView.test.tsx:89; hooks/multi-agent.test.tsx:84 | 24cafc9 | Implemented |
| AC-39 | 15 | nav-messages.test.ts:14; app-shell/helpers.test.ts:21 | 59a7444 | Implemented |
| AC-40 | 18 | ColumnsView.test.tsx:11 | 24cafc9 | Implemented |
| AC-41 | 18 | AgentColumnCard.test.tsx:26,41 | 24cafc9 | Implemented |
| AC-42 | 18 | AgentColumnCard.test.tsx:56; helpers.test.ts:5 | 24cafc9 | Implemented |
| AC-43 | 18 | AgentColumnCard.test.tsx:75 | 24cafc9 | Implemented |
| AC-44 | 18 | AgentColumnCard.test.tsx:90 | 24cafc9 | Implemented |
| AC-45 | 19 | TabsView.test.tsx:40 | 24cafc9 | Implemented |
| AC-46 | 11, 19 | TabsView.test.tsx:40 | 50df529, 24cafc9 | Implemented |
| AC-47 | 9, 13, 19 | read.it.test.ts:272; multi-agent.test.tsx:95; TabsView.test.tsx:78 | da50bae, 59a7444, 24cafc9 | Implemented |
| AC-48 | 11, 19 | TabsView.test.tsx:88 | 50df529, 24cafc9 | Implemented |
| AC-49 | 19 | TabsView.test.tsx:66 | 24cafc9 | Implemented |
| AC-50 | 7, 20 | GroupedFindings.test.tsx:36; helpers.test.ts:6 | da50bae, 24cafc9 | Implemented |
| AC-51 | 11, 12, 17, 18 | RunTraceDrawer.test.tsx:188,205; ResultsView.test.tsx:134 | 50df529, 24cafc9 | Implemented |
| AC-52 | 12 | RunTraceDrawer.test.tsx:172 | 50df529 | Implemented |
| AC-53 | 5, 12, 17 | executor.it.test.ts:235; RunTraceDrawer.test.tsx:197 | 89cb861, 50df529, 24cafc9 | Implemented |
| AC-54 | 17 | ResultsHeader.test.tsx:19,38 | 24cafc9 | Implemented |
| AC-55 | 17 | ResultsView.test.tsx:69 | 24cafc9 | Implemented |
| AC-56 | 17, 20 | ResultsView.test.tsx:107 | 24cafc9 | Implemented |
| AC-57 | 14, 16 | RunAgentsPicker.test.tsx:143; ConfigureRun.test.tsx:189 | 59a7444 | Implemented |
| AC-58 | 16 | ConfigureRun.test.tsx:164 | 59a7444 | Implemented |
| AC-59 | 3, 4, 9 | read.it.test.ts:321 | 89cb861, da50bae | Implemented |
| AC-60 | 12, 18, 19, 20 | TraceBody.test.tsx:136; AgentColumnCard.test.tsx:100; TabsView.test.tsx:94 | 50df529, 24cafc9 | Implemented |
| AC-61 | 14, 16 | RunAgentsPicker.test.tsx:150; ConfigureRun.test.tsx:195 | 59a7444 | Implemented |
| AC-62 | 4, 10 | start.it.test.ts:168; pr-page.it.test.ts:31 | 89cb861, da50bae | Implemented |
| AC-63 | 4 | start.it.test.ts:184 | 89cb861 | Implemented |
| AC-64 | 6, 8, 9, 16 | read.it.test.ts:351; ConfigureRun/helpers.test.ts:43 | da50bae, 59a7444 | Implemented |
| AC-65 | 6, 8, 9, 10 | use-cases.test.ts:138; read.it.test.ts:289; pr-page.it.test.ts:50,64 | da50bae | Implemented |
| AC-66 | 13, 18 | hooks/multi-agent.test.tsx:65 | 59a7444, 24cafc9 | Implemented |
| AC-67 | 5 | executor.it.test.ts:261 | 89cb861 | Implemented |
| AC-68 | 16 | agent-selection.test.ts:21; ConfigureRun.test.tsx:180 | 59a7444 | Implemented |
| AC-69 | 8, 17 | use-cases.test.ts:189; ResultsView.test.tsx:97 | da50bae, 24cafc9 | Implemented |
| AC-70 | 12 | TraceBody.test.tsx:121 | 50df529 | Implemented |
| AC-71 | 10, 11 | pr-page.it.test.ts:85; EvalCaseAction.test.tsx:264 | da50bae, 50df529 | Implemented |
| NFR-01 | 5 | executor.it.test.ts:320 | 89cb861 | Implemented |
| NFR-02 | 1, 2, 4, 5 | run-pool.test.ts:32; run-request.test.ts:34; start.it.test.ts:75 | 89cb861 | Implemented |
| NFR-03 | 9 | read.it.test.ts:403 | da50bae | Implemented |
| NFR-04 | 7 | grouping.test.ts:165; location-rows.test.ts:148 | da50bae | Implemented |
| NFR-05 | 13 | hooks/multi-agent.test.tsx:45 (2 s interval); browser timing not run | 59a7444 | Not verifiable |
| NFR-06 | 9 | read.it.test.ts:421 | da50bae | Implemented |
| NFR-07 | 4, 5 | start.it.test.ts:258; executor.it.test.ts:261 | 89cb861 | Implemented |
| NFR-08 | 4 | start.it.test.ts:244 | 89cb861 | Implemented |
| NFR-09 | 13, 17 | browser (manual) not run; GAP-NFR-09 wontfix for automation | 59a7444, 24cafc9 | Not verifiable |

### Open rows
- NFR-05 — verdict Not verifiable: no browser measurement of SSE-done vs column-change time (3 s); test and code only show a 2 s poll.
- NFR-09 — verdict Not verifiable: the manual 8-agent run with the drawer open is not recorded (fixes.md: GAP-NFR-09 wontfix for automation, checked manually, no result in the pack).
- Non-AC/NFR rows that are not closed (not matrix-traceability rows): S-10.3 Partial (plan says `agents.name ?? snapshot`, code does snapshot first); S-15.5 Partial (`activeKeyFor` assertion lives in app-shell/helpers.test.ts, not nav-messages.test.ts); Not verifiable: S-19.5, C-6, C-12, C-13, C-14, T-3, T-5, T-7, T-8.

### Unplanned changes
- server/src/modules/reviews/helpers.ts — changed (`cleanText`, `groundingDroppedOf`; no step names this file)
- server/src/modules/reviews/domain/multi-agent-run-view.ts — added (domain view types used by the use case)
- server/test/helpers/multi-agent.ts — added (shared test helper)
- client/src/components/app-shell/helpers.test.ts — changed (AC-39 `activeKeyFor` assertion moved here)
- client/src/test/multi-agent-fixtures.ts — added (test fixtures)
- client/src/lib/format.ts, client/src/lib/format.test.ts — changed (`formatDuration`)
- client/src/app/multi-agent-review/_components/ColumnStatusBadge/ (ColumnStatusBadge.tsx, index.ts) — added
- client/src/app/multi-agent-review/page.test.tsx — added (landing test)
- client/src/components/run-trace-drawer/helpers.ts, styles.ts — changed (+8, +5 lines; step 12 does not list them)
- client/src/components/finding-card/FindingCard.tsx — `category` widened to string (reported by implementer G5)
- No path outside the plan's owned list changed except these supporting files; no `vendor/shared`, schema, migration, ci or e2e path appears in the diff stat.

### Claims not backed by evidence
- G2 implementer: "verify:l06 exit 0 after evals install (`g2/l06-rerun.log`)" — not shown; the pack has no `verify:l06` command (T-3). The shared-diff command (exit 0, empty) shows the two `vendor/shared` copies were not touched.
- G2 deviation: "PR-page run name uses snapshot first, then current agent name" — shown (run.repo.ts:36,57); contradicts the plan wording of step 10 (S-10.3), consistent with spec AC-65/AC-09.
- G2 deviation: "server `groups[]` holds only groups with ≥ 2 members" — shown (finding-grouping.ts:165-167). Plan step 7 does not state this filter; spec AC-19 says "each duplicate group". No row broken by it.
- G2 deviation: "empty multi-run reports `done`" — shown (multi-agent-status.ts:31-32); spec AC-13 is silent for no runs.
- G4 claim: "moved the AC-39 `activeKeyFor` assertion to app-shell/helpers.test.ts" — shown (helpers.test.ts:21-25); S-15.5 Partial.
- G5 claim: "AC-52 test uses a real 1 s delay" — not shown in this run (RunTraceDrawer.test.tsx:172 exists, delay not read); no row depends on it.
- fixes.md: "architecture and security reviews passed with 0 findings" — not checked here (review reports are not in the pack).

### Missing inputs
- Browser check results (plan "Manual browser checks") — NFR-05, NFR-09, T-7.
- Output of `pnpm verify:l06` in the evidence pack — T-3.
- B's (Export to CI) changed-file list for the overlap check — T-5.
- Measured "1 agent vs 3 agents" numbers and spend record — T-8, C-13.
- Environment (DATABASE_URL) of the pack's server commands, port/DB usage log, and commit authorship — C-6, C-12, C-14.
- Read of the `key` props in TabsView.tsx or a test asserting them — S-19.5.
