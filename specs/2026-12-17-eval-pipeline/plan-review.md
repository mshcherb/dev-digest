# Plan review: SPEC-03 Eval Pipeline

Plan: `plan.md` (37 steps, G1–G31), spec: `spec.md` (SPEC-03, approved).
Reviewer: a fresh-context read-only subagent on Claude Opus 5.5, the **same model family** as the planner, so shared
blind spots are possible. Checked by reading only: no test, migration or drizzle-kit command was run.

Verdict, round 1: approve with changes (0 critical, 5 major, 7 minor). Round 2: all 12 closed, 1 new major (test
wording), fixed as the reviewer proposed and not reviewed again.

## Findings

| # | Sev. | Where | Finding | Resolution |
|---|---|---|---|---|
| 1 | major | steps 12–14 | a run closed by boot recovery was still written to and kept calling the model | `saveResult` and `finish` are guarded by the run status; the runner stops on `run_closed`; tests; AC-80 checklist |
| 2 | major | step 13 | the `verify:l06` guard test would fail on its own forbidden strings | matches import specifiers, excludes itself, negative samples |
| 3 | major | step 21 | file headers of a frozen section would render as changed lines | pure `splitFrozenDiff`, only hunks reach `parsePatch` |
| 4 | major | steps 20, 25, 26, 28 | list screens did not notice that a run ended | list hooks poll while a run is running; AC-53 tests |
| 5 | major | sizes | two groups too big; existing client tests need new providers | groups split (27 → 31), test changes named, no parallel groups |
| 6 | minor | steps 10, 11 | "same request as a review" was not really tested | bodies listed per provider and compared with the review adapters |
| 7 | minor | step 10 | the Anthropic re-ask lacks the `tool_result` the API is expected to require | `tool_result` with `is_error`; added to the spec's deliberate differences |
| 8 | minor | step 14 | the consistent-read test had no way to interleave | lock on `eval_cases`, fixed query order |
| 9 | minor | step 10 | cost tests missed the hard paths | four cases added |
| 10 | minor | steps 10, 11 | port definitions not listed | listed by step |
| 11 | minor | step 25 | the `case` URL parameter survived closing the dialog | removed on close and delete, not-found state |
| 12 | minor | step 36 | the extended check could pass without running | fails with an install hint |
| 13 | major, round 2 | steps 13, 19 | the AC-50 test expected an abort before the runner can know of the closure | release one of three requests, then expect the abort; no polling |

## Decisions (stage session, delegated autonomy, 2026-12-17)
All findings accepted. Accepted deviations: two migrations (0016 drop, 0017 create), because one pass makes
drizzle-kit ask an interactive rename question; `view=progress` for polling; run detail as a page; P2 criteria AC-02,
AC-13, AC-16 and AC-90 ship with the P1 finding action.

Spec edits made with the plan: one line in "Deliberate differences" (finding 7), and the priority now stands after
the colon of each id (`AC-01: (P1) …`), because `sdd.mjs coverage` reads ids only in that form.
