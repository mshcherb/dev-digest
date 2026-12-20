# Eval pipeline (product evals)

> **Two different things share the word "evals".** This page is about `server/src/modules/evals/`: the
> **product** evals, where a user freezes cases from reviewed pull requests and measures how an agent
> (model, system prompt, strategy, skills) reviews them. The root `evals/` folder is something else: LLM
> checks of the repository's own skills and agents (the `evals.yml` workflow, `pnpm eval:quality`). It is
> mentioned below only because `pnpm verify:l06` calls its file check. UI side:
> [`../../client/docs/eval-pages.md`](../../client/docs/eval-pages.md).

A case is a frozen copy of one diff plus what the agent should (`must_find`) or should not
(`must_not_flag`) report. A run sends every confirmed case of one agent through the same review engine
as a real review, scores the answers without a model, and stores the result with a full copy of what was
run. Plan and criteria: `specs/2026-12-17-eval-pipeline/` (`spec.md`, `plan.md`).

## Module and tables

`server/src/modules/evals/` has the onion rings `domain/` (pure scoring, versions, rules),
`application/` (use cases, ports), `infrastructure/` (Drizzle, model transport, diff parser) and
`http/` (routes, DTOs). It is built by `server/src/modules/evals/index.ts:50` (`createEvalsModule`) and
wired at `server/src/composition.ts:123`; its routes are added at `server/src/composition.ts:164`. It reads
the reviews facade only (finding, diff of a PR, the review's own task line and skill format:
`server/src/modules/reviews/index.ts:86-101`), so a case sends the text a review would send.

| Table | Holds | Notes | Schema |
|---|---|---|---|
| `eval_cases` | one frozen case of one agent | `agent_id` cascades; `source_finding_id` and `provenance` have no FK, so a case outlives the finding and PR; unique on `source_finding_id` (one case per finding, NULLs stay distinct) | `server/src/db/schema/eval.ts:29` (`evalCases`) |
| `eval_runs` | one run with the configuration it used | no FK on `agent_id` (history outlives the agent); partial unique index allows one `running` run per agent; metrics are columns | `server/src/db/schema/eval.ts:65` (`evalRuns`) |
| `eval_run_results` | one case in one run, with a full copy of the case | `run_id` cascades; no FK on `case_id` (results outlive the case); unique `(run_id, case_id)` | `server/src/db/schema/eval.ts:124` (`evalRunResults`) |

Migrations `0016_drop_eval_placeholders.sql` (drops the two empty placeholder tables) and
`0017_eval_pipeline.sql` (creates the three tables above) are applied together
(`server/src/db/migrations/0016_drop_eval_placeholders.sql:1`,
`server/src/db/migrations/0017_eval_pipeline.sql:1`). The earlier `eval_cases` / `eval_runs` had no readers.

## Routes

All 14 routes are in `server/src/modules/evals/http/routes.ts` (`evalsRoutes`, line 61). Each is scoped by the
workspace of the request.

| Route | Purpose | Line |
|---|---|---|
| `GET /findings/:id/eval-case` | preview of the case a decided finding would become; stores nothing | 66 |
| `POST /findings/:id/eval-case` | save it (body: name and expectations only) | 70 |
| `GET /pulls/:id/eval-cases` | finding id → case id for the cards of one PR | 82 |
| `GET /agents/:id/eval-cases` | cases of an agent with the latest result and "X/Y passing" | 86 |
| `POST /agents/:id/eval-cases` | a case written by hand (Case Editor) | 90 |
| `GET` / `PATCH` / `DELETE /eval-cases/:id` | read, edit, delete one case | 108 / 112 / 129 |
| `POST /eval-cases/:id/confirm` | draft → confirmed | 134 |
| `POST /agents/:id/eval-runs` | start a run (202 `{ run_id }`), optional `{ case_id }` for a single run | 139 |
| `GET /agents/:id/eval-runs` | newest 50 runs, newest 30 usable runs, `newer_full` | 156 |
| `GET /eval-runs/compare?old=&new=` | compare two usable runs of one agent (declared before `:id`) | 161 |
| `GET /eval-runs/:id?view=progress\|full` | one run; `progress` omits diffs, PR text and the snapshot | 165 |
| `GET /eval-dashboard` | every agent's latest usable run and the newest 50 runs | 171 |

Errors use the usual envelope. Codes added for evals and their status
(`server/src/http/error-status.ts:36-46`): 409 `eval_finding_not_decided`, `eval_finding_agent_missing`,
`eval_diff_unavailable`, `eval_finding_not_in_diff`, `eval_case_exists` (carries `case_id`),
`eval_no_confirmed_cases`, `eval_case_not_confirmed`, `eval_run_in_progress` (carries `run_id`),
`eval_run_not_comparable`; 422 `eval_diff_too_large`, `eval_too_many_cases`. A missing provider key is the
existing 500 `config_error` naming the provider
(`server/src/modules/evals/domain/errors.ts:78`, `providerKeyMissing`). Error texts and details hold ids and
limits only, never a diff, prompt, PR or finding text
(`server/src/modules/evals/domain/errors.ts:3-6`).

## Case life cycle

```mermaid
stateDiagram-v2
  [*] --> confirmed: must_find, created
  [*] --> draft: must_not_flag, created
  draft --> confirmed: POST /eval-cases/:id/confirm
  draft --> draft: edit
  confirmed --> confirmed: edit (content hash changes)
  draft --> [*]: delete
  confirmed --> [*]: delete (runs and results stay)
```

State diagram of an eval case.

- **Kind comes from the decision.** Accepted finding → `must_find`, dismissed → `must_not_flag`
  (`server/src/modules/evals/domain/case.ts:39`, `kindOf`). `must_find` is created `confirmed`, `must_not_flag`
  waits as a `draft` for an explicit Confirm (`case.ts:44`, `initialState`). Drafts are never run.
- **From a finding.** The finding must be accepted or dismissed, its agent must still exist, and a diff must
  be available. The diff is the **exact-path section** of the PR diff (not `sliceDiff`, which matches paths as
  substrings), at most 100 000 characters. The proposed expectation keeps the finding's lines when they meet a
  hunk; a finding whose lines left the diff is refused, except the full-file kinds `secret_leak`,
  `lethal_trifecta`, `phantom`, `hook`, which become a whole-file expectation.
  Warnings `stored_patches` (diff from stored patches, not the clone) and `head_changed` (PR head differs from
  the last reviewed commit) are shown in the preview:
  `server/src/modules/evals/application/prepare-from-finding.ts:38` (`prepareFromFinding`),
  `server/src/modules/evals/domain/proposal.ts:39` (`proposeExpectation`).
  Save derives kind, state, diff and provenance from the database again; the client sends only name and
  expectations: `server/src/modules/evals/application/case-from-finding.ts:68` (`CreateCaseFromFinding.execute`).
- **By hand.** A pasted diff is normalised (LF, and a `diff --git` line added when the paste has none),
  must have 1 to 5 files with a hunk and at most 100 000 characters. A manual case has no PR number or
  author, no provenance, and the PR title is empty unless given:
  A hunk header that announces more than one new-side line but has none, or starts beyond line 1 000 000 000
  (`@@ -1 +9007199254740992,5 @@`), makes the paste unreadable: the same `no_readable_file` answer, so a forged
  header cannot make the line index endless or huge; reviewer-core caps the same fallback at 10 000 lines.
  `server/src/modules/evals/application/manual-case.ts:17` (`readPastedDiff`), `:67` (`CreateManualCase.execute`),
  `server/src/modules/evals/infrastructure/parsed-diff.inspector.ts:48` (`normalizePastedDiff`), `:29` (`forgedHunk`).
- **Expectations.** 1 to 10 per case. Each names a file of the frozen diff; lines are both set or both null
  (whole file), integers, at least 1, start not after end, and touch a hunk line; no duplicates. The first bad
  one is named by index and reason, never by text:
  `server/src/modules/evals/domain/expectations.ts:35` (`validateExpectations`),
  `server/src/modules/evals/application/case-from-finding.ts:49` (`assertExpectationCount`).
- **Edit.** Kind and state stay. New expectations are checked against the frozen diff; a new diff replaces it
  and then **all** expectations are checked against it. The change is worked out from the case as the
  repository holds it under a row lock (`edit`), so two overlapping edits both land (AC-18):
  `server/src/modules/evals/application/manage-cases.ts:55` (`UpdateCase.execute`, `:62` `plan`),
  `drizzle-eval-case.repository.ts:42` (`edit`).
- **Delete** removes the case only; past runs and results stay
  (`server/src/modules/evals/application/manage-cases.ts:112`, `DeleteCase`).

## Versions

Three hashes (SHA-256 of a JSON text, each with a tag as first item, so no value can shift a field boundary):

| Hash | Covers | Does not cover | Code |
|---|---|---|---|
| case content hash | kind, diff, PR number, title, author, body, expectation file and normalised lines (sorted) | name, note, expectation title / severity / category | `server/src/modules/evals/domain/versions.ts:46` (`caseContentHash`) |
| dataset version | ids and content hashes of the confirmed cases | drafts, names | `versions.ts:54` (`datasetVersion`) |
| configuration fingerprint | provider, model, system prompt, strategy, rendered text of each enabled linked skill in prompt order | the agent's name and version number | `versions.ts:75` (`configurationFingerprint`) |

The content hash drives "edited since the last result" on a case row. The dataset version decides whether two
runs are comparable as a whole. The fingerprint tells whether two runs used the same configuration. The
agent's own `version` column is stored on the run but is not an identity of what reached the model.

## Scoring and its limits

Scoring is pure code, no model: `server/src/modules/evals/domain/scoring.ts:9` (`scoreCase`). Only **kept**
findings (those that survived the grounding gate) are scored; **dropped** ones count only in the grounding rate.

- **Overlap.** Same normalised file (trimmed, `\` → `/`, leading `./` and `/` removed, case-sensitive) and the
  inclusive line ranges meet; a whole-file side meets every line of that file
  (`server/src/modules/evals/domain/overlap.ts:30`, `overlaps`).
- **`must_find`.** One-to-one maximum matching of expectations to findings; among maximum matchings the first in
  stored order wins (`server/src/modules/evals/domain/matching.ts:28`, `maximumMatching`). A kept finding that
  overlaps an expectation but has no pair of its own is a `duplicate`; a finding that overlaps nothing is
  `unlabelled`. The case passes when every expectation is matched.
- **`must_not_flag`.** An expectation is `violated` by any overlapping kept finding; the case passes with no
  violation.
- **Run metrics** are micro-aggregated over **scored** cases only; errored and pending cases enter no metric
  (`server/src/modules/evals/domain/metrics.ts:43`, `aggregate`):
  recall = matched / `must_find` expectations; precision = matched / (matched + violated expectations);
  grounding pass rate = kept / (kept + dropped). A zero denominator gives `null`, shown as n/a, never 0.

Limits of what the numbers mean:

- **Precision is not "share of correct findings".** It uses only violations of `must_not_flag` expectations.
  `unlabelled` and `duplicate` findings are counted and shown but are in no ratio. A dataset with no
  `must_not_flag` case gives precision 1 when anything matched, n/a when nothing did.
- **One trial per case.** The chart tooltip says so (trials 1). Temperature is 0 where the request sets one
  (OpenAI reasoning models take none, see below), which lowers but does not remove variance between runs.
- **Only the frozen diff and PR text reach the model.** No intent step, project documents, repo map or callers:
  `server/src/modules/evals/infrastructure/reviewer-core-case.engine.ts:47` (`ReviewerCoreCaseEngine`). An eval
  is therefore not a copy of a live review.
- **Cost can be unknown.** A request that got no readable answer may still have been billed. The case cost is
  then `null`, and the run shows a lower bound ("≥ $x"): `costComplete` is false
  (`server/src/modules/evals/domain/metrics.ts:104-105`).
- **A failed run has no ratios.** Status `failed` stores null metrics but real counts of scored and errored cases
  (`server/src/modules/evals/domain/run-status.ts:21`, `nullMetrics`).

A run is **usable** when its scope is `full` and it ended `completed` or `completed_with_errors`
(`run-status.ts:41`, `isUsable`). Tiles, dashboard, deltas, trend and comparison read usable runs only. A
run's final status: all cases scored → `completed`; some errored → `completed_with_errors`; none scored →
`failed` with `no_case_scored` (`run-status.ts:13`, `finalStatus`).

## Run execution

```mermaid
flowchart TD
  POST["POST /agents/:id/eval-runs"] --> CHK["StartEvalRun: checks, key, snapshot"]
  CHK --> STORE[("insert run + pending results, one transaction")]
  STORE --> ACK["202 run_id"]
  STORE -.-> RUN["EvalRunner: 3 workers"]
  RUN --> CASE["engine.review: one case, 180 s deadline"]
  CASE --> SCORE["scoreCase"]
  SCORE --> SAVE["saveResult"]
  SAVE --> DONE["finish: metrics, status"]
  POLL["client polls ?view=progress"] -.-> STORE
```

Legend: solid arrows are the call order; dotted arrows are not awaited or are another reader.

1. **Start** (`server/src/modules/evals/application/start-eval-run.ts:33`, `StartEvalRun`). Checks in this
   order, answering the first failure: agent or named case missing (404); a named case that is a draft
   (`eval_case_not_confirmed`), or no confirmed case (`eval_no_confirmed_cases`), or more than 50
   (`eval_too_many_cases`); no API key for the agent's provider (`config_error`); a running run of the
   agent (`eval_run_in_progress`). The agent, its enabled skills and its cases are read in one
   `repeatable read`, read-only transaction
   (`server/src/modules/evals/infrastructure/drizzle-run-snapshot.reader.ts:84`). The run row and one
   `pending` result per case (a full copy of the case) are inserted in one transaction, and the runner gets
   an in-memory snapshot. The runner is not awaited.
2. **Run** (`server/src/modules/evals/application/eval-runner.ts:50`, `EvalRunner`). Three workers take cases in
   order and never read case data from the database again, so editing or deleting a case during a run changes
   nothing in it. Each result is stored as soon as its case ends. A store failure or an unexpected error stops
   the run: no new case starts, cases in flight are aborted, status `failed` with `store_failed` or `internal`
   (`eval-runner.ts:116`, `:107`).
3. **One case** (`reviewer-core-case.engine.ts:47`). Runs `reviewPullRequest` of reviewer-core with the frozen
   diff and the PR body (when present), the agent's prompt, strategy and skill texts, and the review's own
   task line. A case that ends in an error keeps its tokens and cost; its reason is `provider_error`,
   `timeout`, `invalid_answer`, `input_too_large`, `interrupted` or `internal`.
4. **Finish.** The run's metrics, status and totals are written in one transaction that locks the run row. If
   the run was closed meanwhile (the recovery) the runner writes nothing more
   (`server/src/modules/evals/infrastructure/drizzle-eval-run.repository.ts:138`, `finish`).

### Limits

All in `server/src/modules/evals/domain/constants.ts:2-18`.

| Limit | Value |
|---|---|
| confirmed cases in a full run | 50 |
| cases in flight | 3 |
| one case, all requests, retries and waits | 180 s |
| HTTP requests per model answer (first ask, re-asks, retries) | 5 |
| re-asks after an invalid answer | 2 |
| pauses before request 2 to 5 | 0.5, 1.5, 3, 5 s |
| diff of a case | 100 000 characters |
| files with a hunk in a hand-written diff | 5 |
| estimated input of a first request (characters / 4) | 60 000 tokens |
| output tokens per request | 16 000 (Anthropic: 4 096) |
| expectations per case | 1 to 10 |
| client poll interval | 2 s |
| starts of a run | 10 requests per minute (429) |

Values are proposals of the spec, not figures from the assignment
(`constants.ts:1`). The start limit is route config, `START_RATE_LIMIT`
(`server/src/modules/evals/http/routes.ts:59`, applied at `:143`);
the rate-limit plugin is off under `NODE_ENV=test` (`server/src/app.ts:132`). Starting a run costs real model
calls, and beyond this limit only "one running run per agent", 50 cases and 5 requests per answer bound the spend.

### The model transport (a third one)

Evals does not use `container.llm(id)`. Like the brief
([llm-providers-and-cost.md](llm-providers-and-cost.md#the-eval-call)), it needs a count of HTTP requests and
a hard deadline, which the shared adapters cannot give. `SdkEvalProvider` is built per case
(`server/src/modules/evals/infrastructure/sdk-eval.provider.ts:97`), with a fresh SDK client per answer,
`maxRetries: 0` and a counting `fetch`. The ceiling of 5 requests counts every request of one answer, first ask,
re-asks and transport retries together; an invalid answer that is the 5th request is not re-asked and ends as
`invalid_answer` (`sdk-eval.provider.ts:169`). Model text that is stored (title, rationale, suggestion, file, the
dropped reason) loses NUL and lone surrogates first, so scoring and storage read the same text
(`reviewer-core-case.engine.ts`, `clean`). Details and the cost rules are on the provider page.

## One instance per database, and recovery

Each server start closes every `running` eval run that started before this process was built as `failed` with
`fail_reason = interrupted`: its unfinished results become `error` / `interrupted`, finished results are kept,
the cost of an unfinished case is unknown. It runs in Fastify's `onListen` hook, so only after the port is
taken: a second start that dies on `EADDRINUSE` never recovers anything, and a run started right after listen
is not touched (its `started_at` is later than the build time). It is not awaited by `listen`, has its own
`try` and never stops the start (`server/src/app.ts:103`, `bootedAt` at `:46`;
`server/src/modules/evals/application/recover-interrupted-runs.ts:14`, `RecoverInterruptedRuns`;
`drizzle-eval-run.repository.ts:154`, `closeInterrupted`). Tests that need the recovery call
`app.listen({ port: 0 })` and wait for its effect (`buildEvalsApp().listen()`).

Consequences:

- **One API instance per database.** A second server that gets to listen on the same database closes the first
  one's live run. The first runner then stops spending (its next write finds the run closed), but that run is
  lost. (A second server that cannot bind the port closes nothing.)
- **Any process that listens counts.** `pnpm dev` restarts on a file change under `server/`, and a test that
  calls `listen` on an app pointed at this database does the same (`buildApp` and `inject` alone do not). Run server tests with an unreachable `DATABASE_URL`
  (`postgres://devdigest:devdigest@127.0.0.1:1/devdigest`) while a paid run is going.
- A failing recovery logs `eval run recovery failed` without detail and the run stays `running` until the next
  start (`recover-interrupted-runs.ts:25`, `:31`).

## Log line

One line per finished run, at `info`, with no content (no diff, prompt, PR or finding text), written from
`finally` of the runner (`eval-runner.ts:82-98`) and, for a run closed by the recovery, by the recovery
(`recover-interrupted-runs.ts:37-54`). Message `eval run finished`; fields:
`run_id`, `agent_id`, `scope`, `status`, `fail_reason`, `cases_total`, `cases_scored`, `cases_error`,
`duration_ms`, `tokens_in`, `tokens_out`, `cost_usd`, `cost_complete`.

## Comparison and Promote

- `GET /eval-runs/compare` accepts the two ids in either order; the earlier start is `old`
  (`server/src/modules/evals/domain/comparison.ts:52`, `orderByStart`). Both runs must be usable and belong to
  one agent, and not be the same run, else 409 `eval_run_not_comparable`
  (`server/src/modules/evals/application/compare-runs.ts:25`).
- **Shared cases** are those with the same case id and content hash, `scored` in both. Deltas (new − old) are
  computed over them only; a null or unknown side gives a null delta with a reason (`metric_null`,
  `cost_unknown`, `no_shared_cases`). Warnings: `dataset_differs`, `old_has_errors`, `new_has_errors`,
  `no_shared_cases` (`comparison.ts:62`, `compareRuns`).
- **Promote** is a client action that saves a run's provider, model, strategy and system prompt as the agent's
  next version. The server only says whether it is possible: `promote` per run in the comparison, unavailable
  with `already_current` or `agent_deleted`, and the names of the skills that differ from the agent now
  (`server/src/modules/evals/domain/promote.ts:20`, `promoteState`). Skills are **not** restored. The save is the
  ordinary `PUT /agents/:id` (see the client page).
  Each `promote` object carries `agent_version`, the agent's version when the comparison was read (null when it
  was deleted). The client sends the version the user saw as `expected_version` in the PUT body: an optional
  positive integer, a precondition that is never stored and never versioned. The agents repository `update`
  runs in one transaction that locks the agent row, checks the version, updates and writes the
  `agent_versions` snapshot (`server/src/modules/agents/repository.ts`, `update`). With `expected_version` and
  another version now the answer is 409 `agent_version_conflict` (details `current_version`) and nothing is
  written. Without it a concurrent update waits for the other one and then goes second, so version numbers stay
  consecutive and no `agent_versions` row is lost. Linking skills does not raise the version, so the client
  still re-checks the skills list on confirm.

## What `pnpm verify:l06` proves

`cd server && pnpm verify:l06` (script in `server/package.json:17`) is one command with three parts, in this
order. The vitest part runs first, so its result shows whatever the extra script does later.

1. **Mandatory offline part**: `evals-scoring` (scoring rules, AC-35 – AC-43), `evals-run-snapshot` (snapshot
   immutability, AC-27), `evals-run-failures` and `evals-model-transport` (error handling, AC-46 – AC-48),
   `shared-evals-copies` (the two contract copies are byte-identical, AC-76) and `evals-verify-l06` (the guard).
   None of them imports the app, the composition root, the database client or the Postgres helper, directly or
   through a helper; the guard test checks this. It needs no Docker, database, network or key and writes nothing
   to the development database (AC-77).
2. **Two integration files**: `evals-migration.it.test.ts` (the eval migration applies, AC-78 / AC-89) and
   `evals-routes.it.test.ts` (the routes answer). They skip themselves without Docker, so the command still
   exits 0 there; with Docker they run.
3. **The extra script** `server/scripts/verify-l06-extra.mjs` (AC-95), one `ok` or `FAIL` line per check, the
   first failure ends with exit 1: `pnpm typecheck` of `server/`; the spec file
   `specs/2026-12-17-eval-pipeline/spec.md` exists (`SPEC_PATH` replaces the path); `pnpm eval:quality` in the
   root `evals/` folder, file checks of the skills, no model (`EVALS_DIR` replaces the folder). A missing
   `evals/node_modules` is a **failure** with the hint `run pnpm install in evals/`, never a silent skip, so exit 0
   means every check ran (`server/scripts/verify-l06-extra.mjs:42-58`).

What it does **not** prove: that the product works against a real model, that cases made from real findings
are good, or that a prompt change moves a metric. The other integration suites
(`evals-store`, `evals-runs`, `evals-read-model`, `evals-promote`, ...) are mandatory in CI but outside this
command. Run them with `cd server && DATABASE_URL=postgres://devdigest:devdigest@127.0.0.1:1/devdigest pnpm exec vitest run .it.test`.
The test names and the stand-in `pnpm` used by the extra-script tests are in
`server/test/evals-verify-l06.test.ts`.

## Dataset and sensitivity checklist (AC-79, AC-80)

**Status: done on 2026-12-19**, results in [Sensitivity check (A → B)](#sensitivity-check-a--b) below. The two
criteria are manual and need paid model runs. This is the procedure from the plan
(`specs/2026-12-17-eval-pipeline/plan.md`, "Preparation for AC-79 and AC-80").

Starting point recorded in the plan on 2026-12-17 (not re-checked here): 0 accepted and 7 dismissed findings,
all from General Reviewer, 42 findings in 12 PRs. Conversion alone would therefore give `must_not_flag` cases
only.

Before the runs:

1. Pick one agent (the plan uses General Reviewer). Judge its findings and accept at least 3 that are right.
2. Open each PR page first so `pr_files` is filled, then convert the findings. Read each draft, then Confirm.
3. Aim for 4 `must_find` and 4 `must_not_flag` (the criterion is at least 8 confirmed cases, at least 3 of each
   kind). Fill the gap with the Case Editor. Write down why each case is in the set.
4. Freeze the dataset: note the dataset version. Write the expected direction of the changed prompt, and note
   the baseline prompt text.
5. One API server on this database, no restart, no edit under `server/`, no server tests without the
   unreachable `DATABASE_URL` above (see recovery).

Runs, on the same dataset version, touching no case between them: **baseline**, **changed** prompt, **bad**
prompt. Candidate bad prompts and the reaction to expect: "report nothing" (recall falls towards 0, precision
n/a, `must_not_flag` cases pass); "flag every line" (precision falls, unlabelled count rises); "cite lines
outside the diff" (grounding falls, recall falls).

Evidence to keep: all three runs stay in the history; compare the bad run with the baseline and list the
expectations whose outcome changed (at least 2, in the predicted direction) and a metric that moved by at least
20 percentage points or to n/a. If the baseline recall is 0 or null the set cannot show a fall: fix the dataset
first. Restore the baseline prompt afterwards (Promote of the baseline run does this for provider, model,
strategy and prompt, not for skills).

## Sensitivity check (A → B)

Run by hand on 2026-12-19 (AC-79, AC-80). Agent General Reviewer, model `deepseek/deepseek-v4-flash`, dataset
version `76a6abed…`: 10 confirmed cases (5 `must_find`, 5 `must_not_flag`) made from findings on hono PRs. No case
was touched between the runs. Model cost of all runs below together ≈ $0.04.

| Run | Eval run | Agent version · prompt | Recall | Precision | Status |
|---|---|---|---|---|---|
| baseline (A) | `2dec7297` | v3 · original prompt | 0.2 | 0.2 | completed |
| changed | `8922fc86` | v4 · original + "runtime correctness bugs only" scope | 0.25 | 0.5 | completed_with_errors (1 timeout) |
| bad, override appended | `b81691b4` | v5 · original + "Override: report nothing" block | 0.5 | 0.4 | completed_with_errors (1 timeout) |
| bad v2 (B) | `bd448e0a` | v6 · prompt replaced by a 4-line "never report anything" | 0 | n/a | completed |

What it shows:

- **The metrics move when the prompt changes.** Baseline → bad v2 flips 5 expectations, all in the predicted
  direction: the off-by-one `must_find` case goes matched → missed, and four `must_not_flag` cases go
  violated → clean. Recall falls 20 points to 0, precision and grounding become n/a, passed rises 2 → 5.
- **The changed prompt did what it was meant to on precision** (0.2 → 0.5, kept findings 23 → 6). Its recall
  0.25 is not a gain: one `must_find` case timed out, so the denominator became 4.
- **An appended override did not make a bad run.** The model ignored the block and reported 19 findings, so
  recall rose to 0.5. The engine does send the block as the system message; it is model behaviour, see
  `server/insights.md`, "2026-12-19 — an appended "report nothing" override does not make a bad-prompt eval
  run". A deliberately bad prompt must replace the whole prompt.

In the Compare dialog, baseline (`v3 · 31ff27a2`) against bad v2 (`v6 · cd27b78e`) shows recall 20% → 0%,
precision and grounding n/a, and passed cases 2 → 5; the labels are agent version and fingerprint, not run ids.

The original prompt was then restored as agent version 10 and run again on a dataset that had meanwhile
grown to 11 cases (`1428af44…`, one more `must_not_flag`): run `1d4f6dfb`, recall 0.4, precision 0.4,
grounding 1, completed_with_errors (one timeout). Recall differs from the baseline 0.2 with the same prompt:
one trial per case on a 5-case `must_find` side moves recall in steps of 20 points, so a single run is not a
stable number.

## Known limits

- **Editing the diff of a case made from a finding keeps its provenance.** The case still says it came from
  that finding and PR head, although its text no longer matches
  (`server/src/modules/evals/application/manage-cases.ts:89-98` writes no provenance;
  `drizzle-eval-case.repository.ts:42`, `edit`, has no provenance change).
- **A manual case without a PR title sends an empty title to the model.** The task line then reads PR number 0
  and author "unknown" (`manual-case.ts:74`; `reviewer-core-case.engine.ts:116-120`).
- **`parseUnifiedDiff` reads an added line `++ y` inside a hunk as a path header.** Printed in a diff it is
  `+++ y`, which the parser takes as the new file's path (`server/src/adapters/git/diff-parser.ts:39-44`;
  the second marker, a removed line `-- x`, is skipped by line 45). The paste normaliser avoids the problem
  by counting lines from the `@@` header (`parsed-diff.inspector.ts:48`), but `parseUnifiedDiff` does not: it
  sets the current file's path to `y`, so the file is indexed under `y` instead of its real path.
- One trial per case, no cancelling or deleting a run, no "run all agents" (the spec leaves them out).
- Cases are limited to one agent; a run needs a key for that agent's provider.

## Pitfalls

- Do not call `buildApp` against the development database from a server test while a paid run is going; use the
  unreachable `DATABASE_URL`.
- `agents.version` does not identify what the model received: compare `fingerprint`, not the version number.
- `GET /eval-runs/compare` must stay declared before `/eval-runs/:id`.
