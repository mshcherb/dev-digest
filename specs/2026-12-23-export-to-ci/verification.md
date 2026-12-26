## Plan Verification: Export to CI (SPEC-05, plan.md, HEAD 09da434)
Status: incomplete
Items: 187; rows: 187
Stage M update: AC-43, AC-61 and S-35 re-judged on HEAD c2d8fd8 (merge of feature A 3c394c3 + G8) with `evidence/M/exit-codes.txt`; all other rows are as judged on HEAD 09da434. S-32 re-judged afterwards on HEAD ef54387 plus `CiRunFilters.test.tsx` (committed in cbbadab) (`exit-codes.txt:51-61`): now Implemented, so no row is Partial or Missing and the status moved from `gaps` to `incomplete` (Not verifiable rows remain). S-35 became Implemented after the browser and git evidence arrived (`exit-codes.txt:27-48`).
Stage G update (2026-12-26): AC-72..AC-76 re-judged with the pack `docs/homework/hw7/evidence/G/` (all five now Implemented); manual parts of AC-12 and AC-91 recorded as observed (verdicts unchanged). AC-08: guard changed by PR https://github.com/mshcherb/dev-digest/pull/22 (merge 520b7965), see the AC-08 row. Status stays `incomplete` because other Not verifiable rows remain (S-16, O-6, C-8, C-11, C-12, T-6, T-7, T-9). The item count is unchanged.
### Matrix
Evidence legend (all from `.claude/agent-runs/2026-12-23-export-to-ci/evidence-3/`, pack base cbcf46b, HEAD 09da434, `git status` clean):
- UNIT = `server_unit.log`, exit 0, 95 files / 1586 tests passed (no `.it`). IT = `server_integration.log`, exit 0, 37 files / 406 tests (ci-export.it 21, ci-ingest.it 40, ci-ingest-store.it 12, ci-installations.it 13, ci-runs-read.it 12, ci-scope.it 5, ci-merged-at-migration.it 4).
- CLI = `client_unit.log`, exit 0, 161 files / 1321 tests. RUN = `extra/runner-test.log`, exit 0, 59 tests (per `extra/summary.md`; typecheck and build exit 0).
- TC = `server_typecheck.log` / `client_typecheck.log` exit 0. ARCH = `server_arch-check.log` exit 0 (0 errors). LAY = `server_check-layers.log` exit 0. Test paths: `s:` server/test, `r:` agent-runner/src, `c:` client/src.
- Granularity: spec ACs and NFRs get one row each. Plan steps get one row per step (files, actions and verify checked together). Scope, constraint, module and test-plan statements are grouped into one row per statement. A step row is `Implemented` only when every file, action and verify check of that step holds.
- The tests are not in the AC rows' evidence as "reading shows it works". Every test cited was in a run with exit 0 whose file set includes it.

| id | item (quote) | verdict | evidence |
|---|---|---|---|
| AC-01 | manifest file with snapshot fields, passes `AgentManifest` | Implemented | s:ci-generate-files.test.ts:14,31; s:ci-contracts.test.ts:193; r:manifest.test.ts:82,109 (runner loader read-back); UNIT, RUN exit 0 |
| AC-02 | slug derivation | Implemented | s:ci-slug.test.ts:14-38; s:ci-generate-files.test.ts:36; UNIT |
| AC-03 | one skill file per skill, distinct names | Implemented | s:ci-generate-files.test.ts:49 ("Auth"/"auth!"); s:ci-slug.test.ts:46-73; UNIT |
| AC-04 | empty `memory.jsonl`, Preview note | Implemented | s:ci-generate-files.test.ts:70; c:ExportWizard.test.tsx:258, PreviewStep.test.tsx:74; UNIT, CLI. Browser check not in pack |
| AC-05 | runner build output under `.devdigest/runner/`, never committed | Implemented | s:ci-runner-bundle.test.ts:20-43; s:ci-export.it.test.ts:113 (IT); agent-runner/dist exists after build (Glob) and `git status` is clean, so it is ignored (`agent-runner/.gitignore:2 dist/`); no `agent-runner/dist` in diff stat |
| AC-90 | missing build → 409 `ci_runner_bundle_missing` + message | Implemented | `fs-runner-bundle.ts:8` message text; s:ci-error-codes.test.ts:7; s:ci-runner-bundle.test.ts:51-67; s:ci-export.it.test.ts:136; UNIT, IT |
| AC-06 | non-OpenRouter refused 400; wizard message, Continue disabled | Implemented | s:ci-error-codes.test.ts:12; s:ci-export.it.test.ts:152; c:ExportWizard.test.tsx:174, TargetStep.test.tsx:64; IT, CLI |
| AC-07 | workflow name, `pull_request` types, permissions | Implemented | s:ci-workflow.test.ts:47,55,70; s:ci-workflow-rules.test.ts:28,79-105 (all 7 trigger subsets); UNIT |
| AC-08 | fork guard, forbidden triggers absent | Implemented | Stage G note (2026-12-26): the earlier evidence (s:ci-workflow.test.ts:76,82; s:ci-workflow-rules.test.ts:62-131; `workflow-rules.ts:259`; UNIT on HEAD 09da434) was for the old guard `head.repo.fork == false`. PR https://github.com/mshcherb/dev-digest/pull/22 (merge 520b7965) changed it to `head.repo.full_name == github.repository`, because the demo repo is itself a fork and the old guard skipped every PR (`timeline.md` 16:42; export PR run 51969667270 skipped). The spec was updated by PR #22 (`spec.md:134-140`). Current code read: `constants.ts:68` `FORK_GATE_CONDITION = 'github.event.pull_request.head.repo.full_name == github.repository'`; `workflow.ts:119` emits it; `workflow-rules.ts:190,221` enforces it; s:ci-workflow.test.ts:81 and s:ci-workflow-rules.test.ts:131 (old condition gives `fork_guard`). Live: `export-pr-review.md` (workflow L24 holds the new condition, no forbidden trigger, L3-5); same-repo PR #23 ran the job (`run1-runner-step.log`). No unit run of the post-PR-#22 tests is in this pack (the last UNIT run was on 09da434), so the new-guard unit tests are read, not run. The verdict is carried from the earlier pass (not re-run) |
| AC-09 | actions pinned by full SHA (3 SHAs, no `archive:false`) | Implemented | `constants.ts:75,80,85` hold the three SHAs of the spec; s:ci-workflow.test.ts:97-118; s:ci-workflow-rules.test.ts:160,167; UNIT. Tag-vs-SHA check not done (see S-25) |
| AC-10 | runner and config from base commit | Implemented | s:ci-workflow.test.ts:126; s:ci-workflow-rules.test.ts:194,199; `workflow-rules.ts:132-142` restore-before-run rule; UNIT |
| AC-91 | base without runner → notice, skip | Implemented | s:ci-workflow.test.ts:137; UNIT. Manual part (observed, stage G; verdict basis unchanged): export PR's own run 51972669703 ended success with notice "DevDigest is not installed on the base branch yet: merge the setup PR first", runner step skipped, 0 artifacts (`timeline.md` 17:08; `export-pr-review.md` checklist last row). The raw annotation output is not in the pack, only the record |
| AC-11 | secret/env wiring, `if: always()` upload | Implemented | s:ci-workflow.test.ts:147-173; s:ci-workflow-rules.test.ts:174-222; `workflow-rules.ts:151-156`; UNIT |
| AC-12 | job id/name, timeout, concurrency | Implemented | s:ci-workflow.test.ts:181,187; s:ci-workflow-rules.test.ts:228-255; UNIT. Manual part (observed, stage G; verdict basis unchanged): check-run name `DevDigest Review`, app github-actions, no commit statuses (`timeline.md` 17:18); `pr23-blocked.json` check `name":"DevDigest Review"`; `ruleset-on.json` required context `DevDigest Review`, integration 15368; `pr23-merge-blocked.png` shows "DevDigest Review / DevDigest Review (pull_request)" as Required |
| AC-83 | no event expression in `run:` | Implemented | s:ci-workflow.test.ts:195,204; s:ci-workflow-rules.test.ts:266-363; `workflow-rules.ts:158-165` rejects every `${{` in `run:`; UNIT |
| AC-13 | "Export to CI" modal, stepper, Back/Continue/Install | Implemented | c:ExportWizard.test.tsx:129,142; c:CiTab.test.tsx:180 (Add to CI opens it); CLI. Browser stepper check not in pack |
| AC-14 | one GitHub Actions card, repo picker, active repo preselected | Implemented | c:ExportWizard.test.tsx:150,161; TargetStep.test.tsx:40,51; s:ci-routes-smoke.test.ts:26 (target 400); `routes.ts` repo lookup; UNIT, CLI |
| AC-92 | no repository → empty Target state | Implemented | c:ExportWizard.test.tsx:167; TargetStep.test.tsx:58; CLI |
| AC-15 | replacement notice, confirm gate | Implemented | c:TargetStep.test.tsx:69; ExportWizard.test.tsx:180,189; helpers.test.ts:188-210; s:ci-installation-rules.test.ts:35,40; s:ci-export.test.ts:114; `export-ci.ts:77-81`; s:ci-export.it.test.ts:325; UNIT, IT, CLI |
| AC-16 | Preview: Generating…, tree, read-only, editable workflow, runner sizes | Implemented | c:ExportWizard.test.tsx:218,236,249; PreviewStep.test.tsx:33,46,54; CLI. Browser tree check not in pack |
| AC-93 | Preview error with Retry | Implemented | c:ExportWizard.test.tsx:264; PreviewStep.test.tsx:38; CLI |
| AC-17 | workflow rules in UI and server (422 `ci_workflow_invalid`) | Implemented | s:ci-workflow-rules.test.ts (one case per rule, :40-400); s:ci-export.it.test.ts:355,370 (UI bypassed); s:ci-routes-smoke.test.ts:35; c:ExportWizard.test.tsx:283,316, PreviewStep.test.tsx:66; `workflow-rules.ts:253-269` covers the 12 rule ids; IT, UNIT, CLI |
| AC-18 | Configure triggers, post mode, note | Implemented | c:ConfigureStep.test.tsx:27-50; helpers.test.ts:61,69; s:ci-generate-files.test.ts:109; s:ci-workflow.test.ts:64; CLI, UNIT |
| AC-19 | warning before regenerating edited workflow | Implemented | c:ConfigureStep.test.tsx:59,70; ExportWizard.test.tsx:343; helpers.test.ts:97-131; CLI |
| AC-100 | cancel keeps option and edits | Implemented | c:ExportWizard.test.tsx:367; helpers.test.ts:117; CLI |
| AC-20 | one commit on `devdigest/ci`, PR to default branch | Implemented | s:ci-export.test.ts:56,133,141; s:ci-export-gateway.test.ts:16,51; `export-ci.ts:89-97`; s:ci-export.it.test.ts:166,194; UNIT, IT |
| AC-21 | existing open PR → new commit, same PR | Implemented | s:ci-export.test.ts:94; s:ci-export-gateway.test.ts:62; s:ci-export.it.test.ts:232; IT |
| AC-96 | branch without PR → reset to base, new PR | Implemented | `export-ci.ts:96` `resetToBase: openPr === null`; s:ci-export.test.ts:87; s:github-ci-adapter.test.ts:289-308; s:ci-export.it.test.ts:245; IT |
| AC-22 | installation row with all fields | Implemented | s:ci-export.test.ts:106; s:ci-installations.it.test.ts:63,71,94; s:ci-export.it.test.ts:201; `export-ci.ts:99-109,137-143`; IT |
| AC-23 | success text, no secret UI | Implemented | c:InstallStep.test.tsx:41,51; ExportWizard.test.tsx:392; CLI |
| AC-24 | zip download, no installation, no GitHub write | Implemented | `export-ci.ts:71-74`; `routes.ts:71-72` zip reply; s:ci-export.test.ts:236,248; s:ci-export.it.test.ts:251; c:ExportWizard.test.tsx:469, api.test.ts:16-53; IT, CLI |
| AC-25 | GitHub refusal → 400 `github_permission_missing` | Implemented | s:ci-export-gateway.test.ts:70; s:ci-export.it.test.ts:270; c:ExportWizard.test.tsx:418, InstallStep.test.tsx:62; IT, CLI |
| AC-26 | token missing/unreachable → no installation, Retry | Implemented | `export-ci.ts:83-84` (errors before commit store nothing); s:ci-export.test.ts:160; s:ci-export.it.test.ts:284; c:ExportWizard.test.tsx:437; IT, CLI |
| AC-97 | commit ok, PR failed → `failed` installation, retry | Implemented | `export-ci.ts:121-135`; s:ci-export.test.ts:148,265; s:ci-export.it.test.ts:296; c:ExportWizard.test.tsx:455; IT, CLI |
| AC-27 | replacement removes other manifest; other row `replaced` on merge | Implemented | s:ci-installation-rules.test.ts:47-70; s:ci-export.test.ts:124; s:github-ci-adapter.test.ts:279; s:ci-refresh.test.ts:352,363; s:ci-ingest.it.test.ts:563; s:ci-installations.it.test.ts:204; IT |
| AC-28 | succeeded artifact v2 fields | Implemented | r:artifact.test.ts:56; r:context.test.ts:19,33; r:run.test.ts:383; r:version.test.ts:7; RUN exit 0 |
| AC-29 | failure artifact, exit 1 | Implemented | `run.ts:214-227`; r:artifact.test.ts:135,151; r:run.test.ts:337; RUN |
| AC-81 | never `APPROVE` | Implemented | `run.ts:162-166`; r:run.test.ts:431; RUN |
| AC-82 | post failure → `post_error`, exit unchanged | Implemented | `run.ts:198-203,208`; r:run.test.ts:442; r:artifact.test.ts:127; RUN |
| AC-85 | CI always single-pass | Implemented | `run.ts:145` `strategy: 'single-pass'`; r:run.test.ts:462; s:ci-manifest.test.ts:41; RUN, UNIT |
| AC-89 | missing key → no model call, failure | Implemented | `run.ts:124-126` message exact; r:run.test.ts:488; RUN |
| AC-30 | no secrets in artifact, log, post | Implemented | `index.ts:43` log through `redact`; `run.ts:199,215`; r:redact.test.ts:5-25; r:run.test.ts:513,525; r:artifact.test.ts:163; RUN. Live demo search is AC-74 |
| AC-31 | deterministic gate and exit code | Implemented | `run.ts:159-160,208`; r:run.test.ts:413; RUN |
| AC-32 | findings cap 100, text caps | Implemented | r:artifact.test.ts:95,111; s:ci-contracts.test.ts:379; RUN, UNIT |
| AC-33 | `.devdigest/` and workflow left out, notice | Implemented | `run.ts:37-38,134-135,165`; r:run.test.ts:538,561; RUN |
| AC-34 | zero or several manifests → failure with count | Implemented | r:manifest.test.ts:118; r:run.test.ts:501; RUN |
| AC-35 | refresh scope, newest 30, dedupe, 20 downloads | Implemented | s:ci-ingest-rules.test.ts:81; s:ci-refresh.test.ts:109,159,450; s:ci-ingest.it.test.ts:186,205; s:ci-installations.it.test.ts:184,242; s:github-ci-adapter.test.ts:77,124; IT, UNIT |
| AC-36 | acceptance rules | Implemented | s:ci-ingest-rules.test.ts:150,193,219; s:ci-ingest.it.test.ts:248,274 (one fixture per rule); IT |
| AC-103 | PR number must be in run's PR list | Implemented | s:ci-ingest-rules.test.ts:210; s:ci-ingest.it.test.ts:296; IT |
| AC-37 | rejected run stored failed, not downloaded again | Implemented | `ingest-rules.ts:235` "Rejected by ingest: "; s:ci-refresh.test.ts:301; s:ci-ingest.it.test.ts:307; s:ci-ingest-store.it.test.ts:261; s:ci-artifact-zip.test.ts:65; IT |
| AC-38 | digest compare | Implemented | s:ci-artifact-zip.test.ts:17,23; s:ci-ingest.it.test.ts:319; s:github-ci-adapter.test.ts:141; IT |
| AC-101 | no digest → accepted, log line | Implemented | s:ci-artifact-zip.test.ts:11; docs digest unavailable; IT |
| AC-39 | zip/JSON caps, no token on redirect | Implemented | s:ci-artifact-zip.test.ts:46,58; s:github-ci-adapter.test.ts:202; s:ci-refresh.test.ts:311; s:ci-ingest.it.test.ts:338; IT |
| AC-87 | exactly one entry `devdigest-result.json` | Implemented | s:ci-artifact-zip.test.ts:41,76; s:ci-ingest.it.test.ts:355; IT |
| AC-40 | stored CI agent run fields | Implemented | s:ci-ingest-store.it.test.ts:116,303; s:ci-ingest.it.test.ts:375; s:ci-refresh.test.ts:399; IT |
| AC-88 | job URL only from run metadata, github.com only | Implemented | `ingest-rules.ts:217-219`; s:ci-ingest-rules.test.ts:230; s:ci-ingest-store.it.test.ts:152; s:ci-ingest.it.test.ts:410; IT |
| AC-41 | review and findings for imported PRs | Implemented | s:ci-ingest-store.it.test.ts:160; s:ci-runs-read.it.test.ts:162 (attribution parse); IT |
| AC-94 | non-imported PR → counts only | Implemented | s:ci-ingest-store.it.test.ts:173,185; s:ci-ingest.it.test.ts:396; c:CiRunDetails.test.tsx:76; IT, CLI |
| AC-42 | NUL and lone surrogates dropped | Implemented | s:ci-ingest-rules.test.ts:252,257; s:ci-ingest-store.it.test.ts:198; s:ci-ingest.it.test.ts:424; IT |
| AC-43 | CI trace document; shared drawer shows sections | Implemented | Server part (unchanged from the earlier pass): trace stored and parsed by `RunTrace` (s:ci-ingest-store.it.test.ts:217; s:ci-ingest.it.test.ts:441; s:ci-runs-read.it.test.ts:208; IT; on merged HEAD 3c394c3 integration exit 0, 41 files / 443 tests). Client part (stage M update): `CiRunsTable.tsx:11,131-136` renders A's `RunTraceDrawer`; c:CiRunsTable.test.tsx:183 ("AC-43: …configuration, stats and log filled and the prompt, tool calls and raw output empty": model, provider, cost, grounding, "Prompt not recorded for CI runs", "No tool calls recorded.", log line) and :203 (failing trace request → drawer open with empty state); `client vitest run src/app/ci-runs` exit 0 (4 files, 47 tests, `exit-codes.txt:23`). Browser (`exit-codes.txt:45-46`): shared drawer shows Configuration, Stats, "Prompt not recorded for CI runs", Tool calls 0 for a CI-shaped trace |
| AC-44 | one row per (workspace, repo id, run id, attempt) | Implemented | s:ci-ingest-store.it.test.ts:244; s:ci-ingest.it.test.ts:458; s:ci-refresh.test.ts:386; s:ci-ingest-migration.it.test.ts:207,212; IT |
| AC-45 | failure without artifact → failed row | Implemented | `ingest-rules.ts:237` "No result artifact (conclusion: …)"; s:ci-ingest-rules.test.ts:127,140; s:ci-ingest.it.test.ts:479; s:ci-refresh.test.ts:251; IT |
| AC-86 | seen records | Implemented | s:ci-ingest-rules.test.ts:114,119,135; s:ci-ingest-store.it.test.ts:284; s:ci-ingest.it.test.ts:492; s:ci-refresh.test.ts:233; IT |
| AC-84 | runs listing 404 → no runs, no error | Implemented | s:ci-refresh.test.ts:204; s:ci-ingest.it.test.ts:534; s:github-ci-adapter.test.ts:210; s:github-mock-ci.test.ts:100; IT. Real GitHub answer is stage-G behaviour 1 |
| AC-46 | queued or in-progress runs ignored | Implemented | s:ci-ingest-rules.test.ts:75; s:ci-refresh.test.ts:373; s:ci-ingest.it.test.ts:510; IT |
| AC-47 | export PR state sync | Implemented | s:ci-refresh.test.ts:336; s:ci-ingest.it.test.ts:546; s:ci-installations.it.test.ts:218; IT |
| AC-48 | per-repo errors, others continue | Implemented | s:ci-refresh.test.ts:189; s:ci-ingest.it.test.ts:590; s:github-mock-ci.test.ts:78,106; IT |
| AC-49 | expired artifact → skipped + `rejects[]` reason | Implemented | `ingest-rules.ts:102` `REASON_EXPIRED = 'artifact expired'`; s:ci-refresh.test.ts:212; s:ci-ingest.it.test.ts:608; s:github-issue-once.test.ts:64; IT |
| AC-50 | link to installation merged most recently before run | Implemented | s:ci-ingest-rules.test.ts:170-186; s:ci-refresh.test.ts:321; s:ci-installations.it.test.ts:228; s:ci-merged-at-migration.it.test.ts:65-90; `schema/ci.ts:38`; IT |
| AC-51 | refresh response shape | Implemented | s:ci-ingest.it.test.ts:524; s:ci-contracts.test.ts:523; `routes.ts:95-98` response `CiRefreshResult`; IT |
| AC-102 | concurrent refresh joins running one | Implemented | s:ci-refresh.test.ts:169; s:ci-ingest.it.test.ts:630; IT |
| AC-52 | sidebar AUTOMATION → CI Runs | Implemented | `nav.ts:39-40` AUTOMATION / `ci-runs` / `/ci-runs`; `shell.json:28` label; c:nav.test.ts:6,12; c:app-shell/helpers.test.ts:21; CLI. Console check in browser not in pack |
| AC-53 | CI Runs columns, title, subtitle | Implemented | c:CiRunsTable.test.tsx:20; CiRunsView.test.tsx:84; s:ci-runs-read.it.test.ts:106,195; CLI, IT |
| AC-54 | derived status and labels | Implemented | s:ci-run-status.test.ts:17-27; s:ci-runs-read.it.test.ts:61; c:CiRunsTable.test.tsx:54; CiRunsView/helpers.test.ts:35,41; UNIT, IT, CLI |
| AC-55 | filters, `?agent=` | Implemented | c:CiRunsView.test.tsx:120,130,151; s:ci-runs-read.it.test.ts:79,100; CLI, IT |
| AC-56 | Refresh button state | Implemented | c:CiRunsView.test.tsx:165; CLI |
| AC-95 | auto-refresh every 60 s | Implemented | `helpers.ts:8` `60_000`; `useAutoRefresh.ts:12` `setInterval`; c:CiRunsView.test.tsx:196 (fake timers); CLI |
| AC-57 | per-repo refresh notices | Implemented | c:CiRunsView.test.tsx:176,188; CLI |
| AC-58 | loading skeleton | Implemented | c:CiRunsView.test.tsx:91; CLI |
| AC-98 | first-load error with Retry | Implemented | c:CiRunsView.test.tsx:96; CLI |
| AC-99 | empty state | Implemented | c:CiRunsView.test.tsx:112; CLI |
| AC-59 | run details | Implemented | c:CiRunDetails.test.tsx:48,62,71,92; s:ci-runs-read.it.test.ts:181; CLI, IT. Browser check not in pack |
| AC-60 | Job link target and rel | Implemented | c:CiRunsTable.test.tsx:77; CLI |
| AC-61 | Trace action: drawer after A, details before | Implemented | Drawer present on the branch (Glob `client/src/components/run-trace-drawer/**`: 21 files, `RunTraceDrawer.tsx`, `index.ts`). `CiRunsTable.tsx:105-107` Trace button sets the run, `:130-137` renders `<RunTraceDrawer runId agentName prNumber onClose>` with no `running`/`onStop`. c:CiRunsTable.test.tsx:128 (Trace opens drawer with `GET /runs/r9/trace`, Close removes it), :148 (no Stop run, no `/events` request), :160 (no PR number), :171 (second row loads its own trace); `client vitest run src/app/ci-runs` exit 0 (47 tests), client typecheck exit 0, full client unit exit 0 (178 files / 1420 tests), architecture + shared-imports tests exit 0 (`exit-codes.txt:22-25`). AC-59 details stay reachable through the added Details button (`CiRunsTable.tsx:108-110`, c:CiRunsTable.test.tsx:96, CiRunsView.test.tsx:255). The old details-only Trace test is gone (Grep). Browser check after the rebase ("Verify: browser") now shown: `exit-codes.txt:45-47` (drawer "Agent run · General Reviewer", "PR #42 · completed", Configuration/Stats/empty prompt, no live mode, Close works), and Details opens the run details (`:48`) |
| AC-62 | hostile text rendered as text | Implemented | c:CiRunsTable.test.tsx:86; CiTab.test.tsx:208; PreviewStep.test.tsx:59; CiRunDetails.test.tsx:84; ExportWizard.test.tsx:485; web-url.test.ts:5; CLI |
| AC-63 | PR cell link target | Implemented | c:CiRunsTable.test.tsx:63; CiRunsView/helpers.test.ts:9-26; CLI |
| AC-64 | CI tab, `?tab=ci` | Implemented | c:AgentEditor.test.tsx:70,77; AgentsLayout/helpers.test.ts:17; `agents.json:65`; CLI |
| AC-65 | CI deployment rows and badge | Implemented | c:CiTab.test.tsx:114,270; CiTab/helpers.test.ts:42,47; s:ci-installations.it.test.ts:154; CLI, IT |
| AC-66 | CI tab empty state | Implemented | c:CiTab.test.tsx:105; CLI |
| AC-67 | Fail CI on | Implemented | c:CiTab.test.tsx:152; CLI. "Persists after reload" browser check not in pack (save goes through `PUT /agents/:id`) |
| AC-68 | exported fail-on differs notice | Implemented | c:CiTab.test.tsx:173; CiTab/helpers.test.ts:53; CLI |
| AC-104 | fail-on change leaves installations unchanged | Implemented | s:ci-export.it.test.ts:379; s:ci-installations.it.test.ts:178; IT |
| AC-69 | export history and last 10 CI runs | Implemented | c:CiTab.test.tsx:136,257,287; CiTab/helpers.test.ts:37; s:ci-installations.it.test.ts:145; CLI, IT |
| AC-70 | Update CI config prefill | Implemented | c:ExportWizard.test.tsx:196; CiTab.test.tsx:186; helpers.test.ts:159,169; CLI |
| AC-71 | CI tab loading state | Implemented | c:CiTab.test.tsx:88; CLI |
| AC-105 | CI tab error with Retry | Implemented | c:CiTab.test.tsx:93; CLI |
| AC-72 | demo: review posted on test PR | Implemented | Stage G (all under `docs/homework/hw7/evidence/G/`). Same-repo test PR #23 (branch demo/ci-critical, head f6d2869a) opened after export PR #21 was merged (23f48503) and the key set (`timeline.md` 17:16-17:18). `run1-runner-step.log:13` `[agent-runner] findings=2 blockers=2 gateTriggered=true posted=github_review`; env shows `OPENROUTER_API_KEY: ***` (:5). `pr23-review-critical.png`: github-actions[bot] "Security Reviewer — Changes requested", 2 critical, inline file:line; `timeline.md` 17:18 records state CHANGES_REQUESTED (not APPROVE) and run 51974095317. Check ran: `pr23-blocked.json` check `DevDigest Review` COMPLETED. Plus r:run.test.ts:431 (never APPROVE) |
| AC-73 | demo: red required check | Implemented | `ruleset-on.json`: enforcement `active`, required_status_checks context `DevDigest Review`, integration 15368. `run1-runner-step.log:14` `##[error]Process completed with exit code 1`; `pr23-blocked.json` `mergeStateStatus":"BLOCKED"`, check `DevDigest Review` `conclusion":"FAILURE"` (attempt 2, run 51974095317); `pr23-merge-blocked.png`: check Failing, Required, Merge pull request button disabled. Critical finding with fail-on critical: `run1-devdigest-result.json` verdict request_changes, critical 2. Deviation recorded: the ruleset evidence is an API export plus the merge-box screenshot, not a screenshot of the ruleset settings page (the spec's Verify names a ruleset screenshot) |
| AC-74 | demo: no secrets in log and artifact | Implemented | `timeline.md` 17:19 and 17:25: search of the full logs of attempts 1 and 2 and both artifacts for `sk-or-`, `ghs_`, `github_pat_`, `ghp_`: no-hit. My Grep of those four patterns over all `.json` and `.log` files in `evidence/G/` (includes `run1-devdigest-result.json`, `run1-attempt2-devdigest-result.json`, `run1-runner-step.log`): no matches; the log shows `OPENROUTER_API_KEY: ***`, `GITHUB_TOKEN: ***` (`run1-runner-step.log:5-6`). Limit: only the runner step of attempt 1 is in the pack as a log, so the full-log scans rest on the recorded search in the timeline; the artifacts are in the pack |
| AC-75 | demo: CI Runs row matches Actions run | Implemented | `ci-runs-api.json`: rows for repo `mshcherb/dev-digest`, `pr_number` 23, `commit_sha` f6d2869a292816fd31cd7b78989b695446827225 (equals the PR #23 head f6d2869a, `timeline.md` 17:18; also `commit_sha` in both artifacts), `actions_run_id` 51974095317, attempts 1 and 2, `job_url` https://github.com/mshcherb/dev-digest/actions/runs/51974095317 (the Actions run URL of `timeline.md` 17:18). `timeline.md` 17:20: UI row shows PR #23 link and Job link to the same run, after Refresh. Plus s:ci-ingest.it.test.ts:662 (IT). Not in the pack: a screenshot of the CI Runs page; the click on the Job link is recorded, not shown |
| AC-76 | demo: ruleset disabled afterwards | Implemented | `ruleset-off.json`: id 30568900 `demo-devdigest-review`, `enforcement":"disabled"`, `updated_at` 2026-12-26T17:31:51+01:00; `timeline.md` 17:32 records it as the only ruleset of the repo and PR #23 mergeStateStatus changed from BLOCKED to UNSTABLE. The state is recorded as a settings export (the spec allows "screenshot or settings export"). Deviation recorded: PR #23 is intentionally left open until the user's video; export PR #21 is merged into main and its revert is postponed until after the video (caveat a); neither is part of AC-76 |
| AC-77 | workspace scoping, 404 for foreign ids | Implemented | s:ci-scope.it.test.ts:49-86 (5 tests); s:ci-export.it.test.ts:391,422; s:ci-installations.it.test.ts:123; s:ci-ingest.it.test.ts:643; IT |
| AC-78 | Back keeps state | Implemented | c:ExportWizard.test.tsx:325; helpers.test.ts:80; CLI |
| AC-106 | closing the wizard writes nothing | Implemented | c:ExportWizard.test.tsx:206; s:ci-export.test.ts:255; CLI, UNIT |
| AC-79 | diff over 100 000 tokens → failure, no call | Implemented | `llm-guard.ts:9,30`; r:llm-guard.test.ts:41,50,59; r:run.test.ts:567,576; RUN |
| AC-80 | 50 rows, Load more | Implemented | s:ci-runs-read.it.test.ts:220; c:CiRunsView.test.tsx:226; CiRunsTable.test.tsx:99; s:ci-run-status.test.ts:87; IT, CLI |
| AC-107 | Load more appends next 50 | Implemented | s:ci-runs-read.it.test.ts:245; c:CiRunsView.test.tsx:226,247; s:ci-run-status.test.ts:36,43,93; IT, CLI |
| NFR-01 | 0 model calls in export, ingest, UI | Implemented | s:ci-export.it.test.ts:428; s:ci-ingest.it.test.ts:676; s:ci-generate-files.test.ts:131; IT, UNIT |
| NFR-02 | model, single-pass, ≤3 attempts × ≤3 tries, 100k/16k caps | Implemented | `llm-guard.ts` + `index.ts:41` `maxRetries: 2`; r:llm-guard.test.ts:27; r:run.test.ts:482; RUN. Demo token numbers are stage G |
| NFR-03 | refresh call budget | Implemented | s:ci-ingest-rules.test.ts:97; s:ci-refresh.test.ts:126,144; s:ci-ingest.it.test.ts:216,233 (3 repos × 30); s:github-ci-adapter.test.ts:131; IT, UNIT |
| NFR-04 | zip > 1 MB, stop at 2 MB | Implemented | s:ci-artifact-zip.test.ts:51; s:github-ci-adapter.test.ts:181,192; UNIT |
| NFR-05 | one refresh per 60 s, none when closed | Implemented | c:CiRunsView.test.tsx:196; CLI |
| NFR-06 | 5 000 runs → page of 50 within 300 ms | Implemented | s:ci-runs-read.it.test.ts:250 (IT exit 0, 12 tests pass) |
| NFR-07 | no key stored/logged; token only to GitHub API host | Implemented | s:ci-refresh.test.ts:441; s:github-ci-adapter.test.ts:165 (no Authorization on redirect); UNIT |
| NFR-08 | one log line per export and per repo refresh | Implemented | `export-ci.ts:145-148`; s:ci-export.test.ts:214; s:ci-export.it.test.ts:436; s:ci-refresh.test.ts:424; IT, UNIT |
| NFR-09 | ≤ N+4 content-writing requests | Implemented | s:github-ci-adapter.test.ts:268; s:ci-export.it.test.ts:445; s:github-mock-ci.test.ts:130; IT, UNIT |
| NFR-10 | job stops after 10 min, one run per PR | Implemented | s:ci-workflow-rules.test.ts:261; s:ci-workflow.test.ts:181,187; UNIT |
| S-1 | Step 1: five error codes + `ci-error-codes.test.ts` | Implemented | s:ci-error-codes.test.ts:7-27 (409/400/422/400/400); UNIT, TC; commit a297023 |
| S-2 | Step 2: `workflow-rules.ts`, `workflow-yaml.ts`, rules test | Implemented | `workflow-rules.ts:9-21` 12 ids; `workflow-yaml.ts` in diff stat; s:ci-workflow-rules.test.ts; fixes SEC-1..4 visible at `workflow-rules.ts:186-191,159,214,166,198`; UNIT |
| S-3 | Step 3: MockGitHubClient failures, openPrs, per-repo runs, writes | Implemented | `mocks.ts` (+71 lines), s:github-mock-ci.test.ts:28-138; reviewer-core `npm test` exit 0 (`extra/summary.md`); UNIT |
| S-4 | Step 4: `ReposFacade.findByFullName` | Implemented | `repos/index.ts` in diff stat (+8); TC exit 0; used by ci module (s:ci-export.it.test.ts) |
| S-5 | Step 5: ports, `installation.ts`, rules test | Implemented | `ports.ts`, `installation.ts` in stat; s:ci-installation-rules.test.ts:15-70; UNIT |
| S-6 | Step 6: `fs-runner-bundle.ts` + test | Implemented | `fs-runner-bundle.ts:8`; s:ci-runner-bundle.test.ts:20-67; UNIT |
| S-7 | Step 7: `GenerateCiFiles` + test | Implemented | `generate-files.ts`; s:ci-generate-files.test.ts:14-131; UNIT |
| S-8 | Step 8: zip writer, export gateway, NFR-09 adapter test | Implemented | `fflate-zip.writer.ts`, `github-export.gateway.ts`; s:ci-export-gateway.test.ts:16-126; s:github-ci-adapter.test.ts:268; UNIT |
| S-9 | Step 9: Drizzle installation repository, mapper, it test | Implemented | `drizzle-installation.repository.ts`, `installation.mapper.ts`; s:ci-installations.it.test.ts (13 pass in IT) |
| S-10 | Step 10: `ExportCi`, `ListInstallations`, test | Implemented | `export-ci.ts:60-150`; `list-installations.ts`; s:ci-export.test.ts; UNIT |
| S-11 | Step 11: routes, factory, composition entry, smoke and it tests | Implemented | `routes.ts:36-124`; `composition.ts:28,40,143,149`; s:ci-routes-smoke.test.ts:26-63; s:ci-export.it.test.ts (21 pass); UNIT, IT |
| S-12 | Step 12: context ids, `version.ts`, `redact.ts` + tests | Implemented | r:context.test.ts:19-40; r:redact.test.ts:5-25; r:version.test.ts:7; RUN |
| S-13 | Step 13: artifact v2 builders + test | Implemented | `artifact.ts`; r:artifact.test.ts:56-163; RUN |
| S-14 | Step 14: `llm-guard.ts`, test, `index.ts` | Implemented | `llm-guard.ts:9,30`; `index.ts:41`; r:llm-guard.test.ts:27-59; RUN |
| S-15 | Step 15: rewrite `runCi`, `index.ts`, tests, manifest fixture | Implemented | `run.ts:99-229`; `index.ts:43`; r:run.test.ts:337-567; r:manifest.test.ts:82,109,118; RUN. `github.ts` untouched (allowed: "only if needed") |
| S-16 | Step 16: build, no `@devdigest` import, dist untracked, empty-env run exits 1 | Not verifiable | Held: build exit 0 (`extra/runner-build.log`); Grep `require("@devdigest|from "@devdigest` in `agent-runner/dist` → 0; dist ignored, status clean. Not shown: `node dist/index.js` with empty env → exit 1 and `r.json` failed; no output of it in the pack |
| S-17 | Step 17: `mergedAt` in domain/mapper/repo; 6 new repository methods | Implemented | s:ci-installations.it.test.ts:184-242 (`listPolled`, merged/replaced transitions); IT |
| S-18 | Step 18: `ingest-rules.ts`, `text-clean.ts`, test | Implemented | `ingest-rules.ts` (237 lines), `text-clean.ts`; s:ci-ingest-rules.test.ts:75-257; UNIT |
| S-19 | Step 19: `artifact-zip.reader.ts` + test | Implemented | `artifact-zip.reader.ts`; s:ci-artifact-zip.test.ts:11-76; UNIT |
| S-20 | Step 20: store, trace mapper, store error, it test | Implemented | `drizzle-ci-run.store.ts`, `ci-trace.mapper.ts`, `ci-store.error.ts`; s:ci-ingest-store.it.test.ts (12 pass); IT |
| S-21 | Step 21: `RefreshCiRuns` + test | Implemented | `refresh-ci-runs.ts`; s:ci-refresh.test.ts:109-450; UNIT |
| S-22 | Step 22: `POST /ci/refresh`, ingest it test, fixtures | Implemented | `routes.ts:95-98`; s:ci-ingest.it.test.ts (40 pass); `helpers/ci-fixtures.ts` in stat; IT |
| S-23 | Step 23: status derive, read model, tests | Implemented | `ci-run-status.ts`, `drizzle-ci-runs.read-model.ts`; s:ci-run-status.test.ts; s:ci-runs-read.it.test.ts (12 pass, incl. NFR-06); UNIT, IT |
| S-24 | Step 24: list/get use cases, routes, scope suite | Implemented | `list-ci-runs.ts`, `get-ci-run.ts`; `routes.ts:106-124`; s:ci-scope.it.test.ts (5 pass); IT |
| S-25 | Step 25: `server/docs/ci-export.md` with demo checklist | Implemented | File present (400 lines); names AC-72..AC-76 (`ci-export.md:339-347`), AC-12/AC-91 manual parts (:348-350), five behaviours (:367-371), SHA check (:373-388) |
| S-26 | Step 26: `apiFetchBlob`, hooks, `ci.json`, `agents.json`, `render.tsx` | Implemented | c:api.test.ts:16-53; `lib/hooks/ci.ts`; no "Requires a GitHub App"/"Publish to CI" in `messages/en` (Grep 0); `agents.json:65` has `ci` (pre-existing, no edit needed); `render.tsx` in stat; CLI |
| S-27 | Step 27: wizard reducer and helpers + test | Implemented | `useExportWizard.ts`, `helpers.ts`; c:helpers.test.ts:61-249; CLI |
| S-28 | Step 28: wizard shell, Target, Preview + tests | Implemented | `ExportWizard.tsx`, TargetStep/PreviewStep + tests in stat; c:ExportWizard.test.tsx:129-325; CLI |
| S-29 | Step 29: Configure and Install + tests | Implemented | ConfigureStep/InstallStep + tests; c:ConfigureStep.test.tsx; InstallStep.test.tsx:41-75; CLI |
| S-30 | Step 30: CI tab, TABS entry, editor wiring | Implemented | `constants.ts`, `AgentEditor.tsx` (+2), CiTab files; c:AgentEditor.test.tsx:70,77; CiTab.test.tsx:88-286; CLI |
| S-31 | Step 31: runs hooks (`useCiRuns`, `useCiRun`, `useRefreshCiRuns`) | Implemented | `lib/hooks/ci.ts` (165 lines); TC exit 0; behaviour via c:CiRunsView.test.tsx |
| S-32 | Step 32: CI Runs page, "each with `.test.tsx`" | Implemented | Earlier pass held: page, view, table, details, `useAutoRefresh.ts`, `helpers.ts`, tests for CiRunsView/CiRunsTable/CiRunDetails/helpers. The gap is closed: `CiRunFilters/CiRunFilters.test.tsx` now exists (Glob: `CiRunFilters.tsx`, `index.ts`, `styles.ts`, `CiRunFilters.test.tsx`), 8 tests named `AC-55:` at :42,51,62,67,78,88,99,110. Read against `CiRunFilters.tsx`: the four filters and labels (`:52,62,67,72`), time options Last 7 days / Last 30 days / All time (`:56`, test :51), `onAgent(v \|\| null)` (`:63`, test :67), `onRepo(v \|\| null)` (`:68`, test :88), statuses succeeded / no_findings / failed (`:14,76`, test :99), unknown `?agent=` id kept selectable (`:45`, test :78). Run evidence `exit-codes.txt:52` `vitest run …/CiRunFilters` exit 0 (8 tests); 4 product-code mutations each fail 1 test (`:54-58`); full client unit exit 0 (179 files / 1428 tests, `:60`); typecheck exit 0 (`:59`); architecture + shared-imports exit 0 (`:61`). The file was committed unchanged in cbbadab; the run was on the working tree, so it matches the code read |
| S-33 | Step 33: nav AUTOMATION group, sidebar test | Implemented | `nav.ts:39-40`; `shell.json:28` already has `nav.ci-runs`; c:nav.test.ts:6,12; app-shell/helpers.test.ts:21; CLI |
| S-34 | Step 34: CI tab runs section (last 10, link, last run per repo) | Implemented | c:CiTab.test.tsx:136,257,270,287; CiTab/helpers.test.ts:37-47; CLI |
| S-35 | Step 35: open CI trace in shared drawer | Implemented | Stage M update with the added evidence: `git diff --stat 3c394c3 c2d8fd8 -- client/src/components/run-trace-drawer` → empty and the same against origin/main (`exit-codes.txt:35-36`), so A's file is unchanged; `git show --stat c2d8fd8` lists 4 files (`ci.json`, `CiRunsTable.test.tsx`, `CiRunsTable.tsx`, `CiRunsView.test.tsx`; `:30-34`); browser check on the isolated stack at c2d8fd8 (`:42-48`): Trace opens the shared drawer, only `GET /runs/:id/trace` 200, no `/events`, no Stop run, Close works; e2e 11/11 exit 0 (`:40`). The browser fixture is one synthetic run inserted by SQL. Earlier evidence: (superseded gaps now closed) Held: precondition met (drawer exists, feature A merged in 3c394c3); `CiRunsTable.tsx:11` imports `RunTraceDrawer` from `@/components/run-trace-drawer`, Trace opens it (`:105,131-136`), no `running` passed (insight respected); the step's vitest check holds: `vitest run src/app/ci-runs` exit 0, 47 tests, with the mocked `GET /runs/:id/trace` (c:CiRunsTable.test.tsx:128,183); red proof 6 failed / 41 passed before (`exit-codes.txt:21`, matches the 6 `AC-61:`/`AC-43:` tests at :128,148,160,171,183,203). Deviation: an added Details button (`:108`) and `detailsAction` string (`ci.json:65`); the step text does not forbid it. |
| O-1 | Out: Precondition files edited only on `main`, no step edits them | Implemented | Shared diff touches only the precondition's files: `adapters.ts` 4 lines and `eval-ci.ts` 6 lines per copy (`server_shared-diff.log`), `schema/ci.ts` +2, `0020_ci_merged_at.sql` 1 line, `octokit.ts`, `mocks.ts` default. These match the plan's precondition list and arrive via commits 3485fd3/1538877/d18fb78/b8946f5 (git log) |
| O-2 | Out: no change in `reviews/**`, multi-run, PR page, feed | Implemented | Full diff stat (151 files) lists no path under `server/src/modules/reviews`, PR page, feed or `multi-agent-review` |
| O-3 | Out: no `reviewer-core/**` change | Implemented | No `reviewer-core/` path in the diff stat |
| O-4 | Out: no `e2e/**` change | Implemented | No `e2e/` path in the diff stat; e2e not run (`extra/summary.md:8`) |
| O-5 | Out: no `scripts/**` change | Implemented | No `scripts/` path in the diff stat |
| O-6 | Out: no live GitHub calls or paid LLM runs | Not verifiable | Pack shows only fake/mocked suites; no log or ledger proving no live call. Needed: OpenRouter/GitHub usage record |
| O-7 | Out: `GET /runs/:id/trace` scoping untouched | Implemented | `reviews/**` not in the diff stat; no ci file defines that route (`routes.ts` lists 7 routes only, Grep above) |
| C-1 | Rings: domain imports only domain/kernel, ports, Drizzle only in infrastructure | Implemented | ARCH exit 0 (0 errors); LAY exit 0 "no layer violations" in 43 changed files |
| C-2 | Cross-module reads via facades only | Implemented | LAY/ARCH exit 0; `repos/index.ts` facade method; `composition.ts:143` wires `createCiModule` |
| C-3 | Every query scoped by `workspaceId`; installations via `agents` join | Implemented | s:ci-scope.it.test.ts:49-86; s:ci-installations.it.test.ts:123; IT |
| C-4 | Errors carry a code only; new codes in `error-status.ts` | Implemented | `error-status.ts` (+5) and `errors.ts` (+7) in stat; s:ci-error-codes.test.ts:7-27 |
| C-5 | No change to `vendor/shared`, schema, migrations, `reviewer-core`, `reviews`, `e2e`, `scripts` | Implemented | Same evidence as O-1..O-5; the only frozen-file changes are the precondition's (shared-diff 12/8 lines, `0020` migration) |
| C-6 | No new dependencies | Implemented | No `package.json` or lockfile in the diff stat (151 files) |
| C-7 | Workflow validation only on the server | Implemented | Rules live in `server/.../workflow-rules.ts`; client gets rule errors from the 422 (`helpers.ts` `ruleErrorsFrom`, helpers.test.ts:238); no YAML lib in the client diff (no package change) |
| C-8 | Tests never touch the dev DB | Not verifiable | The `server:unit` command text in the pack shows no `DATABASE_URL=…127.0.0.1:1`; whether the dev DB was untouched is not shown |
| C-9 | Client talks to API via `lib/hooks/*`, strings in `messages/en`, `import type` only from shared | Implemented | CLI exit 0 incl. `architecture.test.ts` (6) and `shared-imports.test.ts` (1) (`client_architecture-tests.log` exit 0) |
| C-10 | Runner keeps grounding, `assemblePrompt`, deterministic gate, env-only secrets, no secret logs | Implemented | `run.ts:140-160` uses `reviewPullRequest`, `countBlockers`, `gateTriggered`; `index.ts:43` redacting log; r:run.test.ts:513,525 |
| C-11 | Implementer does not commit, push, switch branches or merge | Not verifiable | Git log shows commits per group by `/run-plan`; no record of who ran git or whether the implementer did |
| C-12 | Paid LLM runs only in stage G, none planned | Not verifiable | Same as O-6: no usage record in the pack |
| M-1 | Seven new workspace-scoped routes | Implemented | `routes.ts:36,54,80,86,95,106,122` (ci-files, export-ci, ci-installations, GET /ci/installations, refresh, GET /ci/runs, GET /ci/runs/:id) |
| M-2 | `ReposFacade.findByFullName` read-only | Implemented | `repos/index.ts` (+8) in stat; TC exit 0 |
| M-3 | One `ci` entry in `composition.ts` + `ModuleOverrides.ci` (`runnerDir`, `clock`, `logger`) | Implemented | `composition.ts:40` (`ci?: { runnerDir?; clock?; logger? }`), `:143`, `:149` |
| M-4 | `apiFetchBlob` additive in `client/src/lib/api.ts` | Implemented | `api.ts` +31/-? in stat; c:api.test.ts:16-53 pass; CLI |
| M-5 | Tables written: installations, agent_runs ci, run_traces, reviews, findings, ci_seen_runs; schema frozen | Implemented | s:ci-ingest-store.it.test.ts:116-303; s:ci-installations.it.test.ts; schema diff is only `ci.ts:38 merged_at` (precondition) |
| T-1 | Test plan: `.it` suites and `pnpm verify:l06` | Implemented | IT exit 0 (37 files/406 tests); `extra/summary.md:3` verify:l06 exit 0 (8 files, 276 tests) |
| T-2 | Group-end server checks (typecheck, unit, arch, check-layers) | Implemented | TC, UNIT, ARCH, LAY all exit 0 (evidence-3 command table) |
| T-3 | `client/` `pnpm test` | Implemented | CLI exit 0, 161 files / 1321 tests; client typecheck exit 0 |
| T-4 | `agent-runner/` `pnpm test && pnpm build` (+typecheck) | Implemented | `extra/summary.md:4-6` typecheck, test (59), build all exit 0; `runner-build.log` |
| T-5 | `reviewer-core/` `npm test` | Implemented | `extra/summary.md:7` exit 0 (5 files, 44 tests) |
| T-6 | Overlap check `git diff --name-only main...` lists no A-owned path | Not verifiable | No such output in the pack; the plan assigns the comparison to the main session. Diff stat shows no A-owned path (`reviews/**`, trace drawer, `multi-agent-review`) but is not the named check |
| T-7 | Manual browser checks (AC-04, 13, 16, 52, 53, 59, 61, 67, 94) | Not verifiable | No browser evidence in the pack. Needed: screenshots or notes per criterion on the worktree stack |
| T-8 | New tests named `AC-NN:` / `NFR-NN:` | Implemented | Greps of `it('AC-…` across `server/test`, `agent-runner/src`, `client/src` return the named tests listed in the rows above |
| T-9 | Type-check new server test files with a temp tsconfig | Not verifiable | Only `g2-testtypes.log` and `g4-testtypes.log` exist (G4: one error in `ci-ingest-migration.it.test.ts:99`, a file outside the new set). No run after G5 test files (`ci-run-status`, `ci-runs-read.it`, `ci-scope.it`) or the fix rounds |
| A-1 | Precondition PR contents present (mergedAt, nullable pr_number, merged_at column/migration, mock default) | Implemented | `adapters.ts:183` `mergedAt` in both copies; `eval-ci.ts:233,264,365` `pr_number` nullable in both; `octokit.ts:628`; `mocks.ts:436`; `schema/ci.ts:38`; `0020_ci_merged_at.sql:1` exact `ALTER TABLE` text (named `0020_ci_merged_at`, as the spec says, not `0020_ci_installation_merged_at`) |
| A-2 | Precondition gate: server typecheck passes on the updated branch | Implemented | `server_typecheck.log` exit 0 |

### Traceability (AC → step → test → commit)
Commit map by step group: steps 1-4 a297023; 5-11 80b0b92; 12-16 855d430; 17-22 2366f80; 23-25 530d1bc; 26-30 a9f18a6; 31-34 8e2956f; fix rounds 2d22dc1, 2918e2a, 09da434 (workflow rules, runner version/comments); step 35 c2d8fd8 (after the merge of feature A, 3c394c3).

| AC/NFR | steps | test or check | commit | verdict |
|---|---|---|---|---|
| AC-01 | 7, 15 | s:ci-generate-files.test.ts:14; r:manifest.test.ts:82 | 80b0b92, 855d430 | Implemented |
| AC-02 | 7 | s:ci-slug.test.ts:14; s:ci-generate-files.test.ts:36 | 80b0b92 | Implemented |
| AC-03 | 7 | s:ci-generate-files.test.ts:49 | 80b0b92 | Implemented |
| AC-04 | 7, 28 | s:ci-generate-files.test.ts:70; c:PreviewStep.test.tsx:74 | 80b0b92, a9f18a6 | Implemented |
| AC-05 | 6, 7, 11, 16 | s:ci-runner-bundle.test.ts:20; s:ci-export.it.test.ts:113 | 80b0b92 | Implemented |
| AC-90 | 1, 6, 11 | s:ci-runner-bundle.test.ts:51; s:ci-export.it.test.ts:136 | a297023, 80b0b92 | Implemented |
| AC-06 | 1, 7, 11, 28 | s:ci-export.it.test.ts:152; c:TargetStep.test.tsx:64 | a297023, 80b0b92, a9f18a6 | Implemented |
| AC-07 | 2 | s:ci-workflow-rules.test.ts:28; s:ci-workflow.test.ts:47 | a297023 | Implemented |
| AC-08 | 2 | s:ci-workflow-rules.test.ts:62,131; s:ci-workflow.test.ts:76,81 (guard changed by PR #22, 2026-12-26; new-guard tests read, not run in this pack); live: `evidence/G/export-pr-review.md` L24 | a297023, 2918e2a, 800fd6d8 (PR #22, merge 520b7965) | Implemented |
| AC-09 | 2 | s:ci-workflow.test.ts:97; s:ci-workflow-rules.test.ts:160 | a297023 | Implemented |
| AC-10 | 2 | s:ci-workflow.test.ts:126; s:ci-workflow-rules.test.ts:194 | a297023 | Implemented |
| AC-91 | 25 | s:ci-workflow.test.ts:137; manual: `evidence/G/timeline.md` 17:08 (export PR run 51972669703 notice, runner skipped, 0 artifacts) | 530d1bc | Implemented |
| AC-11 | 2 | s:ci-workflow.test.ts:147; s:ci-workflow-rules.test.ts:174 | a297023 | Implemented |
| AC-12 | 2, 25 | s:ci-workflow.test.ts:181; s:ci-workflow-rules.test.ts:228; manual: `evidence/G/pr23-blocked.json` (check name `DevDigest Review`), `ruleset-on.json` (context), `pr23-merge-blocked.png` | a297023, 530d1bc | Implemented |
| AC-83 | 2 | s:ci-workflow.test.ts:195; s:ci-workflow-rules.test.ts:266 | a297023, 2d22dc1, 2918e2a, 09da434 | Implemented |
| AC-13 | 26, 28, 30 | c:ExportWizard.test.tsx:129 | a9f18a6 | Implemented |
| AC-14 | 1, 4, 11, 28 | c:TargetStep.test.tsx:40; s:ci-routes-smoke.test.ts:26 | a297023, 80b0b92, a9f18a6 | Implemented |
| AC-92 | 28 | c:TargetStep.test.tsx:58 | a9f18a6 | Implemented |
| AC-15 | 5, 10, 28 | s:ci-installation-rules.test.ts:35; s:ci-export.test.ts:114; c:TargetStep.test.tsx:69 | 80b0b92, a9f18a6 | Implemented |
| AC-16 | 26, 28 | c:PreviewStep.test.tsx:33,46,54 | a9f18a6 | Implemented |
| AC-93 | 28 | c:PreviewStep.test.tsx:38 | a9f18a6 | Implemented |
| AC-17 | 1, 2, 7, 10, 11, 27, 28 | s:ci-workflow-rules.test.ts:40; s:ci-export.it.test.ts:355; c:PreviewStep.test.tsx:66 | a297023, 80b0b92, a9f18a6, 2d22dc1, 2918e2a, 09da434 | Implemented |
| AC-18 | 7, 26, 27, 29 | s:ci-generate-files.test.ts:109; c:ConfigureStep.test.tsx:27 | 80b0b92, a9f18a6 | Implemented |
| AC-19 | 27, 29 | c:helpers.test.ts:97; c:ConfigureStep.test.tsx:59 | a9f18a6 | Implemented |
| AC-100 | 27, 29 | c:helpers.test.ts:117; c:ExportWizard.test.tsx:367 | a9f18a6 | Implemented |
| AC-20 | 4, 8, 10, 11, 29 | s:ci-export.test.ts:56; s:ci-export.it.test.ts:166 | a297023, 80b0b92 | Implemented |
| AC-21 | 3, 8, 10 | s:ci-export.test.ts:94; s:ci-export.it.test.ts:232 | a297023, 80b0b92 | Implemented |
| AC-96 | 8, 10 | s:ci-export.test.ts:87; s:ci-export.it.test.ts:245; s:github-ci-adapter.test.ts:289 | 80b0b92 | Implemented |
| AC-22 | 5, 9, 10, 11, 26 | s:ci-installations.it.test.ts:63; s:ci-export.it.test.ts:201 | 80b0b92 | Implemented |
| AC-23 | 26, 29 | c:InstallStep.test.tsx:41 | a9f18a6 | Implemented |
| AC-24 | 8, 10, 11, 26, 29 | s:ci-export.it.test.ts:251; c:InstallStep.test.tsx:75 | 80b0b92, a9f18a6 | Implemented |
| AC-25 | 1, 3, 8, 10, 11, 26, 29 | s:ci-export-gateway.test.ts:70; s:ci-export.it.test.ts:270; c:InstallStep.test.tsx:62 | a297023, 80b0b92, a9f18a6 | Implemented |
| AC-26 | 3, 8, 10, 29 | s:ci-export.test.ts:160; s:ci-export.it.test.ts:284; c:InstallStep.test.tsx:68 | a297023, 80b0b92, a9f18a6 | Implemented |
| AC-97 | 3, 9, 10, 29 | s:ci-export.test.ts:148; s:ci-export.it.test.ts:296 | 80b0b92, a9f18a6 | Implemented |
| AC-27 | 5, 10, 17, 21 | s:ci-installation-rules.test.ts:47; s:ci-ingest.it.test.ts:563 | 80b0b92, 2366f80 | Implemented |
| AC-28 | 12, 13, 15 | r:context.test.ts:19; r:artifact.test.ts:56; r:run.test.ts:383 | 855d430 | Implemented |
| AC-29 | 13, 15, 16 | r:run.test.ts:337; r:artifact.test.ts:135. Built bundle with empty env: no output in pack | 855d430 | Implemented |
| AC-81 | 15 | r:run.test.ts:431 | 855d430 | Implemented |
| AC-82 | 15 | r:run.test.ts:442 | 855d430 | Implemented |
| AC-85 | 7, 14, 15 | s:ci-manifest.test.ts:41; r:run.test.ts:462 | 80b0b92, 855d430 | Implemented |
| AC-89 | 15 | r:run.test.ts:488 | 855d430 | Implemented |
| AC-30 | 12, 15 | r:redact.test.ts:5; r:run.test.ts:513 | 855d430 | Implemented |
| AC-31 | 13, 15 | r:run.test.ts:413 | 855d430 | Implemented |
| AC-32 | 13 | r:artifact.test.ts:95,111 | 855d430 | Implemented |
| AC-33 | 15 | r:run.test.ts:538 | 855d430 | Implemented |
| AC-34 | 15 | r:run.test.ts:501; r:manifest.test.ts:118 | 855d430 | Implemented |
| AC-35 | 17, 18, 21, 22 | s:ci-ingest-rules.test.ts:81; s:ci-refresh.test.ts:109; s:ci-ingest.it.test.ts:186 | 2366f80 | Implemented |
| AC-36 | 18, 21, 22 | s:ci-ingest-rules.test.ts:150; s:ci-ingest.it.test.ts:248 | 2366f80 | Implemented |
| AC-103 | 18, 21, 22 | s:ci-ingest-rules.test.ts:210; s:ci-ingest.it.test.ts:296 | 2366f80 | Implemented |
| AC-37 | 18, 20, 21, 22 | s:ci-ingest.it.test.ts:307; s:ci-ingest-store.it.test.ts:261 | 2366f80 | Implemented |
| AC-38 | 19, 22 | s:ci-artifact-zip.test.ts:17; s:ci-ingest.it.test.ts:319 | 2366f80 | Implemented |
| AC-101 | 19, 22 | s:ci-artifact-zip.test.ts:11 | 2366f80 | Implemented |
| AC-39 | 19, 22 | s:ci-artifact-zip.test.ts:46; s:github-ci-adapter.test.ts:202 | 2366f80 | Implemented |
| AC-87 | 19, 22 | s:ci-artifact-zip.test.ts:41; s:ci-ingest.it.test.ts:355 | 2366f80 | Implemented |
| AC-40 | 20, 22 | s:ci-ingest-store.it.test.ts:116; s:ci-ingest.it.test.ts:375 | 2366f80 | Implemented |
| AC-88 | 18, 20, 22 | s:ci-ingest-rules.test.ts:230; s:ci-ingest.it.test.ts:410 | 2366f80 | Implemented |
| AC-41 | 20, 22, 23 | s:ci-ingest-store.it.test.ts:160; s:ci-runs-read.it.test.ts:162 | 2366f80, 530d1bc | Implemented |
| AC-94 | 20, 22, 23, 32 | s:ci-ingest-store.it.test.ts:173; c:CiRunDetails.test.tsx:76 | 2366f80, 8e2956f | Implemented |
| AC-42 | 18, 20 | s:ci-ingest-rules.test.ts:252; s:ci-ingest-store.it.test.ts:198 | 2366f80 | Implemented |
| AC-43 | 20, 22, 24, 35 | s:ci-ingest-store.it.test.ts:217; s:ci-runs-read.it.test.ts:208; c:CiRunsTable.test.tsx:183,203 | 2366f80, 530d1bc, c2d8fd8 | Implemented |
| AC-44 | 18, 20, 21, 22 | s:ci-ingest-store.it.test.ts:244; s:ci-ingest.it.test.ts:458 | 2366f80 | Implemented |
| AC-45 | 18, 20, 21, 22 | s:ci-ingest.it.test.ts:479 | 2366f80 | Implemented |
| AC-86 | 18, 20, 21, 22 | s:ci-ingest.it.test.ts:492 | 2366f80 | Implemented |
| AC-84 | 3, 21, 22 | s:ci-refresh.test.ts:204; s:ci-ingest.it.test.ts:534 | a297023, 2366f80 | Implemented |
| AC-46 | 18, 21, 22 | s:ci-ingest-rules.test.ts:75; s:ci-ingest.it.test.ts:510 | 2366f80 | Implemented |
| AC-47 | 17, 21, 22 | s:ci-ingest.it.test.ts:546 | 2366f80 | Implemented |
| AC-48 | 3, 21, 22 | s:ci-refresh.test.ts:189; s:ci-ingest.it.test.ts:590 | a297023, 2366f80 | Implemented |
| AC-49 | 21, 22 | s:ci-refresh.test.ts:212; s:ci-ingest.it.test.ts:608 | 2366f80 | Implemented |
| AC-50 | 17, 18, 21, 22 | s:ci-ingest-rules.test.ts:170; s:ci-installations.it.test.ts:228 | 2366f80 | Implemented |
| AC-51 | 21, 22 | s:ci-ingest.it.test.ts:524 | 2366f80 | Implemented |
| AC-102 | 21, 22 | s:ci-refresh.test.ts:169; s:ci-ingest.it.test.ts:630 | 2366f80 | Implemented |
| AC-52 | 33 | c:nav.test.ts:6,12; c:app-shell/helpers.test.ts:21 | 8e2956f | Implemented |
| AC-53 | 23, 24, 31, 32 | c:CiRunsTable.test.tsx:20; s:ci-runs-read.it.test.ts:106 | 530d1bc, 8e2956f | Implemented |
| AC-54 | 23, 24, 32 | s:ci-run-status.test.ts:17; s:ci-runs-read.it.test.ts:61 | 530d1bc, 8e2956f | Implemented |
| AC-55 | 23, 32 | s:ci-runs-read.it.test.ts:79; c:CiRunsView.test.tsx:151; c:CiRunFilters.test.tsx:42-110 (8 `AC-55:` tests) | 530d1bc, 8e2956f, cbbadab | Implemented |
| AC-56 | 31, 32 | c:CiRunsView.test.tsx:165 | 8e2956f | Implemented |
| AC-95 | 32 | c:CiRunsView.test.tsx:196 | 8e2956f | Implemented |
| AC-57 | 32 | c:CiRunsView.test.tsx:176 | 8e2956f | Implemented |
| AC-58 | 32 | c:CiRunsView.test.tsx:91 | 8e2956f | Implemented |
| AC-98 | 32 | c:CiRunsView.test.tsx:96 | 8e2956f | Implemented |
| AC-99 | 32 | c:CiRunsView.test.tsx:112 | 8e2956f | Implemented |
| AC-59 | 23, 24, 32 | s:ci-runs-read.it.test.ts:181; c:CiRunDetails.test.tsx:48 | 530d1bc, 8e2956f | Implemented |
| AC-60 | 32 | c:CiRunsTable.test.tsx:77 | 8e2956f | Implemented |
| AC-61 | 32, 35 | c:CiRunsTable.test.tsx:128,148,160,171; browser check `exit-codes.txt:45-47`; e2e 11/11 exit 0 | 8e2956f, c2d8fd8 | Implemented |
| AC-62 | 28, 30, 32 | c:PreviewStep.test.tsx:59; CiTab.test.tsx:208; CiRunsTable.test.tsx:86 | a9f18a6, 8e2956f | Implemented |
| AC-63 | 23, 32 | c:CiRunsTable.test.tsx:63 | 8e2956f | Implemented |
| AC-64 | 26, 30 | c:AgentEditor.test.tsx:70,77 | a9f18a6 | Implemented |
| AC-65 | 9, 30, 34 | c:CiTab.test.tsx:114,270; CiTab/helpers.test.ts:42 | 80b0b92, a9f18a6, 8e2956f | Implemented |
| AC-66 | 30 | c:CiTab.test.tsx:105 | a9f18a6 | Implemented |
| AC-67 | 30 | c:CiTab.test.tsx:152 | a9f18a6 | Implemented |
| AC-68 | 30 | c:CiTab.test.tsx:173 | a9f18a6 | Implemented |
| AC-104 | 9, 11, 30 | s:ci-export.it.test.ts:379; c:CiTab.test.tsx:152 | 80b0b92, a9f18a6 | Implemented |
| AC-69 | 9, 30, 34 | c:CiTab.test.tsx:136,257,287 | 80b0b92, a9f18a6, 8e2956f | Implemented |
| AC-70 | 27, 30 | c:helpers.test.ts:159; c:CiTab.test.tsx:186 | a9f18a6 | Implemented |
| AC-71 | 30 | c:CiTab.test.tsx:88 | a9f18a6 | Implemented |
| AC-105 | 30 | c:CiTab.test.tsx:93 | a9f18a6 | Implemented |
| AC-72 | 15, 16, 25 | manual (stage G): `evidence/G/pr23-review-critical.png`, `run1-runner-step.log`, `timeline.md` 17:18; r:run.test.ts:431 | 855d430, 530d1bc | Implemented |
| AC-73 | 15, 25 | manual (stage G): `evidence/G/ruleset-on.json`, `pr23-blocked.json`, `pr23-merge-blocked.png`; r:run.test.ts:413 | 855d430, 530d1bc | Implemented |
| AC-74 | 12, 25 | manual (stage G): grep over `evidence/G/*.json,*.log` no match, `timeline.md` 17:19, 17:25 scan record; r:redact.test.ts:5 | 855d430, 530d1bc | Implemented |
| AC-75 | 22, 25 | manual (stage G): `evidence/G/ci-runs-api.json`, `timeline.md` 17:20; s:ci-ingest.it.test.ts:662 | 2366f80, 530d1bc | Implemented |
| AC-76 | 25 | manual (stage G): `evidence/G/ruleset-off.json`, `timeline.md` 17:32 | 530d1bc | Implemented |
| AC-77 | 4, 9, 11, 22, 24 | s:ci-scope.it.test.ts:49-86; s:ci-installations.it.test.ts:123 | a297023, 80b0b92, 2366f80, 530d1bc | Implemented |
| AC-78 | 27 | c:helpers.test.ts:80; c:ExportWizard.test.tsx:325 | a9f18a6 | Implemented |
| AC-106 | 10, 27, 28 | c:ExportWizard.test.tsx:206; s:ci-export.test.ts:255 | 80b0b92, a9f18a6 | Implemented |
| AC-79 | 14, 15 | r:llm-guard.test.ts:41; r:run.test.ts:567 | 855d430 | Implemented |
| AC-80 | 23, 24, 31, 32 | s:ci-runs-read.it.test.ts:220; c:CiRunsView.test.tsx:226 | 530d1bc, 8e2956f | Implemented |
| AC-107 | 23, 24, 31, 32 | s:ci-runs-read.it.test.ts:245; c:CiRunsView.test.tsx:226 | 530d1bc, 8e2956f | Implemented |
| NFR-01 | 7, 11, 21, 22 | s:ci-export.it.test.ts:428; s:ci-ingest.it.test.ts:676 | 80b0b92, 2366f80 | Implemented |
| NFR-02 | 14, 15 | r:llm-guard.test.ts:27; r:run.test.ts:482 | 855d430 | Implemented |
| NFR-03 | 3, 18, 21, 22 | s:ci-ingest-rules.test.ts:97; s:ci-ingest.it.test.ts:216,233 | a297023, 2366f80 | Implemented |
| NFR-04 | 19, 22 | s:ci-artifact-zip.test.ts:51; s:github-ci-adapter.test.ts:181 | 2366f80 | Implemented |
| NFR-05 | 32 | c:CiRunsView.test.tsx:196 | 8e2956f | Implemented |
| NFR-06 | 23 | s:ci-runs-read.it.test.ts:250 | 530d1bc | Implemented |
| NFR-07 | 21, 22 | s:ci-refresh.test.ts:441; s:github-ci-adapter.test.ts:165 | 2366f80 | Implemented |
| NFR-08 | 10, 11, 21, 22 | s:ci-export.it.test.ts:436; s:ci-refresh.test.ts:424 | 80b0b92, 2366f80 | Implemented |
| NFR-09 | 3, 8, 10 | s:github-ci-adapter.test.ts:268; s:ci-export.it.test.ts:445 | a297023, 80b0b92 | Implemented |
| NFR-10 | 2 | s:ci-workflow-rules.test.ts:261 | a297023 | Implemented |

### Open rows
- AC-72, AC-73, AC-74, AC-75, AC-76 — closed by the stage G pack (2026-12-26), all Implemented. Caveats, not open rows: AC-73 ruleset evidence is an API export plus the merge-box screenshot, not a settings-page screenshot; AC-74 full-log scans are recorded in `timeline.md`, the pack holds only the attempt-1 runner step log; PR #23 stays open and the export revert is postponed until after the user's video.
- Spec-AC rows open: none.
- Non-AC rows left open: S-16 (empty-env run of `node dist/index.js` has no output), O-6, C-8, C-11, C-12, T-6, T-7, T-9 (Not verifiable).

### Unplanned changes
- `agent-runner/src/errors.ts` — changed (comment fix, fix round GAP-comments; no step names it)
- `agent-runner/src/version.test.ts` — added (fix ARCH-2 replacement test)
- `client/src/lib/web-url.ts`, `client/src/lib/web-url.test.ts` — added (link-scheme helper, no step)
- `client/src/test/ci-run-fixture.ts` — added (test fixture)
- `client/src/app/agents/_components/AgentsLayout/helpers.test.ts` — changed (AC-64 case)
- `client/src/app/agents/_components/AgentEditor/_components/ExportWizard/constants.ts` — added
- `server/src/modules/ci/domain/ci-run-cursor.ts`, `ci-trace-log.ts` — added
- `server/src/modules/ci/infrastructure/github-ingest.gateway.ts`, `manifest-serializer.ts` — added
- `server/test/adapters.test.ts` — changed (15 lines)
- `server/test/helpers/ci-fakes.ts`, `server/test/helpers/ci-runs-harness.ts` — added (step 22 names only `ci-fixtures.ts`)
- `server/test/ci-merged-at-migration.it.test.ts` — added (precondition test, plan names `ci-ingest-migration.it.test.ts`)
- `server/insights.md`, `server/docs/README.md` — changed
- none new for S-32: `client/src/app/ci-runs/_components/CiRunFilters/CiRunFilters.test.tsx` is named by step 32 ("each with `.test.tsx`"); committed in cbbadab
- `client/src/app/ci-runs/_components/CiRunsView/CiRunsView.test.tsx`, `client/messages/en/ci.json` — changed (G8, c2d8fd8: Details test, `detailsAction` string; step 35 names only `CiRunsTable.tsx` and its test)
- Merge 3c394c3 brought feature A into the branch (conflicts in `nav.ts`, `render.tsx`, `app-shell/helpers.test.ts`, `server/insights.md`, `client/README.md`, see `evidence/M/conflicts.md`); not re-judged here
- `specs/2026-12-23-export-to-ci/spec.md`, `specs/2026-12-23-multi-agent-review/spec.md` — changed (arrive from the precondition commits 1538877/d18fb78, not from a step)
- `server/src/db/migrations/0020_ci_merged_at.sql`, `meta/0020_snapshot.json`, `meta/_journal.json`, `server/src/db/schema/ci.ts`, both `vendor/shared` copies (`adapters.ts`, `eval-ci.ts`), `octokit.ts` merged_at, `mocks.ts` default — changed/added by the precondition PR, not by a step

### Claims not backed by evidence
- reports.md G6: "Not tested: browser-only AC-13 stepper states, AC-16 tree render" — contradicted: c:ExportWizard.test.tsx:129 checks the four steps and :236 lists every file with the editable badge (AC-13, AC-16).
- reports.md G6: "AC-70 component preselect only at reducer level" — contradicted: c:ExportWizard.test.tsx:196 and c:CiTab.test.tsx:186 test the component (AC-70).
- reports.md G7: "AC-52 active state/MISSING_MESSAGE only unit-checked" — shown as stated; no browser evidence (AC-52, T-7).
- reports.md G3: "AC-72/AC-74 demo parts need stage G" — consistent with the pack; no demo evidence (AC-72, AC-74).
- fixes.md: SEC-1..SEC-4 "closed" — shown in `workflow-rules.ts:186-191,159,214-219,166,198-208` and cases in s:ci-workflow-rules.test.ts (UNIT exit 0).
- reports.md G4: "404 on artifact download → rule 'artifact not found' (not in spec)" — shown in `server/docs/ci-export.md:235-237`; a rule outside the AC-36/AC-37 list (AC-37, AC-49).
- fixes.md ARCH-1 and SEC-5: wontfix, recorded; ARCH-1 `drizzle-ci-run.store.ts` writes `agent_runs`/`reviews`/`findings`/`run_traces` itself (spec Shared agreements item 4 allows it).

- Stage M, implementer: "Trace opens RunTraceDrawer with runId/agentName/prNumber, no running/onStop" — shown at `CiRunsTable.tsx:131-136` and c:CiRunsTable.test.tsx:148 (AC-61, S-35).
- Stage M, implementer: "a new Details button keeps AC-59 details reachable" — shown at `CiRunsTable.tsx:108`, c:CiRunsTable.test.tsx:96 (AC-59, S-35 deviation).
- Stage M, implementer: "6 tests `AC-61:`/`AC-43:` in CiRunsTable.test.tsx" — shown: 4 `AC-61:` and 2 `AC-43:` (:128,148,160,171,183,203); run exit 0.
- Stage M, test-writer: "red proof: 6 failed before implementation" — shown at `exit-codes.txt:21` (6 failed, 41 passed).
- Stage M, implementer: "A's drawer unchanged by B" — shown: empty `git diff --stat` of the drawer folder, `exit-codes.txt:35-36` (S-35).

### Missing inputs
- Demo evidence (stage G): arrived in `docs/homework/hw7/evidence/G/` on 2026-12-26 — AC-72, AC-73, AC-74, AC-75, AC-76 no longer missing. Not in the pack: the raw logs of the full runs (AC-74 scan rests on the timeline record), a ruleset settings-page screenshot (AC-73), a CI Runs page screenshot (AC-75), the raw AC-91 annotation output.
- Output of `node agent-runner/dist/index.js` with an empty env (exit code and `r.json`) — S-16.
- Browser check notes for AC-04, 13, 16, 52, 53, 59, 61, 67, 94 — T-7 (the unit tests cover the same behaviours; rows above rely on them).
- Output of `git diff --name-only main...` (overlap check) — T-6.
- Record of live GitHub and OpenRouter usage, and of who ran git commands — O-6, C-12, C-11.
- `DATABASE_URL` setting of the unit run, and a test-types check after G5 and the fix rounds — C-8, T-9.
- none for S-35 and AC-61 (browser and diff evidence arrived). T-7 still lacks browser notes for AC-04, 13, 16, 53, 67, 94.
