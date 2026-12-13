# Plan review: SPEC-01 Project Context

Plan: `plan.md` (19 steps, G1–G9), spec: `spec.md` (approved, e4238cb).
Reviewer: a fresh-context subagent on Claude Opus with the prompt in
`docs/homework/hw5/evidence/5/plan-review-prompt.md`. Not a model of another family: the user has no access to one
(user decision). Read-only, checked plan claims against the code.

Verdict: approve with changes.

## Findings

| # | Sev. | Where | Finding | Proposed fix |
|---|---|---|---|---|
| 1 | major | step 2, 7 / AC-17, AC-21 | `### <path>` heading is trusted text built from a repo-chosen filename (instruction text or `</untrusted>` in a path) | path inside the wrapper or safe path charset + byte cap in `classifyDocumentPath`; test |
| 2 | major | steps 9–11 / AC-22, AC-30 | no negative test for `GET /repos/:id/context/file?path=` and foreign-workspace agent/skill context reads | it-test: `..`, absolute, `.git/`, outside symlink, undiscovered → 404; foreign workspace → 404 |
| 3 | major | assumption, step 18 / AC-07 | "cloned = directory exists" differs from conventions (`clone_path` null = not cloned); half-done clone listed; flow 09 depends on local `clones/` | not cloned = `clone_path` null OR dir missing; fixtures set `clone_path` |
| 4 | minor | step 2 / AC-21 | `wrapUntrusted` only neutralises exact lower-case `</untrusted>` | case-insensitive, whitespace-tolerant replace now, AC-21 variant test |
| 5 | minor | step 8 | uses `formatProjectContext` from step 2 but does not list it as a dependency | add 2 to dependencies |
| 6 | minor | step 5 | btree PK on `path` fails above ~2.7 KB; `position` not unique | cap path at 1024 UTF-8 bytes (discovery + zod); order by `(position, path)` |
| 7 | minor | step 8 / AC-22 | `.md` / hidden / `node_modules` rules checked on the link name only (`docs/env.md -> ../.env`) | classify the real target path too; add to fixture |
| 8 | minor | step 9 / NFR-04 | run-time token count cached by stat, text read separately | count tokens of the text actually read |
| 9 | minor | assumption / AC-03 | "Used by" counts disabled skills, unlike AC-18 / AC-36 | same rule as AC-18 (linked and enabled) |
| 10 | minor | assumption / AC-08 vs AC-36 | skill-only documents get no checkbox, cannot be attached directly | confirm or keep them attachable |
| 11 | minor | step 16 / AC-10 | traceability cites a prompt-order run test that the step does not list | add `AC-10:` reorder → heading order test |
| 12 | minor | steps 15–16 / AC-19 | no test for "every attached document skipped" | add `AC-19:` all missing → no section, specs null |
| 13 | minor | step 4 / AC-07 | react-query keeps stale `data` after a failed refetch | add `AC-07:` error after success hides the list |
| 14 | minor | step 18 / AC-02 | flow 09 shows only the error state, proves nothing for AC-02 | drop AC-02 from flow 09 coverage |
| 15 | minor | step 8 / NFR-03 | 2 s timing can flake; only the file source is timed | warm tokenizer, time list use case in it-suite, retry or tag |
| 16 | minor | AC-34 | "path order" comparison not defined | code-point order on server and client, mixed-case test |
| 17 | minor | step 13 / AC-11 | effective total computed on server and client | one shared fixture with overlapping own and skill path |

## Accepted deviations (reviewer)
AC-26 proven by it-test + `TraceBody` test instead of e2e; jsdom for "browser" Verify lines with a manual browser
check before the PR; full discovered set for AC-30 validation; footer total over listed documents; "Serializes as"
without run budget; `prompt_assembly.specs` stores the whole section; rescan returns the list; `ordered-ids.ts`
helper move; skeleton loading rows; `repo_clone_unreadable` (409); stale stored paths kept in PUT (AC-31).

## Decisions (user, 2026-12-07)
- Applied by implementation-planner: 1–8, 11–17 as proposed.
- 9: "Used by" counts only linked and enabled skills (same rule as AC-18).
- 10: no change. Skill-only documents stay read-only under "From skills" (AC-36, user decision of round 2).
- Accepted deviations above: accepted.
