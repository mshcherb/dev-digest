## Plan Verification: Eval Pipeline for product review agents (SPEC-03)
Status: gaps
Items: 210; rows: 210
Counts per verdict: Implemented 204, Partial 1, Missing 2, Not verifiable 3 (sum 210).

Basis: committed HEAD 2f9cfc5. Commits after the first pass: 05e937d (two `insights.md` files), 8b8fafc (`evals/` only, parallel session, out of scope), 2f9cfc5 (`client` PromoteConfirm.tsx and its test, fix H1). Server, reviewer-core and all other client code are identical between eafcfe1 and HEAD (notes.md "Limits": `git diff --name-only 05e937d HEAD -- server client reviewer-core` empty; 2f9cfc5 touches only PromoteConfirm).

Evidence keys (all under `.claude/agent-runs/hw6-eval-pipeline/pack2/`, every command exit 0 per `exit-codes.txt`, run on eafcfe1 unless stated):
- SU = `server-unit.txt` (75 files, 1234 tests passed); SI = `server-integration.txt` (28 files, 282 passed); CU = `client-unit.txt` (139 files, 1098 passed; re-run on 2f9cfc5: `client-unit-2f9cfc5.txt`, 1098 passed, typecheck 0, build 0 per Addendum 2); VL = `verify-l06.txt` (with Docker; 8 files, 270 tests, 3 `ok` lines); OFF = `l06-offline.txt` (05e937d, no Docker, DB, network, keys, empty HOME: exit 0, 247 passed, 23 skipped, three `ok` lines); DK = `drizzle-generate.txt` ("No schema changes, nothing to migrate"); E11 = `e2e-11.txt`; HK = `hook-tests.txt` (166 pass, 0 fail).
- R = browser check at 05e937d on an isolated stack with a fake model (111 model calls, 0 real): notes `docs/homework/hw6/evidence/R/browser/notes.md`, a local, uncommitted source (docs/homework is git-ignored); one row per AC id, screenshots beside it. Code under test equals HEAD except PromoteConfirm.tsx (2f9cfc5).
- Group to commit: G1 721f10e, G2 fe7eaf9, G3 5e1d24b, G4 023eedf, G5 ebe0a91, G6 21d3d04, G7 97b4787, G8 4878e23, G9 ff28f1f, G10 7cf97d3, G11 c404468, G12 bce541b, G13 b4a8f9c, G14 1a5105e, G15 f94a5e3, G16 d2f2df3, G17 9076e87, G18 9b75f6e, G19 8ecac35, G20 a508178, G21 e0c86c6, G22 445b5b8, G23 17f3722, G24 1ae0c40, G25 2e2183f, G26 602368e, G27 5e6128f, G28 e12b669, G29 792ec3d, G30 b684da3, G31 d039031.

### Matrix
| id | item (quote) | verdict | evidence |
|---|---|---|---|
| AC-01 | "Turn into eval case" on decided findings | Implemented | CU `AC-01:` tests. R AC-01 PASS: "accepted and dismissed cards have the enabled action next to Accept/Dismiss" in Agent runs and Files changed. |
| AC-02 | action unavailable with reason as text | Implemented | CU `AC-02:` tests (both reasons); Verify is component only. |
| AC-03 | preview, nothing stored | Implemented | SU/SI `AC-03:` (preview leaves `eval_cases` empty). R AC-03 PASS: preview with name, kind, file, lines 11-12, both lines marked "expected"; "eval_cases 12 before, 12 with the preview open, 12 after closing". |
| AC-04 | accepted → confirmed `must_find` | Implemented | SU `AC-04:`. R AC-04 PASS: "must_find / confirmed, for the agent of the finding; row in the Evals tab". |
| AC-05 | dismissed → draft `must_not_flag` | Implemented | SU `AC-05:`, CU Draft badge. R AC-05 PASS: preview says draft and must be confirmed; "row has the Draft badge, Run is off". |
| AC-06 | name, file, lines editable in preview | Implemented | SU `AC-06:`; CU CasePreviewDialog tests; Verify component. |
| AC-07 | only the file section, exact path, source | Implemented | SU `AC-07:` (inspector, cases, reviews-diff-source). |
| AC-08 | `eval_diff_unavailable` | Implemented | SU `AC-08:`. |
| AC-09 | `eval_diff_too_large`, no truncation | Implemented | SU `AC-09:` (limit and limit + 1). |
| AC-10 | `eval_finding_not_in_diff` | Implemented | SU `AC-10:` (moved hunk). |
| AC-12 | one case per finding, also simultaneous | Implemented | SI `AC-12:` (two parallel saves); 0017:97 `eval_cases_source_finding_uq`. |
| AC-13 | "View eval case" | Implemented | CU `AC-13:` tests; R AC-04: "the card link becomes 'View eval case'". |
| AC-14 | case independent of PR/review/finding | Implemented | SI `AC-14:` (delete PR, read, run). |
| AC-16 | preview loading, saving, failed | Implemented | CU `AC-16:` tests. |
| AC-17 | case view | Implemented | SU/CU `AC-17:`. R AC-17 PASS: opened by "View eval case": "kind, state, expectations, frozen diff, PR title/author/body, provenance". |
| AC-18 | edit name, note, expectations | Implemented | SU `AC-18:`. R AC-18 PASS: name, note, range changed, expectation added then removed; "kind and state kept (SQL). Remove is off at 1, Add is off at 10". |
| AC-19 | validation names the expectation | Implemented | SU `AC-19:` (one example per rule); CU ExpectationFields. |
| AC-20 | confirm a draft | Implemented | SU/CU `AC-20:`. R AC-20 PASS: "state confirmed, 2/8 -> 2/9 passing, the next full run had 9 cases and included it". |
| AC-21 | deleting a case keeps runs | Implemented | SI `AC-21:`; CU delete-asks-first tests. |
| AC-22 | deleting an agent deletes cases, keeps runs | Implemented | SI `AC-22:`, migration IT. |
| AC-23 | dataset version | Implemented | SU `AC-23:` (8 tests). |
| AC-24 | 202 before any case ends | Implemented | SI `AC-24:` (202 while transport held). |
| AC-25 | single run | Implemented | SU `AC-25:`. |
| AC-26 | complete snapshot before first call | Implemented | SU `AC-26:`; SI store test (repeatable-read). |
| AC-27 | run unaffected by later edits | Implemented | SU `AC-27:`. |
| AC-28 | run configuration stored and shown | Implemented | SI `AC-28:` (stored fields). R AC-28 PASS: run detail shows "provider, model, v1 + fingerprint, dataset + 9 cases, strategy, start, duration 46.1 s, 12,000 tok, >= $0.025". |
| AC-29 | fingerprint follows rendered skills | Implemented | SU `AC-29:`. |
| AC-30 | exact model inputs, no review/finding/agent run | Implemented | SU `AC-30:`; SI `AC-30:` no new rows. |
| AC-31 | one running run per agent | Implemented | SI `AC-31:` (one 202, one 409); 0017:101 partial unique index. |
| AC-32 | no confirmed / draft case | Implemented | SU `AC-32:`. |
| AC-33 | more than 50 cases | Implemented | SU `AC-33:` (50 and 51). |
| AC-34 | disabled agent accepted | Implemented | SU `AC-34:`. |
| AC-35 | scoring without model, DB, network | Implemented | SU `AC-35:`. |
| AC-36 | match on file and overlap | Implemented | SU `AC-36:`. |
| AC-37 | maximum matching, stable labels | Implemented | SU `AC-37:`. |
| AC-38 | `must_not_flag` violations | Implemented | SU `AC-38:`. |
| AC-39 | path and range normalisation | Implemented | SU `AC-39:`. |
| AC-40 | pass rule | Implemented | SU `AC-40:`. |
| AC-41 | duplicates/unlabelled shown, not counted | Implemented | SU `AC-41:`. R AC-41 PASS: labels "Matched / Unlabelled / Duplicate, '1 duplicate finding, 1 unlabelled finding', recall and precision stay 100%". |
| AC-42 | run metrics by formulas | Implemented | SU `AC-42:` (worked example). |
| AC-43 | zero denominator → null, "n/a" | Implemented | SU/CU `AC-43:`. |
| AC-44 | grounding with invalid citations | Implemented | SU `AC-44:`. R AC-44 PASS: "64% with '8 invalid citations' (14 of 22 kept); every dropped finding shows its reason". |
| AC-45 | limits of measurement stated | Implemented | CU `AC-45:`. |
| AC-46 | case error isolated | Implemented | SU `AC-46:`. |
| AC-47 | valid empty answer scored | Implemented | SU/CU `AC-47:`. |
| AC-48 | final status and coverage text | Implemented | SU `AC-48:`, CU RunDetail. |
| AC-49 | failed run null metrics and reason | Implemented | SU/CU `AC-49:`. |
| AC-50 | boot recovery | Implemented | SI `AC-50:` (leftover run before boot; second `buildApp` closes live run); SU `AC-50:`. Timing: see S-17.3. |
| AC-51 | missing key → `config_error`, link to Settings | Implemented | SU `AC-51:`, CU StartRunDialog link. |
| AC-52 | store failure stops the run | Implemented | SU `AC-52:`. |
| AC-53 | polling, progress, survives reload | Implemented | CU `AC-53:`. R AC-53 PASS: "'N of M cases done' moved 0 to 8 of 9, continued after a reload, 3 requests in 7 s while running, 0 requests in 9 s after the end". |
| AC-54 | newest 50 runs | Implemented | SI `AC-54:` (51 runs → 50). R AC-54 PASS: "55 runs stored, 50 rows, newest first". |
| AC-55 | run detail | Implemented | SU/CU `AC-55:`. R AC-55 PASS: metrics, configuration, every case, labelled and dropped findings; "cost recomputed by hand: equal". |
| AC-56 | Compare for two usable runs | Implemented | SU/CU `AC-56:`. |
| AC-57 | comparison on shared cases plus totals | Implemented | SU `AC-57:`. R AC-57 PASS: "'On shared cases' (3 shared) and 'Totals of each run' apart and labelled" with non-zero deltas. |
| AC-58 | warnings | Implemented | SU/CU `AC-58:`. |
| AC-59 | no shared case | Implemented | SU/CU `AC-59:`. |
| AC-60 | no delta for null/unknown cost | Implemented | SU `AC-60:`. |
| AC-61 | prompt diff and config differences | Implemented | SU `AC-61:` (22 tests, includes "text changed"). R AC-61 PASS: prompt line diff with signs; provider, model, strategy; skills added, removed, reordered. R notes "'Text changed' alone was not produced (unit part)": covered by the unit tests. |
| AC-62 | same configuration → model noise | Implemented | SU/CU `AC-62:`. |
| AC-63 | `eval_run_not_comparable` | Implemented | SU `AC-63:`. |
| AC-64 | Evals tab with deep link | Implemented | CU `AC-64:`; E11 exit 0 (real build, `tab=evals`, reload keeps tab). |
| AC-65 | tab tiles | Implemented | SU/CU `AC-65:`. |
| AC-66 | "Eval cases · X/Y passing" | Implemented | SU `AC-66:`, CU. |
| AC-67 | latest result per case | Implemented | SU `AC-67:`, CU. |
| AC-68 | "Edited since last result" | Implemented | SU `AC-68:`, CU. |
| AC-69 | run, edit, delete, confirm per row | Implemented | CU `AC-69:`. |
| AC-70 | "Run all evals" needs agreement | Implemented | CU `AC-70:` (12 tests). |
| AC-71 | dashboard entry, recent runs, deleted agents | Implemented | SI `AC-71:`, CU, E11. R AC-71 PASS: "Skills Lab > Eval Dashboard > recent runs of all agents; deleted agent has 'deleted agent' and its run detail opens". |
| AC-72 | dashboard agent list | Implemented | SU/CU `AC-72:`. |
| AC-73 | agent page tiles with deltas | Implemented | CU `AC-73:`. |
| AC-74 | loading, empty, error states | Implemented | CU `AC-74:` per screen; E11 empty state. |
| AC-75 | `pnpm verify:l06` | Implemented | VL exit 0, 270 tests; OFF exit 0. |
| AC-76 | one contract file, identical copies | Implemented | SU `AC-76:`; CU contract test; both files 406 lines (`vendor-shared-stat.txt`). |
| AC-77 | mandatory checks without Docker/DB/network/keys | Implemented | OFF (05e937d): "exit 0, 247 passed, 23 skipped, three ok lines", no Docker, DB, network or keys, empty HOME. Server code unchanged to HEAD. SU `AC-77:` guard tests. |
| AC-78 | migration | Implemented | SI migration IT (5 tests); 0016 two `DROP TABLE`, 0017 three `CREATE TABLE`; no 0000–0015 file in diff-stat. |
| AC-79 | 8 curated cases (by hand) | Not verifiable | Delivered by hand with paid runs in a later stage (expected open); no dataset in the pack. Decided by: Evals tab of the dev database with 8 confirmed cases, 3 of each kind. |
| AC-80 | sensitivity runs (by hand) | Not verifiable | Same: "Paid runs of the application's models: none". Decided by: three runs of one dataset version and their comparison. |
| AC-81 | case by hand | Implemented | SU `AC-81:`. R AC-81 PASS: must_find created and run from the dialog, "Passed, expected 1, got 1"; must_not_flag saved as draft; bad lines and a 112,296-character diff refused. |
| AC-82 | unreadable or too wide pasted diff | Implemented | SU `AC-82:` (incl. forged hunks). |
| AC-83 | diff edit rechecks expectations | Implemented | SU `AC-83:`. |
| AC-84 | trend chart | Implemented | CU `AC-84:`. R AC-84 PASS: "30 charted in time order, axis 0 to 100%, nulls split the line". |
| AC-85 | chart tooltip | Implemented | CU `AC-85:`. R AC-85 PASS: "Mouse and Tab focus: model, prompt version, dataset, cost, trials 1; null shows n/a; Escape closes". |
| AC-86 | dataset change marks | Implemented | CU `AC-86:`. |
| AC-87 | metric drop banner | Implemented | CU `AC-87:`; R banner lines (1.96 and 1.9: no line; 80→78: "fell by 2.0"). Known cosmetic H3 (accepted). |
| AC-88 | Promote | Implemented | SU `AC-88:`, SI promote IT, CU PromoteConfirm (1098 pass on 2f9cfc5). R AC-88: happy path one PUT with the four values, stale edit refused with 0 PUT, 409 leaves agent unchanged. Defect H1 (retry after 409 refused once) fixed in 2f9cfc5 by a test; the fix was not seen in a browser; H2 accepted. Verify is integration and component only. |
| AC-89 | integration checks in `verify:l06` | Implemented | With Docker: VL runs both `.it.test.ts` files, exit 0. Without: OFF "evals-migration.it.test.ts (5 tests \| 5 skipped)", "evals-routes.it.test.ts (18 tests \| 18 skipped)", exit 0. |
| AC-90 | preview warnings | Implemented | SU/CU `AC-90:`. |
| AC-91 | full-file finding kinds | Implemented | SU `AC-91:`. |
| AC-92 | order of start checks | Implemented | SU `AC-92:` (12 tests). |
| AC-93 | keyboard in dialogs | Implemented | CU `AC-93:`. R AC-93 PASS: "Tab cycles inside preview, run question, compare and promote; Escape closes the top dialog only and focus returns to the opener". R states open/submit buttons "were focused by script, not reached by Tab from the page top". |
| AC-94 | text names and signs | Implemented | CU `AC-94:`. |
| AC-95 | extended checks | Implemented | VL lines 64–66 and OFF three `ok` lines; SU `AC-95:` (6) covers missing spec file. |
| AC-96 | "Run case" in Case Editor | Implemented | CU `AC-96:`; R AC-81: run from the dialog, "Passed, expected 1, got 1". |
| NFR-01 | model call and request budget | Implemented | SU `NFR-01:` (~80 tests); SI 0 requests for reads. |
| NFR-02 | input and output token limits | Implemented | SU `NFR-02:`. |
| NFR-03 | 3 in flight, 180 s abort | Implemented | SU `NFR-03:`. |
| NFR-05 | cost null when unknown | Implemented | SU/CU `NFR-05:`; R AC-28 shows ">= $0.025". |
| NFR-06 | no HTML execution, untrusted delimiters | Implemented | SU `NFR-06:` (delimiters), CU `NFR-06:`. R NFR-06 PASS (browser part): "`<script>` and `<img onerror>` in diff, PR title, PR body and finding text shown as text ... flag never set, 0 injected nodes". |
| NFR-07 | 422 and 404 on every route | Implemented | SI `NFR-07:` table; SU `NFR-07:`; every route in `routes.ts` has a schema. |
| NFR-08 | one log line, no content | Implemented | SU/SI `NFR-08:`. |
| O-1 | reviewer-core: "no change" | Missing | `diff-stat.txt`: `reviewer-core/src/grounding.ts` (+17), `src/index.ts`, `test/grounding.test.ts` (+97) changed. Deliberate: review fixes F1, F3, G1 (unbounded line-range loops with model- or user-supplied bounds, a deep import); the spec says "reviewer-core needs no change". Verdict stays Missing. |
| O-2 | mcp-server: "no change" | Implemented | No `mcp-server/` path in `diff-stat.txt`. |
| O-3 | shared LLM adapters not changed | Implemented | No `server/src/adapters/llm/` path in `diff-stat.txt`. |
| O-4 | cancelling or deleting runs | Implemented | `routes.ts:139-173` has no cancel or DELETE route for runs. |
| O-5 | "Run all agents" | Implemented | No such route or entry in the changed files. |
| O-6 | skill page's Evals tab | Implemented | No skills page path in `diff-stat.txt`. |
| O-7 | proposals P-1 and P-2 | Implemented | No such files in `diff-stat.txt`. |
| O-8 | changes to the demo seed | Implemented | No seed file in `diff-stat.txt`. |
| O-9 | paid runs of AC-79 and AC-80 | Implemented | Addendum: "Paid runs ... none"; R: 111 model calls, all on the fake transport, 0 real. |
| C-1 | rings: domain imports only domain/kernel | Implemented | `arch-check` and `check-layers` exit 0. |
| C-2 | other modules only through facades | Implemented | `arch-check` exit 0; reviews facade in `reviews/index.ts`. |
| C-3 | workspace scope, route schemas | Implemented | `routes.ts:61-174`: `workspace(req)` in every handler; schemas on all routes; SI `NFR-07:`. |
| C-4 | client zones, `import type`, messages | Implemented | `client-arch` exit 0 (7 tests). |
| C-5 | no provider/diff/prompt/PR/finding text in errors, logs | Implemented | SU `NFR-08:`, `AC-51:`; `eval-store.error.ts`. |
| C-6 | tests never use a real key | Implemented | SU transport tests assert the fake key; OFF passes with no keys; R: 0 real requests. |
| C-7 | implementer does not commit, migrate, seed the dev DB | Not verifiable | Addendum 2: "Commits were made by the main sessions ... not by subagents" and the migration "was applied to the dev database by the user-approved dispatcher session with a dump beforehand: a claim, no output in the pack". `git-log.txt` carries no author. Decided by: the dev DB `__drizzle_migrations` rows and the session log. |
| C-8 | applied migrations untouched | Implemented | `diff-stat.txt` migrations: only 0016, 0017, their snapshots, `_journal.json`. |
| M-1 | contract `agent-evals.ts` in both copies, `AgentEval*` names | Implemented | SU `AC-76:`. |
| M-2 | `eval_cases` as specified | Implemented | 0017:1, :97, :98; SI AC-22. |
| M-3 | `eval_runs` as specified | Implemented | 0017:54, :101 partial unique index, :102–103. |
| M-4 | `eval_run_results` as specified | Implemented | 0017:22, :99, :100. |
| M-5 | 11 error codes, `error-status.ts` | Implemented | SU `evals-errors.test.ts`. |
| M-6 | reviews facade `decidedFinding`, `diffForPull`, `promptFormat` | Implemented | `reviews/index.ts` +34; SU reviews-diff-source. |
| M-7 | `ModuleOverrides.evals` | Implemented | `composition.ts` +31; harness; SI. |
| M-8 | `AppModules.evals.recoverInterruptedRuns()` | Implemented | `app.ts:105`; SI AC-50. |
| M-9 | `conformance_checks`, `composed_reviews` unchanged | Implemented | `diff-server.patch` lines 1144–1146: the hunk ends with `conformanceChecks` as unchanged context; `server/src/db/schema/eval.ts:167` and `:177` still define both tables; only their line numbers moved (patch lines 120–123 docs). No `+`/`-` line touches either table. |
| S-1.1 | files: constants, types, overlap, matching, scoring, test | Implemented | In `diff-stat.txt`. |
| S-1.2 | verify: UT evals-scoring | Implemented | SU AC-35..AC-40 pass. |
| S-2.1 | files: metrics.ts, run-status.ts | Implemented | In `diff-stat.txt`. |
| S-2.2 | verify: AC-41..44, 48, 49, NFR-05 | Implemented | SU tests pass. |
| S-3.1 | files: both contracts, barrels, copy tests | Implemented | In `diff-stat.txt`. |
| S-3.2 | verify: UT, CT, diff empty, reviewer-core typecheck | Implemented | SU AC-76; `core-typecheck` exit 0; CU. |
| S-4.1 | files: errors.ts, error-status.ts, domain/errors.ts, test | Implemented | In `diff-stat.txt`. |
| S-4.2 | verify: UT evals-errors, typecheck | Implemented | SU pass; `server-typecheck` exit 0. |
| S-5.1 | files and two-pass migrations 0016/0017 | Implemented | 0016: two `DROP TABLE ... CASCADE`; 0017: only `CREATE TABLE` and indexes (lines 1–103). |
| S-5.2 | verify: IT migration, `drizzle-kit generate` "No schema changes" | Implemented | SI migration tests pass; DK: "No schema changes, nothing to migrate". |
| S-6.1 | files: case, expectations, proposal, versions, test | Implemented | In `diff-stat.txt`. |
| S-6.2 | verify: UT case-rules | Implemented | SU AC-19, 23, 29, 91. |
| S-7.1 | files: ports.ts, inspector, hasher, test | Implemented | In `diff-stat.txt`. |
| S-7.2 | verify: UT diff-inspector | Implemented | SU AC-07, AC-08. |
| S-8.1 | files: reviews facade, diff-loader, helpers, finding-for-eval, reader, test | Implemented | In `diff-stat.txt`. |
| S-8.2 | verify: UT reviews-diff-source, reviews-helpers | Implemented | SU exit 0. |
| S-9.1 | files: prepare-from-finding, case-from-finding, manage-cases, fakes, test | Implemented | In `diff-stat.txt`. |
| S-9.2 | verify: UT evals-cases incl. NFR-01 | Implemented | SU pass. |
| S-10.1 | files: provider, counting-transport, model-keys, timer, helper, test | Implemented | In `diff-stat.txt`. |
| S-10.2 | verify: UT transport | Implemented | VL: 148 tests pass. |
| S-11.1 | files: engine, test | Implemented | In `diff-stat.txt`. |
| S-11.2 | verify: UT engine | Implemented | SU pass. |
| S-12.1 | files: start-eval-run, ports, snapshot test | Implemented | In `diff-stat.txt`. |
| S-12.2 | verify: UT run-snapshot | Implemented | SU AC-24..34, 92. |
| S-13.1 | files: eval-runner, recover, failures test, package.json, guard test | Implemented | In `diff-stat.txt`; `server/package.json:17`. |
| S-13.2 | verify incl. exact command with keys unset, unreachable DB | Implemented | SU pass; OFF (05e937d, no Docker, DB, network, keys, empty HOME) exit 0. |
| S-14.1 | files: Drizzle adapters, mapper, store error, IT | Implemented | In `diff-stat.txt`. |
| S-14.2 | verify: IT evals-store | Implemented | SI pass. |
| S-15.1 | files: comparison, config-diff, line-diff, test | Implemented | In `diff-stat.txt`. |
| S-15.2 | verify: UT evals-comparison | Implemented | SU AC-56..62. |
| S-16.1 | files: read use cases, case-status, read-model, test | Implemented | In `diff-stat.txt`. |
| S-16.2 | verify: UT evals-reads | Implemented | SU AC-63, 65..68. |
| S-17.1 | files and wiring: routes, schemas, dto, index, composition, dto test | Implemented | `routes.ts:139-173`; `diff-stat.txt`. |
| S-17.2 | verify: UT dto, routes-smoke, typecheck, arch:check, check-layers | Implemented | SU pass; typecheck, arch-check, check-layers exit 0. |
| S-17.3 | "in `app.ts` a second `try` beside the review reaper that awaits `recoverInterruptedRuns()` before the server listens" | Partial | `app.ts:98-109`: recovery is in an `onListen` hook, after listen, not awaited by `listen`. Deliberate (F6): a second start that dies on EADDRINUSE would otherwise close a live run; cost: G7, a start right after boot can get `eval_run_in_progress` for an orphan. It exists and is wired, but not before listen as written. |
| S-18.1 | files: harness, routes IT | Implemented | In `diff-stat.txt`. |
| S-18.2 | verify: IT evals-routes | Implemented | SI, VL (18 tests). |
| S-19.1 | files: runs IT | Implemented | In `diff-stat.txt`. |
| S-19.2 | verify: IT evals-runs | Implemented | SI pass. |
| S-20.1 | files: hooks, format, tests, eval.json, render.tsx | Implemented | In `diff-stat.txt`. |
| S-20.2 | verify: CT hooks, format | Implemented | CU pass. |
| S-21.1 | files: components/eval-case, diff-viewer index | Implemented | In `diff-stat.txt`. |
| S-21.2 | verify: CT eval-case | Implemented | CU pass. |
| S-22.1 | files: EvalCaseAction, FindingCard, panel, accordion, DiffTab, tests | Implemented | In `diff-stat.txt`. |
| S-22.2 | verify: CT pulls/[number] | Implemented | CU AC-01, 02, 13, 93. |
| S-23.1 | files: eval-runs, run page, RunDetail, CaseResult | Implemented | In `diff-stat.txt`. |
| S-23.2 | verify: CT eval-runs, eval/runs | Implemented | CU pass. |
| S-24.1 | files: eval-compare, helpers | Implemented | In `diff-stat.txt`. |
| S-24.2 | verify: CT eval-compare | Implemented | CU AC-56..62. |
| S-25.1 | files: EvalsTab, CaseList, constants, AgentEditor, AgentsLayout | Implemented | In `diff-stat.txt`. |
| S-25.2 | verify: CT src/app/agents | Implemented | CU pass. |
| S-26.1 | files: nav.ts, eval page, EvalDashboard | Implemented | In `diff-stat.txt`. |
| S-26.2 | verify: CT eval; `rg "SKILLS LAB" e2e/specs` → none | Implemented | CU AC-71; Grep "SKILLS LAB" in `e2e/specs`: 0 matches. |
| S-27.1 | files: EvalsTab, EvalTiles, CaseList | Implemented | In `diff-stat.txt`. |
| S-27.2 | verify: CT tiles, rows | Implemented | CU AC-65..69, 21. |
| S-28.1 | files: `/eval/[agentId]`, AgentEvals, EvalDashboard, eval-delta | Implemented | In `diff-stat.txt`. |
| S-28.2 | verify: CT eval, eval-delta | Implemented | CU AC-72..74. |
| S-29.1 | files: flow json, e2e README, how-e2e-works | Implemented | In `diff-stat.txt`. |
| S-29.2 | verify: e2e typecheck; `E2E_ONLY=11` pass | Implemented | `e2e-typecheck` exit 0; `e2e-11` exit 0. |
| S-30.1 | files: contracts, manual-case, manage-cases, inspector, routes, tests | Implemented | In `diff-stat.txt`; `routes.ts:90-105`. |
| S-30.2 | verify: UT manual-case, copies | Implemented | SU AC-81..83. |
| S-31.1 | files: CaseDialog, CaseForm, hooks, eval.json, EvalsTab | Implemented | In `diff-stat.txt`. |
| S-31.2 | verify: CT eval-case, agents | Implemented | CU AC-96, 81..83. |
| S-32.1 | files: TrendChart, DropBanner, trend-geometry, eval-delta | Implemented | In `diff-stat.txt`. |
| S-32.2 | verify: CT eval, eval-delta | Implemented | CU AC-84..87. |
| S-33.1 | files: contracts, compare-runs, dto, promote.ts, tests | Implemented | In `diff-stat.txt`. |
| S-33.2 | verify: UT comparison/copies, IT promote | Implemented | SU AC-88, SI promote IT. |
| S-34.1 | files: CompareDialog, PromoteConfirm, eval.json | Implemented | In `diff-stat.txt`; PromoteConfirm changed again in 2f9cfc5. |
| S-34.2 | verify: CT eval-compare | Implemented | CU AC-88 PromoteConfirm tests (1098 pass on 2f9cfc5). |
| S-35.1 | files: package.json, guard test | Implemented | `package.json:17`. |
| S-35.2 | verify: exit 0 with Docker and, without Docker, suites skipped | Implemented | VL exit 0 with Docker; OFF: both IT files "skipped", exit 0. |
| S-36.1 | files: `verify-l06-extra.mjs`, package.json, guard test | Implemented | `package.json:17` ends `&& node scripts/verify-l06-extra.mjs`. |
| S-36.2 | verify: `ok` line per check; `SPEC_PATH`, `EVALS_DIR` negatives | Implemented | VL lines 64–66; OFF lines 22–24; SU `AC-95:`. |
| S-37.1 | files: docs, READMEs, TESTING.md | Implemented | In `diff-stat.txt`. |
| S-37.2 | verify: `rg` matches | Implemented | Grep counts: TESTING.md 2, eval-pipeline.md 10, server/README.md 4. |
| T-1 | server group commands | Implemented | typecheck, unit, arch-check, check-layers exit 0. |
| T-2 | client group commands | Implemented | typecheck, unit, build exit 0, also on 2f9cfc5. |
| T-3 | `verify:l06` mandatory suites | Implemented | VL and OFF exit 0. |
| T-4 | mandatory integration suites | Implemented | SI: 28 files, 282 passed. |
| T-5 | e2e flow 11 | Implemented | `e2e-11` exit 0. |
| T-6 | full `./scripts/e2e.sh` at end of run | Missing | "Other e2e flows were not run: a flow on PR #482 can call a paid model." Deliberate; the plan asks for the full run. Verdict stays Missing. |
| T-7 | browser checks B1–B8 | Implemented | R: one row per id, 22 of 22 PASS at 05e937d (B1 AC-01/03/04, B2 AC-05/17/18/20, B3 AC-53/54, B4 AC-28/41/44/55, B5 AC-57/61, B6 AC-71, B7 AC-93/NFR-06, B8 AC-81/84/85). Screenshots beside notes.md. |
| T-8 | no real key in tests | Implemented | SU transport tests; OFF no keys; R 0 real requests. |

### Traceability (AC → step → test → commit)
| AC/NFR | steps | test or check | commit | verdict |
|---|---|---|---|---|
| AC-01 | 22 | EvalCaseAction/FindingsPanel/DiffTab tests; R | 9076e87 | Implemented |
| AC-02 | 22 | EvalCaseAction.test.tsx | 9076e87 | Implemented |
| AC-03 | 9, 17, 18, 21, 22 | evals-cases.test.ts, evals-routes.it.test.ts; R | ebe0a91, bce541b, b4a8f9c, d2f2df3, 9076e87 | Implemented |
| AC-04 | 6, 9, 25 | evals-cases.test.ts; R | 023eedf, ebe0a91, a508178 | Implemented |
| AC-05 | 6, 9, 21, 25 | evals-cases.test.ts, CasePreviewDialog.test.tsx; R | 023eedf, ebe0a91, d2f2df3 | Implemented |
| AC-06 | 9, 21 | CasePreviewDialog.test.tsx | ebe0a91, d2f2df3 | Implemented |
| AC-07 | 7, 8, 9 | evals-diff-inspector.test.ts, reviews-diff-source.test.ts | 023eedf, ebe0a91 | Implemented |
| AC-08 | 4, 7, 9 | evals-diff-inspector.test.ts, evals-cases.test.ts | fe7eaf9, 023eedf, ebe0a91 | Implemented |
| AC-09 | 4, 9 | evals-cases.test.ts | fe7eaf9, ebe0a91 | Implemented |
| AC-10 | 4, 6, 9 | evals-cases.test.ts | fe7eaf9, 023eedf, ebe0a91 | Implemented |
| AC-12 | 4, 5, 9, 14, 18 | evals-migration/store/routes IT | 5e1d24b, 7cf97d3, b4a8f9c | Implemented |
| AC-13 | 9, 22 | EvalCaseAction.test.tsx | 9076e87 | Implemented |
| AC-14 | 14, 18 | evals-routes.it.test.ts | 7cf97d3, b4a8f9c | Implemented |
| AC-16 | 21 | CasePreviewDialog.test.tsx | d2f2df3, 60870a4 | Implemented |
| AC-17 | 9, 17, 21, 25 | CaseDialog.test.tsx; R | d2f2df3, a508178 | Implemented |
| AC-18 | 9, 21 | evals-cases.test.ts, CaseDialog.test.tsx; R | ebe0a91, d2f2df3 | Implemented |
| AC-19 | 6, 7, 9, 21 | evals-case-rules.test.ts, ExpectationFields.test.tsx | 023eedf, d2f2df3 | Implemented |
| AC-20 | 9, 21, 25 | evals-cases.test.ts, EvalsTab.test.tsx; R | ebe0a91, a508178 | Implemented |
| AC-21 | 5, 14, 18, 21, 27 | evals-routes.it.test.ts, CaseDialog.test.tsx | 7cf97d3, b4a8f9c, 445b5b8 | Implemented |
| AC-22 | 5, 14, 18 | evals-migration.it.test.ts, evals-routes.it.test.ts | 5e1d24b, b4a8f9c | Implemented |
| AC-23 | 6 | evals-case-rules.test.ts | 023eedf | Implemented |
| AC-24 | 12, 17, 19 | evals-runs.it.test.ts | 4878e23, bce541b, 1a5105e | Implemented |
| AC-25 | 12, 17, 27 | evals-run-snapshot.test.ts | 4878e23, 445b5b8 | Implemented |
| AC-26 | 12, 13, 14 | evals-run-snapshot.test.ts, evals-store.it.test.ts | 4878e23, 7cf97d3 | Implemented |
| AC-27 | 13 | evals-run-snapshot.test.ts | ff28f1f | Implemented |
| AC-28 | 3, 14, 17, 19, 23 | evals-runs.it.test.ts, RunDetail.test.tsx; R | fe7eaf9, 1a5105e, 9b75f6e | Implemented |
| AC-29 | 6, 12 | evals-case-rules.test.ts, evals-run-snapshot.test.ts | 023eedf, 4878e23 | Implemented |
| AC-30 | 8, 11, 13, 19 | evals-engine.test.ts, evals-runs.it.test.ts | 97b4787, 1a5105e | Implemented |
| AC-31 | 4, 5, 12, 14, 19 | evals-migration.it.test.ts, evals-runs.it.test.ts | 5e1d24b, 1a5105e | Implemented |
| AC-32 | 4, 12 | evals-run-snapshot.test.ts | 4878e23 | Implemented |
| AC-33 | 4, 12 | evals-run-snapshot.test.ts | 4878e23 | Implemented |
| AC-34 | 12 | evals-run-snapshot.test.ts | 4878e23 | Implemented |
| AC-35 | 1, 13 | evals-scoring.test.ts, evals-run-snapshot.test.ts | 721f10e, ff28f1f | Implemented |
| AC-36 | 1 | evals-scoring.test.ts | 721f10e | Implemented |
| AC-37 | 1 | evals-scoring.test.ts | 721f10e | Implemented |
| AC-38 | 1 | evals-scoring.test.ts | 721f10e | Implemented |
| AC-39 | 1 | evals-scoring.test.ts | 721f10e | Implemented |
| AC-40 | 1 | evals-scoring.test.ts | 721f10e | Implemented |
| AC-41 | 1, 2, 23 | evals-scoring.test.ts, CaseResult.test.tsx; R | 721f10e, 9b75f6e | Implemented |
| AC-42 | 2 | evals-scoring.test.ts | 721f10e | Implemented |
| AC-43 | 2, 20, 23 | evals-scoring.test.ts, eval-format.test.ts | 721f10e, f94a5e3 | Implemented |
| AC-44 | 2, 11, 23 | evals-scoring/engine tests, RunDetail.test.tsx; R | 721f10e, 97b4787, 9b75f6e | Implemented |
| AC-45 | 23 | RunDetail.test.tsx | 9b75f6e | Implemented |
| AC-46 | 10, 11, 13 | transport, engine, failures tests | 21d3d04, 97b4787, ff28f1f, 812f27e | Implemented |
| AC-47 | 11, 13, 20, 23 | engine, failures, CaseResult tests | 97b4787, ff28f1f, 9b75f6e | Implemented |
| AC-48 | 2, 13, 23 | scoring, failures, RunDetail tests | 721f10e, ff28f1f, 9b75f6e | Implemented |
| AC-49 | 2, 13, 20, 23 | scoring, failures, RunDetail tests | 721f10e, ff28f1f, 98a4a35 | Implemented |
| AC-50 | 13, 14, 17, 19 | failures, store IT, runs IT | ff28f1f, 7cf97d3, bce541b, 1a5105e, 812f27e | Implemented |
| AC-51 | 4, 10, 12, 20, 23 | transport, run-snapshot, StartRunDialog tests | fe7eaf9, 21d3d04, 4878e23, 9b75f6e | Implemented |
| AC-52 | 13 | evals-run-failures.test.ts | ff28f1f | Implemented |
| AC-53 | 17, 20, 23, 25, 26, 28 | evals.test.tsx, RunDetail, EvalsTab, EvalDashboard, AgentEvals; R | f94a5e3, 9b75f6e, a508178, e0c86c6, 17f3722 | Implemented |
| AC-54 | 16, 17, 19, 23, 25 | evals-runs.it.test.ts, RunTable.test.tsx; R | 1a5105e, 9b75f6e, 5cd8790 | Implemented |
| AC-55 | 16, 17, 23 | RunDetail.test.tsx; R | c404468, 9b75f6e | Implemented |
| AC-56 | 15, 24, 25, 28 | evals-comparison, helpers.test.ts, CompareDialog | c404468, 8ecac35 | Implemented |
| AC-57 | 15, 16, 24 | evals-comparison, CompareDialog; R | c404468, 8ecac35 | Implemented |
| AC-58 | 15, 24 | evals-comparison, CompareDialog | c404468, 8ecac35 | Implemented |
| AC-59 | 15, 24 | evals-comparison, CompareDialog | c404468, 8ecac35 | Implemented |
| AC-60 | 15, 24 | evals-comparison, CompareDialog | c404468, 8ecac35 | Implemented |
| AC-61 | 15, 24 | evals-comparison, CompareDialog; R | c404468, 8ecac35 | Implemented |
| AC-62 | 15, 24 | evals-comparison, CompareDialog | c404468, 8ecac35, 60870a4 | Implemented |
| AC-63 | 4, 16, 17 | evals-reads.test.ts | fe7eaf9, c404468, bce541b | Implemented |
| AC-64 | 25, 29 | AgentsLayout.test.tsx, helpers.test.ts, e2e flow 11 | a508178, 1ae0c40 | Implemented |
| AC-65 | 16, 27 | evals-reads.test.ts, EvalsTab.test.tsx | c404468, 445b5b8 | Implemented |
| AC-66 | 16, 27 | evals-reads.test.ts, EvalsTab.test.tsx | c404468, 445b5b8 | Implemented |
| AC-67 | 16, 27 | evals-reads.test.ts, EvalsTab.test.tsx | c404468, 445b5b8 | Implemented |
| AC-68 | 16, 27 | evals-reads.test.ts, EvalsTab.test.tsx | c404468, 445b5b8 | Implemented |
| AC-69 | 27 | EvalsTab.test.tsx | 445b5b8 | Implemented |
| AC-70 | 23, 25 | StartRunDialog.test.tsx, EvalsTab.test.tsx | 9b75f6e, a508178 | Implemented |
| AC-71 | 16, 17, 19, 26, 29 | evals-runs.it.test.ts, EvalDashboard.test.tsx, e2e flow 11; R | 1a5105e, e0c86c6, 1ae0c40 | Implemented |
| AC-72 | 16, 17, 28 | evals-reads.test.ts, EvalDashboard.test.tsx | c404468, 17f3722 | Implemented |
| AC-73 | 16, 28 | eval-delta.test.ts, AgentEvals.test.tsx | 17f3722 | Implemented |
| AC-74 | 23, 24, 25, 26, 28, 29 | tests per screen, e2e flow 11 | 9b75f6e, 8ecac35, a508178, e0c86c6, 17f3722, 1ae0c40 | Implemented |
| AC-75 | 13, 37 | `pnpm verify:l06` exit 0 (VL, OFF) | ff28f1f, d039031 | Implemented |
| AC-76 | 3 | shared-evals-copies.test.ts, agent-evals-contract.test.ts | fe7eaf9 | Implemented |
| AC-77 | 13 | evals-verify-l06.test.ts; OFF | ff28f1f | Implemented |
| AC-78 | 5 | evals-migration.it.test.ts | 5e1d24b | Implemented |
| AC-79 | 37 | manual checklist; no dataset in the pack | d039031 (checklist only) | Not verifiable |
| AC-80 | 37 | manual checklist; no runs in the pack | d039031 (checklist only) | Not verifiable |
| AC-81 | 30, 31 | evals-manual-case.test.ts, CaseForm tests; R | 2e2183f, 602368e | Implemented |
| AC-82 | 30, 31 | evals-manual-case.test.ts | 2e2183f, eafcfe1 | Implemented |
| AC-83 | 30, 31 | evals-manual-case.test.ts | 2e2183f | Implemented |
| AC-84 | 32 | TrendChart.test.tsx; R | 5e6128f | Implemented |
| AC-85 | 32 | TrendChart.test.tsx; R | 5e6128f, 6162238 | Implemented |
| AC-86 | 32 | TrendChart.test.tsx | 5e6128f | Implemented |
| AC-87 | 32 | eval-delta.test.ts, DropBanner.test.tsx | 5e6128f, 71473ad | Implemented |
| AC-88 | 33, 34 | evals-comparison, evals-promote.it.test.ts, PromoteConfirm.test.tsx | e12b669, 792ec3d, 86c84ad, 2f9cfc5 | Implemented |
| AC-89 | 35 | commands of step 35 (VL with Docker, OFF without) | b684da3 | Implemented |
| AC-90 | 8, 9, 21 | evals-cases.test.ts, CasePreviewDialog.test.tsx | ebe0a91, d2f2df3 | Implemented |
| AC-91 | 6, 9 | evals-case-rules.test.ts, evals-cases.test.ts | 023eedf, ebe0a91 | Implemented |
| AC-92 | 12, 17 | evals-run-snapshot.test.ts | 4878e23 | Implemented |
| AC-93 | 21, 22, 24, 31, 34 | dialog tests; R | d2f2df3, 9076e87, d3b28a3 | Implemented |
| AC-94 | 21, 23, 24, 32 | FrozenDiff, RunStatus, CompareDialog tests | d2f2df3, 9b75f6e, 8ecac35 | Implemented |
| AC-95 | 36 | commands of step 36 (VL lines 64–66, OFF) | b684da3 | Implemented |
| AC-96 | 31 | CaseDialog.test.tsx | 602368e | Implemented |
| NFR-01 | 9, 10, 13, 18 | evals-model-transport.test.ts, evals-routes.it.test.ts | 21d3d04, 812f27e | Implemented |
| NFR-02 | 10, 11 | evals-model-transport.test.ts | 21d3d04 | Implemented |
| NFR-03 | 10, 11, 13 | transport, engine, failures tests | 21d3d04, 97b4787, ff28f1f | Implemented |
| NFR-05 | 2, 10, 13, 20 | scoring, transport, eval-format tests | 721f10e, 21d3d04, f94a5e3 | Implemented |
| NFR-06 | 11, 21, 23 | engine, FrozenDiff, CaseResult tests; R | 97b4787, d2f2df3, 9b75f6e | Implemented |
| NFR-07 | 17, 18, 30 | evals-routes.it.test.ts | bce541b, b4a8f9c | Implemented |
| NFR-08 | 13, 14, 19 | failures, store IT, runs IT | ff28f1f, 7cf97d3, 1a5105e | Implemented |

### Open rows
- AC-79 — verdict Not verifiable: delivered by hand with paid runs in a later stage (expected open); no dataset in the pack.
- AC-80 — verdict Not verifiable: same; no sensitivity runs in the pack.
- C-7 — Not verifiable: who committed and who migrated the dev database is only a claim in Addendum 2, with no output.
- O-1 (reviewer-core changed), S-17.3 (recovery after listen), T-6 (full e2e not run) — Missing, Partial, Missing; each deliberate, reasons in the rows.
- All AC/NFR rows have a step, a test or check and a commit; none is open for that reason.

### Unplanned changes
- `.claude/hooks/push-test-gate.mjs`, `push-test-gate.test.mjs`, `.claude/hooks/README.md`, `.claude/settings.json` — added/changed (push hook, a requirement of the assignment; 6ffc49c, 3b62e1c, 2c07784)
- `reviewer-core/src/grounding.ts`, `reviewer-core/src/index.ts`, `reviewer-core/test/grounding.test.ts` — changed (review findings F1, F3, G1; breaks O-1)
- `server/src/modules/agents/{repository,routes,service}.ts`, `server/test/agents-update-version.it.test.ts` — changed/added (optional `expected_version` on PUT /agents/:id, F11, G4)
- `server/test/project-context.it.test.ts` — changed (flaky NFR-03 test, F9)
- `server/src/modules/evals/http/routes.ts` — a `rateLimit` option on the start route (`routes.ts:143`)
- `server/test/evals-routes.test.ts`, `server/test/evals-read-model.it.test.ts` — added (extra suites)
- `client/src/lib/{eval-focus,eval-toast}.ts` and tests, `providers.tsx` (+test), `format.ts` (+test), `hooks/agents.ts`, `hooks/agents-eval-compare.test.tsx` — added/changed (browser-check defects, review fixes)
- `client/src/components/anchored-popover/*`, `components/app-shell/helpers.test.ts` — changed (tooltip clipping)
- `client/src/components/eval-case/{DiscardGuard,LatestResult,dialog.tsx,rejection.test.tsx}`, `eval-compare/RunHistory`, `eval-runs/{MetricTile,NewerFullNote,RunMetricTiles}`, `EvalsTab/_components/DeleteCaseDialog` — added (split out of planned components)
- `client/src/test/{eval-run-fixture.ts,eval-metrics-parity.test.tsx}` — added (test support)
- `client/insights.md`, `server/insights.md` — changed (lessons; 05e937d, 18afc31, 309f222)
- fix(evals) commits 812f27e, 86c84ad, eafcfe1, 6162238, 98a4a35, 60870a4, d3b28a3, 71473ad, 5cd8790, bbbc7f0, and 2f9cfc5 (PromoteConfirm, H1) — no plan step; reason: review findings and browser-check defects (`fixes.md` rounds 1–3)
- `evals/` (commit 8b8fafc and the working tree) — changed by a parallel session; out of scope, not judged

### Claims not backed by evidence
- evidence.md Addendum 2: "The migration was applied to the dev database by the user-approved dispatcher session with a dump beforehand" — not shown (C-7).
- evidence.md Addendum 2: "H1's fix was not looked at in a browser" — consistent: AC-88 rests on component tests for the 409 retry.
- evidence.md: "Type check of the eval tests with a temporary tsconfig: 0 errors" — not shown (no output in the pack; tests are outside `pnpm typecheck`).
- evidence.md: "Review results: architecture pass, security pass, correctness no open defects" — not shown beyond `fixes.md`, which lists G6–G8 and H2, H3 as accepted and F16 as a follow-up.
- R notes "no errors or warnings on any page" — not shown as output; screenshots and notes are a local, uncommitted source.

### Missing inputs
- Dataset and the three sensitivity runs — AC-79, AC-80
- Dev database migration record and who committed — C-7
- Full e2e run (`./scripts/e2e.sh`) — T-6 (deliberately not run)
