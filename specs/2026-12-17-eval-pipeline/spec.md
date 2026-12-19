# Spec: Eval Pipeline for product review agents
Spec ID: SPEC-03
Status: approved
Supersedes: None (the `eval_cases` / `eval_runs` tables of `0000_init` and the eval shapes in `eval-ci.ts` and
`knowledge.ts` are unused placeholders, not a spec).
Date: 2026-12-17
Package(s): server, client

Path note: the homework calls this file `specs/eval-pipeline.md`. This repository keeps every feature in
`specs/<YYYY-MM-DD>-<feature>/` (`specs/README.md`), so the spec lives here; the pull request explains the path.

## Problem and user

The user (single-user, local studio) tunes review agents: system prompt, model, linked skills. Today nothing shows
whether a change made an agent better or worse; the only signal is reading the next review. Accepted and dismissed
findings already record what the agent should and should not say, but that knowledge is not reused.

The user wants to turn such findings into a fixed regression set, run an agent on it after a change, and compare
recall, precision and grounding pass rate with an earlier run, knowing which prompt, model, dataset and cost stand
behind each number.

## Goals / Non-goals

Priorities: **P1** = required by the assignment; **P2** = required by the mockups; both are mandatory. **P3** =
optional: each P3 group (Case Editor, trends, Promote, integration test, `verify:l06` extensions) can be deferred
on its own without changing any P1 or P2 criterion, except that AC-79 may need the Case Editor.

Goals
- Cases from findings, with a preview before saving, editable expectations and frozen input.
- Runs on an immutable snapshot of cases and agent configuration; scoring by code only.
- Run history, comparison of two runs, an Evals tab per agent and an Eval Dashboard.
- `pnpm verify:l06`: proof without a model, a database or Docker.

Non-goals
- LLM-as-judge. A later score for explanation quality must be a separate metric, never part of recall.
- Evals of the project's own skills (`evals/` package) and a pre-push hook: separate stages.
- Cancelling a run. The existing review cancel does not reliably stop a run (`server/insights.md`, "cancelling a
  running review does not stop it"; read from code, not reproduced). An eval run is bounded by the limits below.
- "Run all agents" (see Design review), deleting runs, a USD cap (cost can be unknown), repeated trials in one run.
- Evals owned by skills, and an MCP tool for evals.

### Definitions

**Limits** (named constants; the values are our proposals, not taken from the assignment)

| Constant | Value |
|---|---|
| `EVAL_MAX_CASES_PER_RUN` | 50 confirmed cases |
| `EVAL_MAX_PARALLEL_CASES` | 3 cases of one run at the same time |
| `EVAL_CASE_TIMEOUT` | 180 s for one case, all its requests and retries included |
| `EVAL_MAX_HTTP_REQUESTS` | 5 HTTP requests per model answer: the first, at most 2 re-asks, and transport retries within the rest |
| `EVAL_MAX_DIFF_CHARS` | 100 000 characters of frozen diff per case |
| `EVAL_MAX_INPUT_TOKENS` | 60 000 input tokens in a first request, estimated as characters / 4 |
| `EVAL_MAX_OUTPUT_TOKENS` | 16 000 output tokens per request; Anthropic keeps its adapter default of 4 096 |
| `EVAL_MAX_EXPECTATIONS` | 10 per case, at least 1 |
| `EVAL_POLL_INTERVAL` | 2 s |

**Case**: belongs to one agent. It has a name, a kind, a state, a frozen input, 1 to 10 expectations, an optional
note and, when made from a finding, its provenance.
- *Kind*: `must_find` (the agent should report each expectation) or `must_not_flag` (the agent should stay silent on
  each). One kind per case, fixed at creation.
- *State*: `draft` or `confirmed`. `must_find` is created confirmed; `must_not_flag` is always created as a draft
  and becomes confirmed by an explicit user action. There is no way back to draft. Only confirmed cases run.
- *Frozen input*: the diff text, and PR number, title, author and body. After creation the case never reads the PR.
- *Expectation*: file, start line and end line (both set, or both null for "the whole file"), plus descriptive
  severity, category and title that are shown but never scored.
- *Provenance*: source finding id, repository name, PR number, PR head SHA and finding decision at conversion, and
  the diff source (`clone` or `stored patches`). It is a copy; deleting the PR, review or finding leaves the case
  intact.

**Case content hash**: a hash of the kind, the frozen input and the file and lines of the expectations. Name, note,
provenance and descriptive expectation fields are not in it.

**Dataset version**: a hash of the ids and content hashes of the cases in a run, independent of their order. It
changes when a confirmed case is added, deleted or changes content; not on a rename and not on a draft. Returning to
the same content returns the same version. Shown short with the count, for example `ds 3fa9c1d2 · 8 cases`.

**Prompt version**: the agent version plus a short **configuration fingerprint**, for example `v7 · a1b2c3d4`. The
fingerprint is a hash of what reaches the model request: provider, model, system prompt, strategy and the ordered
text of the enabled linked skills as it is rendered into the prompt (name, type, description, body). It is needed
because `agents.version` alone is not enough: linking, unlinking or reordering skills and editing a skill body do
not raise it, while renaming the agent does.

**Run**: one execution of one agent over a set of cases, one trial per case.
- *Scope*: `full` (all confirmed cases) or `single` (one confirmed case).
- *Status*: `running`; `completed` (every case scored); `completed_with_errors` (at least one case scored and at
  least one in error); `failed` (no case scored, or the run was interrupted or could not store its results).
- *Usable run*: scope `full` and status `completed` or `completed_with_errors`. The *previous* run of a usable run is
  the usable run of the same agent that started last before it. Tiles, dashboard metrics, deltas, trends and
  comparison use usable runs only.
- *Snapshot*: agent id, name and version, provider, model, full system prompt, strategy, the enabled skills (id,
  name, version, order, full rendered text), fingerprint, dataset version, and for every case its id, name, kind,
  content hash, frozen input and expectations.

**Case result**: status `pending`, `scored` (with passed or not passed) or `error` with a reason: `provider_error`,
`timeout`, `invalid_answer`, `input_too_large`, `interrupted`, `internal`. A scored result holds kept findings with
their labels, dropped findings with the grounding reason, matches or violations, duration, tokens and cost.

**Shared cases** of two runs: cases with the same id and the same content hash that are `scored` in both.

### Scoring rules

Scoring is a pure function of the expectations and the engine's answer (kept findings, dropped findings). It
performs no I/O and no model call.

1. **Findings used**: recall, precision and pass/fail use only findings *kept* by citation grounding, as the user
   would see them in a review. Dropped findings count only in the grounding pass rate.
2. **Path normalisation** on both sides: trim whitespace, `\` becomes `/`, leading `./` and `/` are removed. Then
   exact, case-sensitive equality. `a/` and `b/` prefixes are not removed, because they can be real folders.
3. **Ranges**: a reversed range is swapped to (min, max). Both lines null means the whole file. Ranges are inclusive
   on both ends and there is no tolerance.
4. **Overlap**: same normalised file and `max(starts) ≤ min(ends)`; a whole-file expectation overlaps every finding
   in that file. Severity, category and text are ignored.
5. **`must_find`**: one-to-one matching of expectations and kept findings with the largest possible number of pairs.
   Among equal solutions, expectations are served in stored order and each takes the earliest finding in the
   answer's order. The tie-break affects only labels, never the counts.
6. **`must_not_flag`**: an expectation is *violated* if any kept finding overlaps it. One wide finding can violate
   several expectations; several findings on one expectation are still one violation.
7. **Labels of kept findings**: `matched`; `violation`; `duplicate` (in a `must_find` case: overlaps an expectation
   but got no pair); `unlabelled` (overlaps no expectation). Duplicates and unlabelled findings are shown and change
   neither precision nor pass/fail.
8. **Pass rule**: a `must_find` case passes when all its expectations are matched; a `must_not_flag` case passes when
   none is violated.

Formulas, summed over the **scored** cases of the run (micro aggregation):
- TP = matched `must_find` expectations; FP = violated `must_not_flag` expectations.
- Recall = TP / number of `must_find` expectations.
- Precision = TP / (TP + FP).
- Grounding pass rate = kept / (kept + dropped); invalid citations = dropped.
- A zero denominator gives **null**, shown as "n/a", never 0 % or 100 %.

Micro rather than macro aggregation: most cases have one expectation and one kind, so a per-case ratio would be
0, 1 or null and its mean would hide how much was measured. Per case the product shows pass/fail and counts only.

**Worked example**

| Case | Expectations | Kept findings | Dropped | Result |
|---|---|---|---|---|
| A `must_find` | E1 `src/a.ts` 10–14; E2 `src/a.ts` 30–30 | F1 12–18; F2 14–14; F3 50–52 | 1 | F1 matched to E1, F2 duplicate, F3 unlabelled; E2 missed → not passed |
| B `must_not_flag` | N1 `src/b.ts` 5–9; N2 `src/b.ts` 20–25 | F4 8–21 | 0 | F4 violates N1 and N2 → not passed |
| C `must_find` | E3 `src/c.ts` 40–42 | — | — | provider error → not scored |

TP = 1, `must_find` expectations scored = 2, FP = 2. Recall = 1/2 = 50 %. Precision = 1/3 ≈ 33 %. Grounding =
4/5 = 80 %, 1 invalid citation. Passed 0 of 3, scored 2 of 3, status `completed_with_errors`. Case C lowers no
metric: counting it as "found 0" would give recall 1/3.

### Scoring limitations

1. Same file and overlapping lines is not the same problem: a wrong finding on the right line counts as a match, and
   a right finding one line outside the range counts as a miss.
2. Wide findings match easily. They are not penalised for width.
3. Unlabelled findings are not in precision, so precision covers only places the user labelled. An agent that flags
   everything elsewhere keeps its precision; the unlabelled count is the only sign.
4. Severity, category, explanation and suggested fix are not scored.
5. Grounding compares raw paths, so a correct finding with an odd path spelling counts as an invalid citation.
6. Not measured: intent, attached project documents, and repo intel (repo map, callers, file rank). A change there
   does not move the metrics. The fingerprint also does not cover changes in the app's own prompt framework.
7. A case made from a finding holds one file of the PR, so problems that need several files are under-represented.
8. One run is one trial per case. Model noise can move a metric between identical runs; a conclusion needs repeated
   runs. With few cases one flip is a large step (1 of 5 expectations = 20 points).
9. Eight cases are the minimum for the exercise, not a representative dataset. Cases from findings cover only what
   some agent already reported once.
10. A new review gives the same problem a new finding id, so it can be converted twice and then weighs double.
11. A whole-file expectation is met, or violated, by any finding in that file, so it is a weak test.

### What an eval run sends to the model

Included: system prompt, model, provider and strategy of the agent; the enabled linked skills in order; the frozen
diff, PR number, title, author and body, in the same task framing and prompt format as a review.

Deliberate differences from a normal review (everything else, including temperature and the 2 re-asks on an invalid
answer, is the same):
- no intent, project documents, repo map, callers or file-rank note;
- the diff is the frozen one, usually a single file, so `map-reduce` and `auto` then act as `single-pass`;
- `EVAL_MAX_OUTPUT_TOKENS`, `EVAL_MAX_INPUT_TOKENS` and `EVAL_CASE_TIMEOUT` apply;
- `EVAL_MAX_HTTP_REQUESTS` caps requests, transport retries included, and a timeout aborts the request in flight; a
  review has neither bound. The provider may still bill an aborted request;
- for Anthropic, a re-ask answers the rejected tool call with a `tool_result` error block carrying the same text; the
  review adapter sends plain text there, which the Messages API may reject;
- a separate provider session label; no review, finding, agent run or "reviewed" mark is stored.

## User stories

- US-1: As an agent author, I want to turn a decided finding into an eval case after a preview, so that the agent is
  tested on it from now on. (AC-01 – AC-16, AC-90, AC-91)
- US-2: As an agent author, I want to view, edit, confirm and delete cases, so that the dataset stays correct.
  (AC-17 – AC-23)
- US-3: As an agent author, I want to run an agent on a fixed set, so that results do not depend on later edits.
  (AC-24 – AC-34, AC-92)
- US-4: As an agent author, I want mechanical metrics with known rules, so that I can trust them. (AC-35 – AC-45)
- US-5: As an agent author, I want errors shown as errors, so that a broken call never looks like a weak agent.
  (AC-46 – AC-53)
- US-6: As an agent author, I want history and a comparison of two runs, so that I see the effect of a change.
  (AC-54 – AC-63)
- US-7: As an agent author, I want an Evals tab and a dashboard, so that I find cases and runs quickly.
  (AC-64 – AC-74, AC-93, AC-94)
- US-8: As the maintainer, I want one command that proves the pipeline without a model. (AC-75 – AC-78)
- US-9: As the maintainer, I want a curated set and a sensitivity test, so that I know the metrics react.
  (AC-79, AC-80)
- US-10 (optional): As an agent author, I want to write cases by hand, see trends and restore a configuration.
  (AC-81 – AC-89, AC-95, AC-96)

## Acceptance criteria (EARS)

Ids are not renumbered: AC-90 to AC-96 were added in review and stand in their sections. Removed before approval, so
ranges such as "AC-01 – AC-16" do not include them:
- AC-11: removed — a source token between preview and save; the preview and AC-10 cover the risk.
- AC-15: removed — a notice on a later decision change; the case simply stays as it is.
- NFR-04: removed — a list latency limit; not needed in a local single-user studio.

Case from a finding

- AC-01: (P1) WHILE a finding is accepted or dismissed, its card shall offer an enabled "Turn into eval case" action
  in the action row next to Accept and Dismiss, wherever the card is shown.
  Verify: component — action on an accepted and a dismissed finding; browser — Findings and Files changed.
- AC-02: (P2) WHILE a finding is neither accepted nor dismissed, or its review has no existing agent, the card shall
  show the action as unavailable with the reason as text.
  Verify: component — both reasons.
- AC-03: (P1) WHEN the user activates the action, the system shall open a preview with the proposed name, kind,
  expectation (file, lines, severity, category, title), PR title, and a diff excerpt with the expected lines marked,
  and shall store nothing.
  Verify: browser — preview; integration — no case stored after the preview request.
- AC-04: (P1) WHEN the preview of an accepted finding is saved, the system shall create a confirmed `must_find` case
  for the agent that produced the finding.
  Verify: unit — created case; browser — case in the Evals tab.
- AC-05: (P1) WHEN the preview of a dismissed finding is saved, the system shall create a `must_not_flag` case in
  state `draft`, and the preview shall say that it must be confirmed before it runs.
  Verify: unit — kind and state; browser — text and Draft badge.
- AC-06: (P1) The preview shall let the user change the name and the expectation's file and lines before saving.
  Verify: component — saved values equal the edited ones.
- AC-07: (P1) WHEN a case is created from a finding, the system shall freeze only the finding's file section of the
  PR diff, matched by exact path, taken from the same source a review uses (the clone's diff, else the stored PR
  file patches), together with the PR number, title, author and body, and shall record which source was used.
  Verify: unit — PR with `a.ts` and `a.tsx`: only the requested file is frozen; the recorded source for both paths.
- AC-90: (P2) WHEN the diff comes from the stored patches, or the PR head differs from the last reviewed commit, the
  preview shall warn that the lines may not be those the agent reviewed and ask the user to check the excerpt. (A
  repository sync can move the head without refreshing the stored patches.)
  Verify: component — each warning; unit — both conditions.
- AC-08: (P1) IF no diff for the finding's file can be obtained, THEN the system shall refuse with
  `eval_diff_unavailable` and store nothing.
  Verify: unit — no clone and a file without a stored patch.
- AC-09: (P1) IF the file's diff is longer than `EVAL_MAX_DIFF_CHARS`, THEN the system shall refuse with
  `eval_diff_too_large` and shall not truncate it.
  Verify: unit — limit and limit + 1.
- AC-10: (P1) IF the lines of a finding that grounding ties to a hunk no longer intersect one in the current diff, THEN
  the system shall refuse with `eval_finding_not_in_diff`, explaining that the PR has changed since the review.
  Verify: unit — moved hunk.
- AC-91: (P1) WHEN the finding is of a kind that grounding keeps without a hunk (`secret_leak`, `lethal_trifecta`,
  `phantom`, `hook`) and its lines intersect no hunk, the system shall not refuse it and shall propose a whole-file
  expectation.
  Verify: unit — `secret_leak` outside every hunk.
- AC-12: (P1) IF a case for the same finding already exists, THEN the system shall not create a second one and shall
  answer `eval_case_exists` with the existing case id, also for two simultaneous requests.
  Verify: integration — two overlapping saves leave one case.
- AC-13: (P2) WHILE a case exists for a finding, its card shall show "View eval case", which opens that case, instead
  of "Turn into eval case".
  Verify: component — label and target.
- AC-14: (P1) WHEN the PR, review or finding is deleted or changed after conversion, the system shall keep the case's
  frozen input, expectations and provenance unchanged.
  Verify: integration — delete the PR, read and run the case.
- AC-16: (P2) WHILE the preview loads, saves or fails, the dialog shall show a loading state, a disabled Save button,
  or the error reason with Retry, and shall keep the user's edits after a failed save.
  Verify: component — the three states.

Managing cases

- AC-17: (P1) WHEN the user opens a saved case, the system shall show its kind, state, expectations, frozen diff,
  PR meta and provenance.
  Verify: browser — case dialog.
- AC-18: (P1) WHEN the user edits a case, the system shall let them change the name, note and expectations (add,
  change, remove within 1 to `EVAL_MAX_EXPECTATIONS`) and keep its state and kind.
  Verify: unit — edited values stored, state and kind kept; browser — edit.
- AC-19: (P1) IF an expectation names a file outside the frozen diff, has only one null line, a line below 1, a start
  after its end, a range that intersects no hunk, or the same normalised file and range as another expectation of the
  case, THEN the system shall reject the save with `validation_error` naming the expectation.
  Verify: unit — one example of each; a whole-file expectation is accepted.
- AC-20: (P1) WHEN the user confirms a draft, the system shall set it to `confirmed`, so that the next full run
  includes it.
  Verify: unit — state; browser — Confirm on a draft row.
- AC-21: (P2) WHEN the user deletes a case and confirms the question, the system shall remove it and keep every
  earlier run and result.
  Verify: integration — run detail unchanged after the deletion.
- AC-22: (P2) WHEN an agent is deleted, the system shall delete its cases and keep its runs.
  Verify: integration — cases gone, runs readable.
- AC-23: (P1) The system shall compute the dataset version as defined, so that it changes on a content change of a
  confirmed case and not on a rename, a note, a draft or a different order.
  Verify: unit — one example of each.

Starting a run and its snapshot

- AC-24: (P1) WHEN the client requests `POST /agents/:id/eval-runs`, the system shall store a `full` run of all
  confirmed cases and answer 202 with the run id before any case finishes.
  Verify: integration — 202 while the stub provider is held.
- AC-25: (P2) WHERE the request names one case, the system shall start a `single` run of that case only, if the case
  is confirmed and belongs to the agent.
  Verify: unit — one case in the snapshot.
- AC-26: (P1) WHEN a run starts, the system shall store its complete snapshot before the first model call, from one
  consistent read of cases, agent and skills.
  Verify: unit — every snapshot field present when the provider is first called.
- AC-27: (P1) WHEN a case, the agent or a skill is edited or deleted after the start, the run shall use and show its
  snapshot unchanged.
  Verify: unit — edit and delete during a held run: input, expectations and results come from the snapshot.
- AC-28: (P1) The system shall store and show for every run the provider, model, prompt version, dataset version with
  case count, strategy, start time, duration, tokens and cost.
  Verify: integration — stored fields; browser — run detail.
- AC-29: (P1) WHEN a skill's text, order, link or enabled state changes the rendered skills, the next run shall have
  a different fingerprint even if the agent version is the same; a rename of the agent shall not change it.
  Verify: unit — same version with another skill body; renamed agent.
- AC-30: (P1) The eval run shall send exactly the inputs listed in "What an eval run sends to the model" and shall
  create no review, finding or agent run.
  Verify: unit — recorded request holds no intent, project document or repo intel section.
- AC-31: (P1) IF a run of the same agent is already running, of either scope, THEN the system shall answer
  `eval_run_in_progress` with its id and make no model call, also for two simultaneous requests.
  Verify: integration — two overlapping starts give one 202 and one 409.
- AC-32: (P1) IF the agent has no confirmed case, or the named case is a draft, THEN the system shall answer
  `eval_no_confirmed_cases` or `eval_case_not_confirmed` and create no run.
  Verify: unit — both codes, 0 provider calls.
- AC-33: (P1) IF the agent has more than `EVAL_MAX_CASES_PER_RUN` confirmed cases, THEN the system shall answer
  `eval_too_many_cases` with the limit and create no run.
  Verify: unit — 50 and 51 cases.
- AC-92: (P1) WHEN a run is requested, the system shall check in this order and answer only the first failure:
  malformed id; agent or named case not found; draft named case, no confirmed case or too many cases; missing API
  key; run already in progress.
  Verify: unit — requests with two failures at once answer the earlier one.
- AC-34: (P2) WHILE an agent is disabled, a run request for it shall be accepted like any other (202).
  Verify: unit — run of a disabled agent.

Scoring

- AC-35: (P1) The system shall score by rules 1–8 with no model call, no database and no network access.
  Verify: unit — the provider double receives only the case requests and none during scoring.
- AC-36: (P1) WHEN a kept finding is in the same file and overlaps a `must_find` expectation, the system shall count
  the expectation as matched, including a touch on a single boundary line.
  Verify: unit — equal boundary matches, next line does not, other file does not.
- AC-37: (P1) WHEN findings and expectations overlap in several ways, the system shall pair them one to one with the
  largest possible number of pairs and the same labels on every call.
  Verify: unit — a set where a greedy choice would lose a pair; one finding over two expectations matches one.
- AC-38: (P1) WHEN any kept finding overlaps a `must_not_flag` expectation, the system shall count that expectation
  as one false positive, which lowers precision.
  Verify: unit — one finding over two expectations gives 2; two findings on one expectation give 1.
- AC-39: (P1) The system shall normalise paths and reversed or null ranges by rules 2 and 3.
  Verify: unit — `./src/a.ts`, `src\a.ts`, a reversed range, a whole-file expectation.
- AC-40: (P1) The system shall set passed or not passed for each scored case by rule 8, regardless of duplicate,
  unlabelled or dropped findings.
  Verify: unit — passing case with an unlabelled finding.
- AC-41: (P1) The system shall label duplicates and unlabelled findings, show their counts, and leave them out of
  recall and precision.
  Verify: unit — metrics equal with and without them; browser — labels in run detail.
- AC-42: (P1) The system shall compute recall, precision and grounding pass rate over all scored cases of a run by
  the formulas above.
  Verify: unit — the worked example gives 50 %, 33 % and 80 %.
- AC-43: (P1) IF a metric's denominator is zero, THEN the system shall store null and show "n/a".
  Verify: unit — no findings at all; no `must_find` case; component — "n/a".
- AC-44: (P1) The system shall show the grounding pass rate together with the number of invalid citations, and in run
  detail each dropped finding with its reason.
  Verify: unit — counts; browser — run detail.
- AC-45: (P1) WHILE a run page is shown, the system shall state that intent, project documents and repo intel are not
  measured and that precision ignores unlabelled findings.
  Verify: component — both statements.

Failures and progress

- AC-46: (P1) IF the model call of a case fails, gives no valid answer within its re-asks or `EVAL_MAX_HTTP_REQUESTS`,
  or exceeds `EVAL_CASE_TIMEOUT`, THEN the system shall store the case as `error` with its reason, go on with the
  other cases and leave the case out of every metric; a timed-out case is bounded by NFR-03.
  Verify: unit — one failing case of three; metrics equal those of the two others.
- AC-47: (P1) WHEN the model validly answers with no findings, the system shall store the case as scored, distinct
  from an error in the API and the UI.
  Verify: unit — scored with 0 findings; component — "got 0" versus "Error".
- AC-48: (P1) WHEN the last case ends, the system shall set `completed`, `completed_with_errors` or `failed` as
  defined, and show "N of M cases scored" whenever N is below M.
  Verify: unit — none, some and all cases in error; component — coverage text.
- AC-49: (P1) WHILE a run is `failed`, its metrics shall be null and shown as "n/a", with the reason.
  Verify: unit — null metrics; component — reason.
- AC-50: (P1) IF the server starts and finds a run still `running`, THEN it shall set the run to `failed` with reason
  `interrupted`, its unfinished cases to `error` / `interrupted`, keep finished results, and allow a new run.
  Verify: integration — leftover run before boot.
- AC-51: (P1) IF the agent's provider has no API key, THEN the system shall answer the existing `config_error` naming
  the provider, create no run, and the UI shall link to Settings.
  Verify: unit — no run stored; component — message and link.
- AC-52: (P1) IF storing a result fails or an unexpected error occurs, THEN the system shall start no further case and
  set the run to `failed`; if that write fails too, AC-50 closes the run at the next server start.
  Verify: unit — store double that throws once: no later case sent, status `failed`.
- AC-53: (P1) WHILE a run is running, the UI shall read its state every `EVAL_POLL_INTERVAL`, show "N of M cases
  done", continue after a page reload, and stop polling when the run ends.
  Verify: component — polling starts and stops; browser — reload during a run.

History and comparison

- AC-54: (P1) The system shall list an agent's newest 50 runs, newest first, with start time, status, scope, prompt
  version, model, dataset version, recall, precision, grounding pass rate, passed X/Y and cost.
  Verify: integration — list content and order; browser — table.
- AC-55: (P1) WHEN the user opens a run, the system shall show its metrics, configuration and every case result with
  expectations, labelled findings, dropped findings or error reason.
  Verify: browser — run detail.
- AC-56: (P1) WHEN exactly two usable runs of one agent are selected, the system shall enable Compare and treat the run
  with the earlier start time as old, whatever the order of selection.
  Verify: component — Compare state and order.
- AC-57: (P1) The comparison shall show old → new with deltas for recall, precision, grounding pass rate, passed
  cases and cost, computed on the shared cases only, and separately each run's own totals, each block labelled.
  Verify: unit — runs with partly different cases; browser — both blocks.
- AC-58: (P1) IF the dataset versions differ, or either run has cases in error, THEN the comparison shall show
  a warning that names the cause and "Compared on N shared cases (old M, new K)".
  Verify: component — each cause.
- AC-59: (P1) IF the runs have no shared case, THEN the comparison shall show no deltas and say why, and still show
  the configuration differences.
  Verify: component — no shared case.
- AC-60: (P1) IF a metric is null in either run, or the cost of any shared case is unknown in either run, THEN the
  comparison shall show no delta for it, and "n/a" for a null value.
  Verify: unit — null precision on one side; one unknown case cost.
- AC-61: (P1) The comparison shall show a line diff of the two system prompts, and changes of provider, model,
  strategy and skills (added, removed, reordered, text changed).
  Verify: unit — configuration differences; browser — prompt diff.
- AC-62: (P1) WHILE both runs have the same fingerprint, the comparison shall say "Same configuration" and that
  differences on the shared cases are most likely model noise.
  Verify: component — text.
- AC-63: (P1) IF a comparison is requested for runs of different agents, or for a run that is not usable, THEN the
  system shall answer `eval_run_not_comparable`.
  Verify: unit — different agents; running, failed and single runs.

Evals tab and dashboard

- AC-64: (P1) The agent editor shall have an Evals tab, addressable by URL like the other tabs, with the cases, the
  run history and the comparison of two runs.
  Verify: browser — tab and deep link.
- AC-65: (P2) The Evals tab shall show tiles for recall, precision, grounding pass rate with invalid citations, and
  passed X/Y, taken from the latest usable run, where Y is every case of that run; and a note if a newer full run is
  running or failed.
  Verify: component — a newer single run and a newer failed run do not change the tiles.
- AC-66: (P2) The Evals tab shall head the list "Eval cases · X/Y passing", where Y is the number of confirmed cases
  and X those whose latest result passed on the current content.
  Verify: unit — draft, edited, failed and passed cases.
- AC-67: (P2) The Evals tab shall show for each case its latest result from any run that is no longer `running`, full or
  single, including results scored before an interruption: passed,
  not passed, error with reason, or "never run", with "expected N, got M" — for `must_find` the number of
  expectations and of matched ones, for `must_not_flag` 0 and the number of violated ones.
  Verify: component — each state and both kinds.
- AC-68: (P2) WHEN a case's content was edited after its latest result, its row shall say "Edited since last result"
  and shall not count as passing.
  Verify: component — edited case; renamed case does not show it.
- AC-69: (P2) The Evals tab shall offer run, edit and delete on each row, with run unavailable for drafts and while
  the agent has a running run, and a Confirm action on drafts.
  Verify: component — availability per state.
- AC-70: (P1) WHEN the user chooses "Run all evals", the UI shall state how many cases will be sent to which model
  and start only after the user agrees.
  Verify: component — text and no request before agreement.
- AC-71: (P1) The sidebar section Skills Lab shall have an Eval Dashboard entry that opens the recent runs of all
  agents with agent, start time, agent version, recall, precision, grounding pass rate, passed X/Y and status,
  including runs of deleted agents marked "deleted agent", each opening its run detail.
  Verify: browser — entry, table; integration — run of a deleted agent listed and readable.
- AC-72: (P2) The dashboard shall list every agent with its model and, from its latest usable run, the prompt version,
  date, passed X/Y, recall, precision and grounding pass rate, or "never run"; a newer full run that is running or
  failed shall be shown as a separate status. Each entry opens the agent's eval page.
  Verify: component — with and without runs, newer failed run; the metrics equal the Evals tab tiles.
- AC-73: (P2) The agent's eval page shall show three metric tiles of the latest usable run, each with the delta to the
  previous usable run, or the reason for no delta when the two differ in dataset version, have errors or a null
  value; and the run table with checkboxes and Compare.
  Verify: component — delta, different dataset, errors.
- AC-74: (P1) The Evals tab, dashboard, run detail and comparison shall each have a loading state, an empty state that
  names the next step, and an error state with Retry.
  Verify: component — each state of each screen.
- AC-93: (P1) WHILE an eval dialog is open, the system shall keep keyboard focus inside it, close it on Escape and make
  every control in it usable by keyboard.
  Verify: browser — keyboard walk through preview, run and compare.
- AC-94: (P1) The system shall give every eval action and status a text name, and shall mark added and removed lines and
  passed, not passed and error states by text or sign, not by colour alone.
  Verify: component — accessible names and signs.

Verification and delivery

The P1 criteria that need a real database (AC-03, AC-12, AC-14, AC-24, AC-28, AC-31, AC-50, AC-54, AC-71, AC-78,
NFR-07) are
checked by the ordinary server integration suite, which is mandatory and stays outside `verify:l06`. AC-89 only adds
integration checks to that command.

- AC-75: (P1) `cd server && pnpm verify:l06` shall run Vitest tests for scoring (AC-35 – AC-43), snapshot immutability
  (AC-27), error handling (AC-46 – AC-48) and contract copies (AC-76), and exit 0.
  Verify: manual — exit code.
- AC-76: (P1) The eval contracts shall be one new contract file, byte-identical in the server and client copies of
  `@devdigest/shared` and exported by both.
  Verify: unit — byte comparison.
- AC-77: (P1) WHILE Docker, the development database, the network and API keys are unavailable, the mandatory part of
  `verify:l06` shall still pass and shall write nothing to the development database.
  Verify: manual — run with an unreachable database address and no keys.
- AC-78: (P1) WHEN the new migration is applied to a database at the previous migration, the system shall have the
  tables `eval_cases`, `eval_runs` and `eval_run_results`, with all non-eval data unchanged and no earlier migration
  edited.
  Verify: integration (outside `verify:l06`) — migrate from the previous state.
- AC-79: (P1, delivery, done by hand with paid runs) The delivered dataset of one agent shall hold at least 8 curated
  confirmed cases, at least 3 of each kind. This needs enough decided findings of that agent with an available diff;
  if there are fewer, cases from the Case Editor (AC-81) fill the gap, so the plan must check the data before it
  defers the Case Editor.
  Verify: manual — Evals tab.
- AC-80: (P1, delivery, done by hand with paid runs) WHEN the same dataset version is run with a baseline, a changed
  and a deliberately bad prompt, the bad prompt shall, against the baseline, change the outcome of at least two
  expectations (matched or violated) in the direction predicted below, and change at least one metric by 20
  percentage points or more or to n/a. All three runs stay in the history. One flipped expectation is not enough: it
  can be noise.
  Verify: manual — comparison of the runs, with the changed expectations listed.

  | Prompt | Expected reaction |
  |---|---|
  | Changed (a narrower or wider focus) | The metric tied to the change moves; its direction is written down before the run |
  | Bad: "report nothing" | Recall falls towards 0, precision becomes n/a, `must_not_flag` cases pass |
  | Bad: "flag every line" | Precision falls, recall stays or rises, unlabelled count rises |
  | Bad: "cite lines outside the diff" | Grounding pass rate falls, invalid citations rise, recall falls |

Optional: Case Editor

- AC-81: (P3) WHEN the user creates a case by hand, the system shall accept a name, kind, unified diff, optional PR
  title and body, and expectations, under the rules of AC-09, AC-19 and the draft rule for `must_not_flag`.
  Verify: unit — both kinds; browser — create and run.
- AC-82: (P3) IF a pasted diff has no readable file with a hunk, or more than 5 files, THEN the system shall reject
  it with `validation_error`.
  Verify: unit — plain text, 6 files.
- AC-83: (P3) WHEN the user edits the diff of a case, the system shall check all expectations against the new diff.
  Verify: unit — an expectation that lost its hunk is rejected.
- AC-96: (P3) WHILE a confirmed case is open in the Case Editor, the dialog shall offer "Run case" (a `single` run of
  the saved case) and show the case's latest result.
  Verify: component — unavailable for a draft or unsaved edits; result after the run.

Optional: trends

- AC-84: (P3) The agent's eval page shall chart recall, precision and grounding pass rate over the latest 30 usable
  runs in time order, with null values as gaps, not zeros, and the full 0–100 % range visible.
  Verify: component — null point; browser — chart.
- AC-85: (P3) WHEN a point is focused or hovered, the chart shall show model, prompt version, dataset version, cost
  and trials (1).
  Verify: browser — tooltip by mouse and keyboard.
- AC-86: (P3) WHILE the charted runs have different dataset versions, the chart shall mark each change of dataset and
  show a warning that points across it are not comparable.
  Verify: component — two versions.
- AC-87: (P3) WHEN a metric of the latest usable run is 2 percentage points or more below the previous usable run, both
  have the same dataset version and neither has errors, the page shall show a banner naming the metric and the drop.
  Verify: component — 1.9 and 2 points; different dataset.

Optional: Promote, integration checks, extended checks (three independent groups)

- AC-88: (P3) WHEN the user promotes a compared run and confirms, the system shall save its provider, model, system
  prompt and strategy as a new agent version, and say that skills are not restored, naming those that differ.
  IF these four values are already the agent's current ones, or the agent was deleted, THEN Promote shall be
  unavailable.
  Verify: integration — new version with these values; component — both unavailable cases.
- AC-89: (P3) WHERE the integration checks are enabled, `verify:l06` shall also test that the eval migration applies
  and the eval routes answer, and shall skip this test without Docker.
  Verify: manual — with Docker, and without it: skipped, exit 0.
- AC-95: (P3) WHERE the extended checks are enabled, `verify:l06` shall also run the server typecheck, check that
  `specs/2026-12-17-eval-pipeline/spec.md` exists and run `pnpm eval:quality` (file checks only, no model).
  Verify: manual — exit code; a missing spec file fails the command.

## Edge cases

| Edge case | Expected behaviour | Covered by |
|---|---|---|
| PR got new commits after the review | Refused if the lines left the diff; otherwise a warning when detectable, and the excerpt to check | AC-10, AC-90, AC-03 |
| Patch missing (binary or too large for GitHub) | Clone diff used; else refused | AC-07, AC-08 |
| Finding's decision changes after conversion | The case does not change | AC-14 |
| Finding's decision changes between preview and save | The decision at save time sets the kind | AC-04, AC-05 |
| Case deleted, then the finding converted again | Allowed, new case id, so a new dataset version | AC-12, AC-23 |
| Agent deleted during a run | Run finishes from its snapshot and stays readable | AC-22, AC-27, AC-71 |
| Agent reports nothing | Recall 0, precision n/a | AC-43, AC-47 |
| Dataset with only `must_not_flag` cases | Recall n/a, precision 0 or n/a | AC-43 |
| Prompt and skills alone exceed the input limit | `input_too_large`, no request | NFR-02 |
| Timed-out request billed by the provider | Case cost unknown, run cost shown as a lower bound | NFR-03, NFR-05 |

## Module interactions

`server`: a new evals module owns cases, runs and scoring. It reads the agent and its rendered enabled skills, the
finding with its review and PR, and the review diff source through the owning modules. It calls the review engine of
`reviewer-core` directly. `reviewer-core` needs no change: the engine already returns kept findings and dropped
findings with reasons. This holds only because the server supplies the engine with a model provider that enforces the
eval limits (requests, output tokens, abort at the timeout); the shared provider adapters do not.

`client`: FindingCard action, case dialog, Evals tab, dashboard pages `/eval` and `/eval/<agent id>` (the shell already maps `/eval` to the `eval` nav key), run detail and comparison.
`mcp-server` is not changed.

API (all new; every answer is limited to the workspace)

| Route | Behaviour |
|---|---|
| `GET /findings/:id/eval-case` | Preview: proposed case, excerpt, diff source and warnings; stores nothing |
| `POST /findings/:id/eval-case` | Create from the preview (name, expectations) |
| `GET /pulls/:id/eval-cases` | Finding id → case id for the PR's cards |
| `GET /agents/:id/eval-cases` | Cases with state and latest result, without diffs |
| `POST /agents/:id/eval-cases` | Case Editor (P3) |
| `GET`, `PATCH`, `DELETE /eval-cases/:id`; `POST /eval-cases/:id/confirm` | Read, edit, delete, confirm |
| `POST /agents/:id/eval-runs` | Start; optional case id for a single run; 202 with the run id |
| `GET /agents/:id/eval-runs` | History, without diffs and prompts |
| `GET /eval-runs/:id` | Run with snapshot, progress and results |
| `GET /eval-runs/compare?old=…&new=…` | Comparison; the server orders the two by start time |
| `GET /eval-dashboard` | Agents with their latest usable run and any newer status, and the newest 50 runs of all agents |

New error codes: 409 for `eval_finding_not_decided`, `eval_finding_agent_missing`, `eval_diff_unavailable`,
`eval_finding_not_in_diff`, `eval_case_exists`, `eval_no_confirmed_cases`,
`eval_case_not_confirmed`, `eval_run_in_progress`, `eval_run_not_comparable`; 422 for `eval_diff_too_large` and
`eval_too_many_cases`. Reused: `not_found` 404, `validation_error` 422, `config_error` 500.

Contracts: a new file with the shapes of case, expectation, preview, run summary, run detail, case result,
comparison and dashboard. Names must differ from `EvalRun`, `EvalCase`, `EvalCaseInput`, `EvalRunRecord`,
`EvalRunResult`, `EvalTrendPoint`, `EvalDashboard`, `EvalPerTrace` and `EvalOwnerKind`, which the barrel
already exports. The old shapes in `eval-ci.ts` and `knowledge.ts` stay as they are.

Tables: `eval_cases` and `eval_runs` exist since `0000_init` with a per-case run shape that no code uses; a new
migration replaces them and adds `eval_run_results`. Runs and results do not depend on the existence of the case,
agent, PR or finding; all are removed with the workspace.

Failure between modules: a GitHub outage does not matter (nothing is fetched from it); a missing clone falls back to
stored patches (AC-07, AC-08); provider failures stay within their case (AC-46).

```mermaid
sequenceDiagram
  participant UI as client
  participant API as evals module
  participant DB as Postgres
  participant ENG as reviewer-core engine
  participant LLM as provider
  UI->>API: POST /agents/:id/eval-runs
  API->>DB: store run and snapshot
  API-->>UI: 202 run id
  loop each case, 3 at a time
    API->>ENG: snapshot config and frozen diff
    ENG->>LLM: structured review request
    LLM-->>ENG: answer or error
    ENG-->>API: kept and dropped findings
    API->>API: score by code
    API->>DB: store case result
  end
  API->>DB: store status and metrics
  UI->>API: GET /eval-runs/:id every 2 s
  API-->>UI: progress, then metrics
```

## Design review (gaps, UX proposals)

Differences from the mockups (`docs/homework/hw6/media-notes.md`)
- "Citation accuracy" is named **Grounding pass rate** with the invalid citation count, as in the assignment; "traces
  passed" is named cases passed.
- "Run all agents" (image 2) is out of scope: it is not in the assignment or checklist and multiplies the cost of one
  click by the number of agents.
- The "30 days" filter and agent selector (image 3) are left out: the newest 50 runs and the agent list cover them.
- Expected output as free JSON, "Finding skeleton" and "Run on save" (image 6) are replaced by form fields: less to
  validate, and no hidden paid call.
- Learn and Reply (image 1) do not exist on the card today and are not part of this feature.
- A precision drop "because a new false positive slipped in" (image 3) is shown as the drop only, without a cause.

Gaps filled: not decided finding (AC-02), duplicate conversion (AC-12, AC-13), moved PR (AC-10), draft state (AC-05,
AC-20), running and failed runs (AC-46 – AC-53), null metrics (AC-43), different datasets (AC-58), skill changes that
do not raise the version (AC-29), edited cases (AC-68), deleted agents (AC-71).

Decisions made while writing (beyond the confirmed answers)
- D-1: The kind of a case cannot be changed; delete and convert again.
- D-2: An edit of a confirmed case keeps it confirmed.
- D-3: The fingerprint covers the whole rendered skill text, not the body alone: name, type and description also reach
  the model, and changing them does not raise the skill version.
- D-4: An interrupted run is `failed` even if some cases were scored; those results stay visible.
- D-5: Comparison works only between usable runs of one agent; a `single` run is seen in history and on its case row.

UX proposals (not decided)
- P-1: Show a small "+N unlabelled" hint next to precision with a shortcut to turn such a finding into a case.
- P-2: Repeat a run N times and show the spread, to separate noise from a real change.

## Non-functional requirements

- NFR-01: (P1) The system shall ask for one model answer per case, or one per file of a manual multi-file case reviewed
  file by file, and send at most `EVAL_MAX_HTTP_REQUESTS` (5) HTTP requests per answer, re-asks and transport retries
  included: at most 250 for a full run of 50 single-file cases. It shall make 0 model calls for preview, saving,
  scoring, reading and comparing.
  Verify: unit — HTTP requests counted at transport level for each provider: valid answer 1, always invalid 3, always
  failing at most 5; 0 for the rest.
- NFR-02: (P1) IF the first request of a case is estimated above 60 000 input tokens, THEN the system shall store
  `input_too_large` without a call. Every request shall carry an output limit of 16 000 tokens, 4 096 for Anthropic.
  Verify: unit — at and above the limit; output limit in the recorded request.
- NFR-03: (P1) The system shall have at most 3 model requests of a run in flight at any moment. WHEN a case reaches
  180 s, its request in flight shall be aborted, no further request of that case (re-ask, retry, next file) shall
  start, and a later answer shall change nothing. An aborted request may still be billed, so its cost is unknown.
  Verify: unit — fake clock and transport double: abort observed, no request after the timeout, never more than 3 open.
- NFR-05: (P1) The system shall store the cost of every case as reported or estimated, null when unknown, and show a
  run's cost as "≥ $x" when part of it is unknown and "n/a" when all of it is, never $0.00 for unknown.
  Verify: unit — sums; component — three forms.
- NFR-06: (P1) The system shall render diffs, PR text and finding text with zero execution of embedded HTML or
  script, and shall send the diff and PR body only inside the engine's untrusted-data delimiters.
  Verify: browser — `<script>` and `<img onerror>` in a case; unit — recorded request.
- NFR-07: (P1) The eval routes shall answer 422 for a malformed id and 404 for an id outside the workspace, in 100 %
  of the routes above.
  Verify: integration — both per route.
- NFR-08: (P2) WHEN a run ends, the system shall write exactly one log line with run id, agent id, scope, status, case
  counts, duration, tokens and cost, and 0 characters of diff, prompt, PR or finding text, also when a store fails.
  Verify: unit — captured log with sentinel text in the inputs.

## Inputs and provenance

| Input | Source | Trusted | Limits |
|---|---|---|---|
| Finding (file, lines, title, severity, category, decision) | DB, model-written | no | must intersect the diff, except the kinds in AC-91 |
| Diff | clone diff, else stored PR file patches; frozen | no | one file, 100 000 characters |
| PR number, title, author, body | DB, from GitHub; frozen | no | body cut to 4 000 characters by the engine, as in a review |
| Expectations, name, note | user | validated | 1–10 expectations |
| Agent configuration and skills | DB, snapshot at start | yes (user's own; imported skills as in a review) | 60 000 estimated input tokens in total |
| Model answer | provider | no | schema-validated, grounded, 16 000 output tokens |
| Cost, tokens | provider or price book | yes | null when unknown |

Sources of this spec
- Assignment `docs/homework/hw6/page-2.txt`; `docs/homework/hw6/media-notes.md`; `docs/homework/hw6/brief.md` and
  `stage-1.md`. Corrected brief fact: integration tests do skip without Docker (`server/test/helpers/pg.ts`).
- Code: `server/src/db/schema/{eval,agents,skills,reviews,runs,pulls}.ts`, `server/src/modules/agents/`,
  `server/src/modules/reviews/` (`run-executor.ts`, `diff-loader.ts`, `helpers.ts`, `findings.ts`),
  `server/src/composition.ts`, `server/src/http/error-status.ts`, `server/src/adapters/llm/`,
  `server/src/adapters/git/diff-parser.ts`, `reviewer-core/src/{grounding,prompt}.ts`,
  `reviewer-core/src/review/{run,reduce}.ts`, `reviewer-core/src/llm/openrouter.ts`, contracts `eval-ci.ts`,
  `knowledge.ts`, `findings.ts`; client `FindingCard.tsx`, AgentEditor `constants.ts`, `app-shell/helpers.ts`,
  `vendor/ui/nav.ts`, `vendor/ui/charts/LineChart.tsx`, `messages/en/eval.json`; `evals/src/skill-quality.ts`.
- Insights used: server — "cancelling a running review does not stop it", "`buildApp` … write to the dev database",
  "a new LLM step … real keys", "an invalid `:id` answers 422", "delete + insert … duplicates rows",
  "`StructuredResult.attempts` counts re-asks, not HTTP requests" (hence the request cap; `modules/brief` already
  has such a bounded call), "repo sync moves `head_sha` without refreshing `pr_files`" (AC-90), "`TiktokenTokenizer.count` is quadratic" (hence characters / 4),
  "`deepseek-v4-flash` spends a small output cap on reasoning" (hence 16 000); client — "failed runs report 0/0
  tokens", "`src/test/render.tsx` lists message namespaces"; reviewer-core — "`OpenRouterProvider` ignores the
  per-request `timeoutMs`" (hence a limit per case).
- Answers of the main session on behalf of the user, round 1 (Q1–Q7), and its decisions on a review by a fresh
  spec-creator (8 major, 11 minor findings). Researcher reports: none. DevDigest MCP: API
  not running, no data used.

## Untrusted inputs

- Diffs, PR meta and finding text are data. In prompts the diff and PR body go through the engine's delimiters and
  injection guard. The PR title and author stand in the task line outside the delimiters, as in every review today;
  this feature keeps that behaviour and does not widen it. Finding text and expectations are never sent to the model.
- In the UI all of it is rendered as text or through the existing safe Markdown view (NFR-06).
- Paths are compared with the frozen diff only and never used to open files.
- Model answers are schema-validated and grounded before scoring.
- Failed writes must not carry diffs or finding text into logs (NFR-08).

## Traceability

| Source | AC / NFR | Verify |
|---|---|---|
| US-1 (brief 4, 5; M1) | AC-01 – AC-16, AC-90, AC-91 | unit, component, integration, browser |
| US-2 (brief 6) | AC-17 – AC-23 | unit, integration, browser |
| US-3 (brief 7, 10, 19) | AC-24 – AC-34, AC-92 | unit, integration |
| US-4 (brief 8, 9, 16) | AC-35 – AC-45 | unit, browser |
| US-5 | AC-46 – AC-53 | unit, integration, component |
| US-6 (brief 11; M5) | AC-54 – AC-63 | unit, component, browser |
| US-7 (brief 12, 13; M2, M3, M7) | AC-64 – AC-74, AC-93, AC-94 | component, browser |
| US-8 (brief 3, 17, 18, 20) | AC-75 – AC-78 | unit, integration, manual |
| US-9 (brief 14, 15) | AC-79, AC-80 | manual |
| US-10, Case Editor (brief 28; M8) | AC-81 – AC-83, AC-96 | unit, component, browser |
| US-10, trends (brief 29; M4) | AC-84 – AC-87 | component, browser |
| US-10, Promote (M6) | AC-88 | integration |
| Integration checks in `verify:l06` (brief 21) | AC-89 | manual |
| Extended checks (brief 22) | AC-95 | manual |
| Every row of Edge cases | the ids in that table | as in the AC |
| Design gaps | the ids in Design review | as in the AC |
| Cost and call budget | NFR-01, NFR-02, NFR-03, NFR-05, AC-33, AC-70 | unit, component |
| Untrusted inputs | NFR-06, NFR-08, AC-19 | unit, browser |
| Workspace scope | NFR-07 | integration |
| Scoring limitations (brief 1) | section "Scoring limitations", AC-45 | component |

## Open questions

None. Round 1 (Q1–Q7) is answered and folded in; decisions made while writing are D-1 to D-5.
