## Plan Verification: specs/2026-12-07-project-context/plan.md (SPEC-01)
Status: gaps
Items: 429; rows: 429

Evidence short forms used below. Pack = `.claude/agent-runs/2026-12-07-project-context/evidence-0/evidence.md` (base 1c2192f, HEAD afb8917, branch feat/hw5-pr-brief, status clean, no untracked). `stat` = the pack's `git diff --stat`. Command results from the pack, all exit 0: server:typecheck, server:unit (48 files, 605 tests), server:arch-check, server:check-layers, server:shared-diff, server:integration (`.it.test`, 19 files, 129 tests, incl. project-context.it.test.ts 14 tests and project-context-run.it.test.ts 13 tests, server_integration.log:69,73), client:typecheck, client:unit (90 files, 484 tests), client:architecture-tests (7 tests), reviewer-core:typecheck, reviewer-core:unit (36 tests), e2e:typecheck, e2e:flows (1/1 flows passed, only flow 09, e2e_flows.log:199).

### Matrix
| id | item (quote) | verdict | evidence |
|---|---|---|---|
| AC-01.1 | list every project document as a tree with source label and token count | Implemented | `fs-document.source.ts:49-91` scan; `list-documents.ts:47-53` path/source/tokens; `ProjectContextView.tsx:84` DocumentTree; tests ProjectContextView.test.tsx:53, project-context.it.test.ts:147 pass (server:integration, client:unit exit 0) |
| AC-01.2 | not list files in hidden folders, node_modules, or not ending in .md | Implemented | `fs-document.source.ts:68` skips `.`-prefixed and node_modules; `document-path.ts:26` `.md` check; test project-context-source.test.ts:48 pass (server:unit exit 0) |
| AC-02.1 | selecting a document shows full text rendered as Markdown in a read-only preview | Implemented | `DocumentPreview.tsx:40` `<Markdown>{document.text}</Markdown>`; `ProjectContextView.tsx:88`; `get-document.ts:33-46` returns text; client:unit exit 0 |
| AC-02.2 | no Edit, New file, New folder or Upload control | Implemented | no such control in `ProjectContextView.tsx` (only Rescan button :120); test ProjectContextView.test.tsx:70 pass |
| AC-03.1 | preview shows "Used by N agents · M skills" | Implemented | `DocumentPreview.tsx:36` + `context.json:34`; tests DocumentPreview.test.tsx:20, ProjectContextView.test.tsx:81 pass |
| AC-03.2 | M counts skills attaching it; N agents direct or via linked skill, each once | Implemented | `drizzle-context-usage.read-model.ts:56-66` Sets per path, enabled skills only, agent_skills join; it test project-context.it.test.ts:251,261 `{agents:1,skills:1}` pass; use-cases test :158 pass |
| AC-04 | footer "N files · ≈ T tokens total" | Implemented | `ProjectContextView.tsx:96` + `context.json:12`; test ProjectContextView.test.tsx:89 pass |
| AC-05.1 | empty state names the folders it scans | Implemented | `context.json:17` names specs/, docs/, insights/, insights.md; `ProjectContextView.tsx:68-78`; test :95 pass |
| AC-05.2 | empty state offers the rescan action | Implemented | `ProjectContextView.tsx:74-76` cta + onCta=rescan; test :95 pass |
| AC-06.1 | rescan rebuilds list from clone, no embeddings, no model call | Implemented | `rescan-documents.ts:18-22` forget cache then list; it test project-context.it.test.ts:208 asserts `llm.calls.length` unchanged and new file listed; pass |
| AC-06.2 | updated list shown without page reload | Implemented | `context.ts:38` onSuccess `setQueryData`; tests context.test.tsx:43, ProjectContextView.test.tsx:108 pass |
| AC-07.1 | no clone or unreadable clone: error state naming the cause | Implemented | `discover-documents.ts:25-28` repo_not_cloned / repo_clone_unreadable; `context.json:23-24`; it test :200 409; unit :169; flow 09 asserts text (e2e_flows.log:194) |
| AC-07.2 | no stale list | Implemented | `ProjectContextView.tsx:47-48` error wins over cached data; test ProjectContextView.test.tsx:134 pass; e2e_flows.log:195 |
| AC-08.1 | tab lists docs, attached first in saved order, then rest, with checkbox, path, label, Preview | Implemented | `helpers.ts:19-45` buildRows; `ContextAttachments.tsx:164-165`; tests ContextAttachments.test.tsx:86, helpers.test.ts:28, agent ContextTab.test.tsx:54 pass |
| AC-08.2 | badge "N of M attached" | Implemented | `ContextAttachments.tsx:137`, `helpers.ts:70`; `context.json:40`; test :86 pass |
| AC-09.1 | store (repository, path) only, never text | Implemented | `schema/project-context.ts:25-26` path+position only; it test project-context.it.test.ts:230 asserts the six columns only; pass |
| AC-09.2 | agent version unchanged | Implemented | it test :231-234 version and agent_versions count unchanged; server:integration exit 0 |
| AC-09.3 | same state after reload | Implemented | `drizzle-context-attachments.repository.ts:11-24` reads stored list; it test :225-226 re-GET; client test ContextTab.test.tsx:63 remount; pass |
| AC-10.1 | reorder stores the new order | Implemented | `replaceForAgent` inserts `position` by index (repository.ts:83); it test :223-226; client tests ContextAttachments.test.tsx:101,110 pass |
| AC-10.2 | that order is the injection order | Implemented | `collect-run-context.ts:60-63,74` own order kept; it test project-context-run.it.test.ts:212 headings follow new order; pass |
| AC-11.1 | "≈ N tokens" from server counts, updated on every toggle | Implemented | `ContextAttachments.tsx:98,151` effectiveTokens over server tokens; tests ContextAttachments.test.tsx:120, helpers.test.ts:61 pass |
| AC-11.2 | agent total = effective docs (own + inherited, each once); skill = own | Implemented | `agent-context.ts:80-97` tokensTotal over merged non-missing; `skill-context.ts:45`; it test project-context.it.test.ts:251; use-cases :189 pass |
| AC-12.1 | over 4 000 tokens shows "over 4K soft cap" next to total | Implemented | `helpers.ts:74`, `ContextAttachments.tsx:152-153`, `context.json:44`; tests ContextAttachments.test.tsx:129, helpers.test.ts:84 pass |
| AC-12.2 | attachment still stored | Implemented | `onChange` is not gated by the cap (`ContextAttachments.tsx:103`); test :129 "attach is still sent" pass |
| AC-13 | filter shows rows whose path contains text, case-insensitive, attachments unchanged | Implemented | `helpers.ts:48-51` filterRows (view only); tests ContextAttachments.test.tsx:139, helpers.test.ts:52 pass |
| AC-14 | Preview opens read-only drawer: text, tokens, usage, Attach/Attached toggle | Implemented | `PreviewDrawer.tsx:36-53` Drawer + DocumentPreview + toggle; test ContextAttachments.test.tsx:151 pass |
| AC-15.1 | skill tab offers same list, attach, reorder, filter, preview | Implemented | `SkillDetail ContextTab.tsx:21-26` reuses ContextAttachments; test skill ContextTab.test.tsx:51 pass |
| AC-15.2 | skill version unchanged by attaching | Implemented | it test project-context.it.test.ts:237-246 version and skill_versions unchanged; pass |
| AC-15.3 | text "Any agent using this skill inherits these documents." | Implemented | `context.json:63`, skill ContextTab.tsx:20; test :51 pass |
| AC-16 | "Serializes as" equals the run-time block of AC-17 | Implemented | `skill-context.ts:46` + `reviewer-core-context.serializer.ts:7` call `formatProjectContext`, same as `prompt.ts:135`; tests prompt.test.ts:157, use-cases :273, skill ContextTab.test.tsx:61 pass |
| AC-17.1 | read each effective document from clone's current checkout | Implemented | `collect-run-context.ts:79` `source.read(root, path)` under `clonePathFor`; it test project-context-run.it.test.ts:191 pass |
| AC-17.2 | one `## Project context` section after Repo skeleton with trusted note, `### path` and wrapped text | Implemented | `prompt.ts:64-69,160-163`; tests prompt.test.ts:116, review-project-context.test.ts:124 pass |
| AC-18.1 | agent docs in saved order, then linked enabled skills' in skill order, each path once | Implemented | `effective-documents.ts:18-37`; `collect-run-context.ts:53-63` uses `promptSkillsFor`; tests domain :52, use-cases :214 pass |
| AC-18.2 | disabled or unlinked skills' documents not injected | Implemented | `promptSkillsFor` = linked AND enabled (port doc ports.ts:24); use-cases test :214 pass |
| AC-19.1 | no attached documents: no section | Implemented | `prompt.ts:133-136` omit-when-empty; `run-executor.ts:310-312`; tests prompt.test.ts:129, review-project-context.test.ts:143 pass |
| AC-19.2 | every attached document skipped: no section | Implemented | `run-executor.ts:310` requires `documents.length > 0`; tests review-project-context.test.ts:153, run.it :234 (specs null) pass |
| AC-20.1 | missing/non-UTF-8/>256 KB/refused: skipped, run continues | Implemented | `fs-document.source.ts:93-108`, `contained-read.ts:65-80`; tests use-cases :236, run.it :252 (run done) pass |
| AC-20.2 | log line naming path and reason | Implemented | `run-executor.ts:451` `project context: skipped ${path} (${reason})`; run.it :261 asserts persisted log; pass |
| AC-20.3 | trace records it as skipped with reason | Implemented | `run-executor.ts:29` specs_skipped; test review-project-context.test.ts:173 pass |
| AC-21 | closing delimiter neutralised | Implemented | `prompt.ts:33` `/<\s*\/\s*untrusted\s*>/gi`; tests prompt.test.ts:137,148 pass |
| AC-22.1 | escaping/.git/non-regular/non-.md/>256 KB not listed | Implemented | `fs-document.source.ts:76-81`, `contained-read.ts:36-50`; tests project-context-source.test.ts:59, contained-read.test.ts:92 pass |
| AC-22.2 | not accepted as attachment | Implemented | `agent-context.ts:119-123` new paths must be discovered; it test :279 422 for env.md/.txt/big/outside; pass |
| AC-22.3 | not read at run time | Implemented | `fs-document.source.ts:94-101` classify + contained + real-target check; GET file 404 it test :290; pass |
| AC-23.1 | doc that does not fit left out whole, skipped "over budget" | Implemented | `run-budget.ts:19-25`, `collect-run-context.ts:86-87`; tests domain :70, use-cases :263, run.it :264 pass |
| AC-23.2 | later documents that fit are injected | Implemented | `run-budget.ts:19-26` loop continues; test domain :70 (8000/6000/3000 → 1st and 3rd) pass |
| AC-24 | no model call to discover/select/summarise/count | Implemented | no LLM port in `project-context/application/ports.ts`; token count via `TokenCounter` (:68); tests run.it :273, review-project-context.test.ts:195 pass |
| AC-25.1 | "Specs read" row with path+tokens in injection order and total | Implemented | `TraceBody.tsx:64-88`; test TraceBody.test.tsx:35 pass |
| AC-25.2 | stored: specs_read paths plus optional per-document tokens and specs_tokens | Implemented | `run-executor.ts:393-394,27-28`, `trace.ts:96-100` (both copies); tests review-project-context.test.ts:214, contracts.test.ts:236 pass |
| AC-26 | Prompt assembly item "Project context — attached specs" with full text in prompt position | Implemented | `TraceBody.tsx:149-156` after repo_map, before callers; `runs.json:60` label; `prompt_assembly.specs` = whole section (`prompt.ts:182`); tests TraceBody.test.tsx:53, run.it :202 pass. Spec Verify "e2e" part not done (plan Recommendations) |
| AC-27 | legacy trace renders, Specs read "none" | Implemented | new trace fields `.nullish()`; `TraceBody.tsx:66-68`; tests contracts.test.ts:228, TraceBody.test.tsx:67 pass |
| AC-28.1 | no project context: Prompt assembly item omitted | Implemented | `TraceBody.tsx:149` renders only when `specs != null`; test TraceBody.test.tsx:75 pass |
| AC-28.2 | Specs read shows "none" | Implemented | `TraceBody.tsx:66-68`; test :75 pass |
| AC-29 | attachments of another repository ignored without skipped entry | Implemented | `collect-run-context.ts:53-59` lists filtered by repoId; tests use-cases :289, run.it :296 pass |
| AC-30.1 | undiscovered path rejected | Implemented | `agent-context.ts:120-123` → `invalidAttachments` (422); it test :279,306 pass |
| AC-30.2 | agent/skill/repo outside workspace rejected | Implemented | `agent-context.ts:136-141`, `skill-context.ts:61-64` NotFound; it test :301,306 pass |
| AC-30.3 | nothing stored | Implemented | validation precedes `replaceFor…`; it test :319-322 zero rows for foreign owners; pass |
| AC-31.1 | missing attached document: greyed "missing" row with Detach | Implemented | `agent-context.ts:51` missing row; `helpers.ts:36`; tests ContextAttachments.test.tsx:170, it :266 pass |
| AC-31.2 | kept out of the token total | Implemented | `agent-context.ts:97`, `helpers.ts:63`; tests helpers.test.ts:39,66 pass |
| AC-31.3 | Detach removes the attachment | Implemented | `ContextAttachments.tsx:118` onDetach → toggle(false); it test :274-276 detached list; pass |
| AC-32.1 | trace lists each skipped document with path and reason | Implemented | `TraceBody.tsx:89-100`; tests TraceBody.test.tsx:82,104 pass |
| AC-32.2 | stored as optional skipped list | Implemented | `trace.ts:101-102` `.nullish()`; `run-executor.ts:29`; tests contracts.test.ts:250, review-project-context.test.ts:247 pass |
| AC-33 | map-reduce: same section in every per-file call | Implemented | `reviewer-core/src/review/run.ts:137` passes `specs` to shared parts; tests run.test.ts:169, review-project-context.test.ts:263, run.it :306 pass |
| AC-34.1 | more than 500 docs: first 500 in path order | Implemented | `list-documents.ts:42` slice(0,500) after code-point sort (`discover-documents.ts:29`); tests domain :93,102, source :108, it :162 pass |
| AC-34.2 | notice "showing 500 of N" | Implemented | `ProjectContextView.tsx:98-101`, `context.json:13`; test ProjectContextView.test.tsx:159 pass |
| AC-35 | no active repository: message + picker, no list | Implemented | `NoRepositoryState.tsx:13-27`, `ContextAttachments.tsx:65`; tests ContextAttachments.test.tsx:183, agent :82, skill :76 pass |
| AC-36.1 | skills' documents read-only under "From skills" with skill name, no checkbox | Implemented | `ContextAttachments.tsx:167-181` (no onToggle), `agent-context.ts:90`; tests ContextAttachments.test.tsx:191, agent ContextTab.test.tsx:90 pass |
| AC-36.2 | own path also attached is listed once, as own row | Implemented | `effective-documents.ts:28-33` first position wins; `helpers.ts:41`; tests use-cases :341, helpers.test.ts:45 pass |
| NFR-01 | zero added model calls per run | Implemented | no LLM dep in project-context; tests review-project-context.test.ts:208, run.it :286 pass |
| NFR-02 | at most 12 000 project-context tokens per call, 0 output tokens | Implemented | `constants.ts:2` RUN_BUDGET 12000, `collect-run-context.ts:86`; no output-side change; tests domain :82, run.it :306 pass |
| NFR-03 | up to 500 documents listed within 2 s | Implemented | tests project-context-source.test.ts:117 (1467 ms in server:unit log) and project-context.it.test.ts:168 pass; server:integration exit 0 |
| NFR-04 | same text → same token count in tabs, page, trace | Implemented | listing `cached-document-tokens.ts:28` and run `collect-run-context.ts:84` use the same tokenizer; tests source :130, run.it :325 pass |
| NFR-05 | Markdown rendered with zero execution of embedded HTML or script | Implemented | `DocumentPreview.tsx:40` uses `@devdigest/ui` Markdown; test DocumentPreview.test.tsx:26 pass (client:unit exit 0). Not browser-checked |
| NFR-06 | one log line with documents read, skipped, token total | Implemented | `run-executor.ts:453-455`; tests review-project-context.test.ts:273, run.it :334 persisted log pass |
| O-1 | Out: embeddings, chunking, retrieval | Implemented | list of changed files (stat) holds no embedding/chunk/retrieval file; `rescan-documents.ts` no embedder dependency |
| O-2 | Out: editing / creating / uploading documents | Implemented | routes are GET/POST reindex/PUT attachments only (`routes.ts:42-155`); no write to clone; no Edit/Upload control in UI |
| O-3 | Out: coverage score | Implemented | no coverage in `ProjectContextView.tsx`, `context.json` (usage count instead) |
| O-4 | Out: attaching from N6 | Implemented | `ProjectContextView.tsx` has no attach action; attach only in ContextTab components |
| O-5 | Out: GitHub/CI runner path | Implemented | stat has no change under a CI runner path; edits in `run-executor.ts` (studio) only |
| O-6 | Out: reading the PR head version | Implemented | run reads `clonePathFor` checkout (`collect-run-context.ts:66-79`); no PR-head read |
| O-7 | Out: PRD conformance | Implemented | stat has no conformance file; `conformance.json` not in stat |
| O-8 | Out: UX proposal P1 (link from Specs read to N6) | Implemented | `TraceBody.tsx:69-82` renders path as plain `<span>`, no link |
| O-9 | Out: UX proposal P3 (warn above 12K in tabs) | Implemented | tabs warn only at 4K (`helpers.ts:74`); no 12K warning in `ContextAttachments.tsx` |
| O-10 | Out: UX proposal P4 (move up/down buttons) | Implemented | reorder by drag + Alt+arrows only (`ContextAttachments.tsx:104-127`); no button |
| O-11 | Out: upstream branch `lesson-5-lab/sdd-finish` not used | Implemented | Grep `sdd-finish` in diff.patch: 0 matches; branch feat/hw5-pr-brief |
| C-1 | rings `domain/ application/ infrastructure/ http/ index.ts`; one composition entry; arch:check and check-layers clean | Implemented | stat lists those folders; `composition.ts:84-91,98,112`; server:arch-check exit 0 (0 errors), server:check-layers "OK — no new error-level violations" |
| C-2 | `domain/` imports only own domain and kernel | Implemented | Read all six domain files: only `./constants.js` and `../../../kernel/errors.js`; no node:* or zod |
| C-3 | use cases take named ports, never Container; repository ports take workspaceId first | Implemented | constructors take typed deps (`collect-run-context.ts:35-42`); `ports.ts:13,74-95` workspaceId first |
| C-4 | every route declares schemas, handler calls one use case | Implemented | `routes.ts:42-155` each route has params/querystring/body + response and one `useCases.*.execute` |
| C-5 | errors carry an ErrorCode; new code in kernel/errors.ts and error-status.ts | Implemented | `kernel/errors.ts:27`, `error-status.ts:27` `repo_clone_unreadable: 409`; `domain/errors.ts:8` |
| C-6 | every contract change in both copies of shared | Implemented | Read both project-context.ts: identical; trace.ts +10 in both (stat; SpecSkipReason at client :65 / server :66) |
| C-7 | client imports `@devdigest/shared` with `import type` only | Implemented | client:architecture-tests incl. shared-imports.test.ts exit 0; `ContextTab.tsx` uses `import type` |
| C-8 | client placement per frontend-architecture | Implemented | client:architecture-tests (architecture.test.ts 6 tests) exit 0; shared components under `src/components/`, helpers in `src/lib/ordered-ids.ts` |
| C-9 | reviewer-core pure; omit-when-empty; guard + wrapUntrusted, no keyword scanning | Implemented | `prompt.ts` has no fs/DB/env; `:133-136`; no denylist scan |
| C-10 | new migration generated, numbered after 0014; applied migrations and meta never hand-edited | Implemented | stat: only `0015_equal_menace.sql`, `meta/0015_snapshot.json`, `_journal.json` (+7) under migrations |
| C-11 | migrations generated by drizzle-kit: 0015 sql, snapshot, one journal entry | Implemented | generator-style name `0015_equal_menace.sql`, `meta/0015_snapshot.json` (4124 lines), `_journal.json` +7 (stat) |
| C-12 | server vitest commands start with `DATABASE_URL=postgres://…:1/devdigest` | Not verifiable | pack command column shows `pnpm exec vitest run …` without env prefix; evidence needed: the exact command lines as run. Accepted open by the user. Verdict unchanged |
| C-13 | `*.it.test.ts` naming; run suites pass MockSecretsProvider and MockGitHubClient | Implemented | stat names `project-context.it.test.ts`, `project-context-run.it.test.ts`; both import and pass `MockSecretsProvider`/`MockGitHubClient` (run.it :175-176, it :133-134) |
| C-14 | implementer works in the current branch | Implemented | pack branch `feat/hw5-pr-brief`; the nine group commits are on it (git log) |
| C-15 | implementer does not commit, push, switch branches or create worktrees | Not verifiable | git log shows nine commits matching the commit plan but not who made them; needs run-plan log or reflog. Accepted open by the user. Verdict unchanged |
| C-16 | do not use upstream branch `lesson-5-lab/sdd-finish` | Implemented | duplicate check of O-11: 0 matches in diff.patch; log has only the nine group commits |
| C-17 | e2e flows use no API key and no model output | Implemented | `09-project-context.flow.json` steps are open/wait/find only; e2e_flows.log ran without keys (exit 0) |
| M-1 | new `contracts/project-context.ts` in both copies | Implemented | stat: server and client `contracts/project-context.ts` +83 each; contents identical (Read) |
| M-2 | `trace.ts` gains optional specs_read_tokens, specs_tokens, specs_skipped | Implemented | `trace.ts:98,100,102` all `.nullish()`; both copies +10 |
| M-3 | barrel export | Implemented | `vendor/shared/index.ts:22` in server and client |
| M-4 | `SpecFile` / `IndexStatus` unchanged | Implemented | `contracts/platform.ts` absent from stat in both copies |
| M-5 | new tables agent_context_documents, skill_context_documents in `schema/project-context.ts` | Implemented | `schema/project-context.ts:13,38` |
| M-6 | migration `0015_*` | Implemented | `0015_equal_menace.sql` with 2 CREATE TABLE |
| M-7 | contained-read: new reason-returning resolve/read functions | Implemented | `contained-read.ts:30,65` |
| M-8 | `readContainedFile` behaviour unchanged | Implemented | `contained-read.ts:87-99` delegates, returns null on any refusal; old cases in contained-read.test.ts + git-adapter-safety pass (server:unit exit 0) |
| M-9 | new code `repo_clone_unreadable` (409) | Implemented | `kernel/errors.ts:27`, `error-status.ts:27` |
| M-10 | module routes: GET/POST repo context, GET/PUT agent and skill context | Implemented | `routes.ts:42,51,68,77,94,117,134` |
| M-11 | facade `collectForRun` | Implemented | `index.ts:24-30,79-81` |
| M-12 | reviews: port `ReviewProjectContext`, executor option, trace fields, createReviewsModule dep | Implemented | `reviews/application/ports.ts:112`; `run-executor.ts:78,393-394`; `reviews/index.ts:39,51` |
| M-13 | composition builds module, passes facade, registers routes | Implemented | `composition.ts:84-98,112` |
| M-14 | `MockGitClient` option `cloneRoot` | Implemented | `adapters/mocks.ts:316,327` default `/mock/clones` |
| M-15 | `PromptParts.specs` / `ReviewInput.specs` are `ProjectContextDocument[]` | Implemented | `prompt.ts:79`, `review/run.ts:60` |
| M-16 | exported `formatProjectContext` | Implemented | `prompt.ts:64`, `reviewer-core/src/index.ts:18` |
| M-17 | client route `/repos/[repoId]/context` | Implemented | `client/src/app/repos/[repoId]/context/page.tsx` (stat +10); flow 09 navigates to it |
| M-18 | hooks file `hooks/context.ts`, existing two hooks moved | Implemented | `context.ts:24,33`; Grep of `core.ts` for both names: 0 matches |
| M-19 | shared components `components/project-document/`, `components/context-attachments/` | Implemented | stat lists both folders |
| M-20 | new tabs in agent editor and skill detail | Implemented | `AgentEditor/constants.ts:5`, `AgentEditor.tsx:29`; `SkillDetail/constants.ts:1`, `SkillDetail.tsx:78` |
| M-21 | `TraceBody` change | Implemented | `TraceBody.tsx:19-25,64-103,149-156` |
| M-22 | nav item | Implemented | `nav.ts:26` |
| M-23 | `src/lib/ordered-ids.ts` promoted helpers | Implemented | `ordered-ids.ts:4,13,26` |
| M-24 | messages | Implemented | `context.json`, `runs.json:60`, agents.json, skills.json in stat |
| M-25 | e2e flow `09-project-context.flow.json` | Implemented | file exists (Read); ran 1/1 passed |
| M-26 | `ContextSource` enum; `ContextUsage = {agents,skills}` | Implemented | `project-context.ts:9,15-18` |
| M-27 | `ProjectDocument` shape | Implemented | `project-context.ts:21-27` |
| M-28 | `ProjectDocumentList` shape (≤500) | Implemented | `project-context.ts:31-37` `.max(500)` |
| M-29 | `ProjectDocumentDetail = ProjectDocument & {text}` | Implemented | `project-context.ts:40-42` |
| M-30 | `ContextAttachmentsInput` 1024-byte refine, max 500 | Implemented | `project-context.ts:13,46-48` |
| M-31 | `AttachedDocument` | Implemented | `project-context.ts:51-57` |
| M-32 | `InheritedDocument` | Implemented | `project-context.ts:60-63` |
| M-33 | `AgentContext` | Implemented | `project-context.ts:66-72` |
| M-34 | `SkillContext` | Implemented | `project-context.ts:75-82` |
| M-35 | trace: `SpecSkipReason` enum; the three optional fields; `specs_read` unchanged | Implemented | `trace.ts:66,96-102` |
| M-36 | section format string | Implemented | `prompt.ts:64-69` equals the plan string; `assembly.specs` = same string (:182) |
| M-37 | safe path: `^[A-Za-z0-9._/-]+$`, ≤1024 bytes, relative, no empty/./.. segment | Implemented | `document-path.ts:5,17-21`; test domain :23 pass |
| M-38 | no segment starts with `.`, none is node_modules or .git | Implemented | `document-path.ts:22-23` (`.git` starts with `.`); test :23 |
| M-39 | name ends `.md` any case; folder/insights.md rule gives label | Implemented | `document-path.ts:26-33`; test domain :12 |
| M-40 | symlink: same rule on real target relative to clone root | Implemented | `fs-document.source.ts:81,99`; test source :59 (`docs/env.md -> ../.env`) pass |
| M-41 | consequence documented in empty state and `review-execution.md` | Implemented | `context.json:17`; `review-execution.md:185` |
| M-42 | path order: code-point compare, same on server and client | Implemented | `listing.ts:2-4`, client `helpers.ts:13-15,18`; tests domain :102, helpers.test.ts:8 pass |
| M-43 | clone state: not cloned = clone_path null or dir missing; unreadable = exists but unreadable | Implemented | `discover-documents.ts:25-28`, `fs-document.source.ts:38-47`; use-cases test :169 pass |
| M-44 | root always `clonePathFor(owner/name)` of the workspace's repo row | Implemented | `discover-documents.ts:23-26`, `collect-run-context.ts:66-69` |
| S-1.1 | server `contracts/project-context.ts` (new) | Implemented | stat +83 |
| S-1.2 | client `contracts/project-context.ts` (new) | Implemented | stat +83; identical to server copy (Read) |
| S-1.3 | server `contracts/trace.ts` (existing) | Implemented | stat +10 |
| S-1.4 | client `contracts/trace.ts` (existing) | Implemented | stat +10 |
| S-1.5 | server `vendor/shared/index.ts` (existing) | Implemented | `index.ts:22` |
| S-1.6 | client `vendor/shared/index.ts` (existing) | Implemented | `index.ts:22` |
| S-1.7 | `client/src/lib/types.ts` (existing) | Implemented | stat +12; re-exports at `types.ts:37-46` |
| S-1.8 | `server/test/contracts.test.ts` (existing) | Implemented | stat +101 |
| S-1.9 | `client/src/test/fixtures/project-context-effective-tokens.json` (new) | Implemented | stat +19 |
| S-1.10 | re-export the new types from client `lib/types.ts` | Implemented | `types.ts:37-46` ContextSource, ProjectDocument(List/Detail), AgentContext, SkillContext |
| S-1.11 | contract test: legacy trace, full trace, path over 1024 bytes rejected | Implemented | contracts.test.ts:228,236,288 pass |
| S-1.12 | shared AC-11 fixture read by server step-9 test (readFileSync) and client step-13 test | Implemented | use-cases test :189 title cites it; helpers.test.ts:61 "matches the shared fixture"; both pass |
| S-1.13 | verify: contracts test passes incl. `AC-27: a legacy trace without token or skipped fields parses` | Implemented | contracts.test.ts:228; server:unit exit 0 |
| S-1.14 | verify: `diff` of the two project-context.ts → no output | Implemented | Read both files line by line: identical |
| S-1.15 | verify: trace.ts diffs show the same added lines in both copies | Implemented | grep shows same lines (`specs_read_tokens`, `specs_tokens`, `specs_skipped`); both +10 |
| S-2.1 | `reviewer-core/src/prompt.ts` (existing) | Implemented | stat +33 |
| S-2.2 | `reviewer-core/src/review/run.ts` (existing) | Implemented | stat 6 lines; `:60,137` |
| S-2.3 | `reviewer-core/src/index.ts` (existing) | Implemented | `index.ts:18-19` |
| S-2.4 | `reviewer-core/test/prompt.test.ts` (existing) | Implemented | stat 58 lines |
| S-2.5 | `reviewer-core/test/run.test.ts` (existing) | Implemented | stat 33 lines |
| S-2.6 | `server/test/prompt-callers.test.ts` (existing) | Implemented | stat 2 lines |
| S-2.7 | `server/test/prompt-structured.test.ts` (existing) | Implemented | stat 2 lines |
| S-2.8 | `PromptParts.specs` / `ReviewInput.specs` → `ProjectContextDocument[]` | Implemented | `prompt.ts:79`, `run.ts:60` |
| S-2.9 | add/export `formatProjectContext` rendering note, `###` heading, wrapUntrusted('project-context') | Implemented | `prompt.ts:64-69`; `index.ts:18` |
| S-2.10 | push after Repo skeleton; `assembly.specs` same string; omit-when-empty | Implemented | `prompt.ts:160-163,182`; test prompt.test.ts:116,129 |
| S-2.11 | harden `wrapUntrusted`: `/<\s*\/\s*untrusted\s*>/gi` → `<\/untrusted>`, all slots | Implemented | `prompt.ts:33` (single function used by every slot) |
| S-2.12 | update the two server tests passing `specs` strings | Implemented | stat shows both files changed; server:typecheck/unit exit 0 |
| S-2.13 | verify: reviewer-core prompt.test.ts + run.test.ts pass with the named AC-16/17/19/21/33 tests | Implemented | titles at prompt.test.ts:116,129,137,148,157, run.test.ts:169; reviewer-core:unit exit 0 (36 tests) |
| S-2.14 | verify: `npm run typecheck` in reviewer-core → 0 errors | Implemented | reviewer-core:typecheck exit 0 |
| S-2.15 | verify: `pnpm typecheck` in server → 0 errors | Implemented | server:typecheck exit 0 |
| S-2.16 | verify: server prompt-callers + prompt-structured pass | Implemented | server:unit exit 0 (605 passed) |
| S-3.1 | `client/src/lib/hooks/context.ts` (new) | Implemented | stat +120 |
| S-3.2 | `client/src/lib/hooks/context.test.tsx` (new) | Implemented | stat +101 |
| S-3.3 | `client/src/lib/hooks/core.ts` (existing) | Implemented | stat 21 lines changed |
| S-3.4 | `contextKeys` factory | Implemented | `context.ts:17-22` |
| S-3.5 | move useContextFiles/useReindexContext, retype to `ProjectDocumentList`, reindex writes cache | Implemented | `context.ts:24-40` |
| S-3.6 | add useContextFile, useAgentContext, useSetAgentContext, useSkillContext, useSetSkillContext | Implemented | `context.ts:42,53,62,114,118` |
| S-3.7 | PUT full ordered paths, optimistic, scope per owner, invalidate on error | Implemented | `context.ts:86-112` (scope per owner+repo, invalidate in onSettled) |
| S-3.8 | delete the two hooks from `core.ts` | Implemented | Grep `useContextFiles\|useReindexContext` in core.ts: 0 matches |
| S-3.9 | verify: context.test.tsx passes with AC-06 and AC-09 tests | Implemented | context.test.tsx:43,62; client:unit exit 0 |
| S-4.1 | `context/page.tsx` (new) | Implemented | stat +10 |
| S-4.2 | `ProjectContextView.tsx` (new) | Implemented | stat +130 |
| S-4.3 | `ProjectContextView.test.tsx` (new) | Implemented | stat +166 |
| S-4.4 | `ProjectContextView/helpers.ts` (new) | Implemented | stat +52 |
| S-4.5 | `ProjectContextView/helpers.test.ts` (new) | Implemented | stat +34 |
| S-4.6 | `ProjectContextView/styles.ts` (new) | Implemented | stat +31 |
| S-4.7 | `ProjectContextView/index.ts` (new) | Implemented | stat +1 |
| S-4.8 | `DocumentTree/DocumentTree.tsx` (new) | Implemented | stat +60 |
| S-4.9 | `DocumentTree/index.ts` (new) | Implemented | stat +1 |
| S-4.10 | `project-document/DocumentPreview.tsx` (new) | Implemented | stat +44 |
| S-4.11 | `project-document/DocumentPreview.test.tsx` (new) | Implemented | stat +37 |
| S-4.12 | `project-document/styles.ts` (new) | Implemented | stat +25 |
| S-4.13 | `project-document/index.ts` (new) | Implemented | stat +1 |
| S-4.14 | `client/src/vendor/ui/nav.ts` (existing): `context` item `/repos/:repoId/context`, icon FileText | Implemented | `nav.ts:26` |
| S-4.15 | `client/messages/en/context.json` (existing): rewritten, no `.devdigest/specs/` wording | Implemented | Read: no `.devdigest` text; editor strings gone |
| S-4.16 | `client/src/test/render.tsx` (existing): add `context` namespace | Implemented | `render.tsx:16,22` |
| S-4.17 | thin route page | Implemented | `page.tsx` 10 lines (stat) |
| S-4.18 | pure `buildTree(paths)` in code-point order, label and tokens per row | Implemented | `helpers.ts:26-44`; tests helpers.test.ts:8, view :53 |
| S-4.19 | read-only preview via shared DocumentPreview (Markdown, tokens, "Used by N agents · M skills") | Implemented | `DocumentPreview.tsx:29-42` |
| S-4.20 | footer "N files · ≈ T tokens total" | Implemented | `ProjectContextView.tsx:94-97` |
| S-4.21 | notice "showing 500 of N" | Implemented | `ProjectContextView.tsx:98-101` |
| S-4.22 | empty state naming specs/, docs/, insights/, insights.md with rescan button | Implemented | `context.json:17`; `ProjectContextView.tsx:68-78` |
| S-4.23 | error state by code (not_cloned, unreadable), no list, also after failed refetch/rescan | Implemented | `ProjectContextView.tsx:47-59`, `helpers.ts:46-52`; test view :121,:134 |
| S-4.24 | skeleton rows while loading | Implemented | `ProjectContextView.tsx:60-67` |
| S-4.25 | empty state says names with spaces/non-ASCII are skipped | Implemented | `context.json:17` last sentence |
| S-4.26 | verify: context page + project-document tests pass with the named tests | Implemented | titles view :53-159, helpers.test.ts:8, DocumentPreview.test.tsx:26; client:unit exit 0 |
| S-5.1 | `schema/project-context.ts` (new) | Implemented | stat +61 |
| S-5.2 | `db/schema.ts` (existing) | Implemented | `schema.ts:28,49,95` |
| S-5.3 | `migrations/0015_*.sql` (new, generated) | Implemented | `0015_equal_menace.sql` (stat +34) |
| S-5.4 | `meta/0015_snapshot.json` (new, generated) | Implemented | stat +4124 |
| S-5.5 | `meta/_journal.json` (existing, appended by generator) | Implemented | stat +7, no deletions |
| S-5.6 | `agent_context_documents`: columns, FKs cascade, 1024-byte CHECK, position CHECK >=0, PK, two indexes | Implemented | `schema/project-context.ts:13-36`; migration :1-11,25-27,31-32 |
| S-5.7 | `skill_context_documents`: same with skill_id FK | Implemented | `schema/project-context.ts:38-61`; migration :13-23,28-30,33-34 |
| S-5.8 | both exported from schema barrel and `schema` object | Implemented | `schema.ts:28,49,95` |
| S-5.9 | `pnpm db:generate` run, generated files kept as generated | Implemented | generator-style name, snapshot and journal entry present; no hand edits visible (stat) |
| S-5.10 | verify: `pnpm typecheck` → 0 errors | Implemented | server:typecheck exit 0 |
| S-5.11 | verify: exactly one `0015_*.sql` | Implemented | stat shows one 0015 sql |
| S-5.12 | verify: `grep -c 'CREATE TABLE'` → 2 | Implemented | Read: lines 1 and 13 only |
| S-5.13 | verify: migrations diff only new files + `_journal.json` | Implemented | stat |
| S-5.14 | verify: migration applied by the `.it.test` lane | Implemented | server:integration exit 0; startPg applies migrations; project-context.it ran |
| S-6.1 | `contained-read.ts` (existing) | Implemented | stat +83/-… |
| S-6.2 | `contained-read.test.ts` (existing) | Implemented | stat 48 lines |
| S-6.3 | `adapters/mocks.ts` (existing) | Implemented | stat 4 lines |
| S-6.4 | `resolveContainedFile(root, rel, {maxBytes})` with reasons missing/refused/too_large/unreadable | Implemented | `contained-read.ts:30-55` |
| S-6.5 | `readContainedText` strict UTF-8, NUL → unreadable | Implemented | `contained-read.ts:65-80` |
| S-6.6 | `readContainedFile` behaviour kept by delegating | Implemented | `contained-read.ts:87-99` |
| S-6.7 | `cloneRoot?: string` in `MockGitOptions` | Implemented | `mocks.ts:316,327` |
| S-6.8 | verify: contained-read + git-adapter-safety pass, AC-22 and AC-20 cases | Implemented | contained-read.test.ts:92,101; server:unit exit 0 |
| S-7.1 | `domain/constants.ts` (new) | Implemented | stat +12 |
| S-7.2 | `domain/document-path.ts` (new) | Implemented | stat +35 |
| S-7.3 | `domain/effective-documents.ts` (new) | Implemented | stat +37 |
| S-7.4 | `domain/run-budget.ts` (new) | Implemented | stat +28 |
| S-7.5 | `domain/listing.ts` (new) | Implemented | stat +13 |
| S-7.6 | `domain/errors.ts` (new) | Implemented | stat +17 |
| S-7.7 | `kernel/errors.ts` (existing) | Implemented | `errors.ts:27` |
| S-7.8 | `http/error-status.ts` (existing) | Implemented | `error-status.ts:27` |
| S-7.9 | `server/test/project-context-domain.test.ts` (new) | Implemented | stat +113 |
| S-7.10 | constants RUN_BUDGET 12000, MAX_DOCUMENT_BYTES 256 KB, LIST_LIMIT 500, SOFT_CAP 4000, SCANNED_FOLDERS | Implemented | `constants.ts:2,4,6,8,12` (plus MAX_PATH_BYTES) |
| S-7.11 | `classifyDocumentPath` implementing the safe-path rules | Implemented | `document-path.ts:16-35` |
| S-7.12 | `mergeEffective(own, skillsInOrder)` first position wins, remembers origin | Implemented | `effective-documents.ts:18-37` |
| S-7.13 | `selectWithinBudget(docs, budget)` skip non-fitting, keep going | Implemented | `run-budget.ts:12-27` |
| S-7.14 | `comparePaths` code-point, sort and cap with `total_found` | Implemented | `listing.ts:2-13` |
| S-7.15 | domain errors repoNotCloned, cloneUnreadable, documentNotFound, invalidAttachments | Implemented | `errors.ts:3,7,11,15` |
| S-7.16 | verify: project-context-domain.test.ts passes with the eight named tests | Implemented | titles domain :12,23,40,52,70,82,93,102; server:unit exit 0 |
| S-8.1 | `application/ports.ts` (new) | Implemented | stat +110 |
| S-8.2 | `infrastructure/fs-document.source.ts` (new) | Implemented | stat +109 |
| S-8.3 | `infrastructure/cached-document-tokens.ts` (new) | Implemented | stat +36 |
| S-8.4 | `infrastructure/drizzle-context-attachments.repository.ts` (new) | Implemented | stat +126 |
| S-8.5 | `infrastructure/drizzle-context-usage.read-model.ts` (new) | Implemented | stat +76 |
| S-8.6 | `infrastructure/reviewer-core-context.serializer.ts` (new) | Implemented | stat +9 |
| S-8.7 | `infrastructure/attachment-store.error.ts` (new) | Implemented | stat +27 |
| S-8.8 | `server/test/project-context-source.test.ts` (new) | Implemented | stat +142 |
| S-8.9 | ports: RepoLookup, CloneLocator, AgentLookup, SkillOwnership, DocumentSource, DocumentTokens, ContextAttachmentRepository, ContextUsageReader, ContextSerializer | Implemented | `ports.ts:11,16,21,28,51,60,73,102,107` (extra `checkRoot`, `TokenCounter`) |
| S-8.10 | walk with readdir withFileTypes, skip hidden, node_modules, symlinked folders | Implemented | `fs-document.source.ts:58,68-72` |
| S-8.11 | keep file only if resolve ok, ≤256 KB and real target also classifies | Implemented | `fs-document.source.ts:76-82` |
| S-8.12 | `read` applies the same two checks before readContainedText | Implemented | `fs-document.source.ts:93-107` |
| S-8.13 | clone root missing → typed `missing`, unreadable → `unreadable` | Implemented | `fs-document.source.ts:38-51` |
| S-8.14 | cached tokens: listing only, keyed by real path, size, mtime; `forget` per clone | Implemented | `cached-document-tokens.ts:19-35` |
| S-8.15 | `ORDER BY position, path`, workspace in every WHERE | Implemented | `repository.ts:15-22,40-47,72-79` |
| S-8.16 | replace in one transaction locking owner row FOR UPDATE, then delete, insert | Implemented | `repository.ts:63-85` `.for('update')` |
| S-8.17 | DB errors wrapped so parameters do not reach logs | Implemented | `repository.ts:87-89` throws `AttachmentStoreError` (file +27 lines); wrapper body not read |
| S-8.18 | usage read-model: M distinct enabled skills; N distinct agents direct or via linked enabled skill | Implemented | `usage.read-model.ts:15-66` |
| S-8.19 | serializer calls `formatProjectContext` | Implemented | `serializer.ts:7` |
| S-8.20 | verify: project-context-source.test.ts passes with five named tests | Implemented | titles source :48,59,108,117,130; server:unit log shows NFR-03 1467 ms, AC-34 pass |
| S-9.1 | `application/discover-documents.ts` (new) | Implemented | stat +31 |
| S-9.2 | `application/list-documents.ts` (new) | Implemented | stat +61 |
| S-9.3 | `application/get-document.ts` (new) | Implemented | stat +48 |
| S-9.4 | `application/rescan-documents.ts` (new) | Implemented | stat +24 |
| S-9.5 | `application/agent-context.ts` (new) | Implemented | stat +148 |
| S-9.6 | `application/skill-context.ts` (new) | Implemented | stat +71 |
| S-9.7 | `application/collect-run-context.ts` (new) | Implemented | stat +95 |
| S-9.8 | `server/test/project-context-use-cases.test.ts` (new) | Implemented | stat +373 |
| S-9.9 | `discoverDocuments`: repo or not_found; null/missing → repo_not_cloned; unreadable → repo_clone_unreadable; scan, sort, cap, tokens | Implemented | `discover-documents.ts:23-30` does scan+sort; cap and tokens are applied in `ListProjectDocuments` (`list-documents.ts:42-46`), uncapped entries kept for attach checks (plan Risks assumption) |
| S-9.10 | `ListProjectDocuments`: usage, `tokens_total` over listed | Implemented | `list-documents.ts:43-59` |
| S-9.11 | `GetProjectDocument`: path must be discoverable else not_found; returns text | Implemented | `get-document.ts:30-46` |
| S-9.12 | `RescanProjectDocuments`: forget then list | Implemented | `rescan-documents.ts:17-22` |
| S-9.13 | Get/SetAgentContext: workspace check, missing rows, inherited deduped, total, Set validates full list | Implemented | `agent-context.ts:60-148` |
| S-9.14 | Get/SetSkillContext | Implemented | `skill-context.ts:20-71` |
| S-9.15 | skill `serialized` = serialize over present docs in order, null when none | Implemented | `skill-context.ts:35-46` |
| S-9.16 | `CollectRunContext`: merged own + skills' of that repo, read via DocumentSource, reasons, tokens on read text, budget | Implemented | `collect-run-context.ts:45-94` |
| S-9.17 | no LLM port anywhere in the module | Implemented | Read of `ports.ts` and all application files: none; test use-cases :363 |
| S-9.18 | verify: project-context-use-cases.test.ts passes with the named tests | Implemented | titles use-cases :158,169,189,214,228,236,254,263,273,289,298,326,341; server:unit exit 0 |
| S-10.1 | `http/schemas.ts` (new) | Implemented | stat +5 |
| S-10.2 | `http/dto.ts` (new) | Implemented | stat +60 |
| S-10.3 | `http/routes.ts` (new) | Implemented | stat +156 |
| S-10.4 | `project-context/index.ts` (new) | Implemented | stat +83 |
| S-10.5 | `composition.ts` (existing) | Implemented | stat +11 |
| S-10.6 | schemas: IdParams, RepoQuery, FileQuery | Implemented | `schemas.ts:3,5` RepoQuery/FileQuery (path 1..1024); IdParams reused from `_shared/schemas` (`routes.ts:11`) |
| S-10.7 | dto: domain → contract | Implemented | `dto.ts` +60, imported at `routes.ts:17-22` |
| S-10.8 | routes with response schema, one use case per handler, workspace from getContext | Implemented | `routes.ts:42-155` |
| S-10.9 | `createProjectContextModule({db,repos,agents,skills,clones,tokenizer})` → `{routes, facade}` | Implemented | `index.ts:39-46,77-82` |
| S-10.10 | composition entry after agents, skills, repos; routes after `skills.routes` | Implemented | `composition.ts:84-91,111-112` |
| S-10.11 | verify: `pnpm typecheck` → 0 errors | Implemented | server:typecheck exit 0 |
| S-10.12 | verify: routes-smoke.test.ts passes | Implemented | server:unit log lists routes-smoke (6 tests) passed |
| S-10.13 | verify: `pnpm arch:check` → no new violations | Implemented | server:arch-check exit 0, 0 errors; warnings legacy only |
| S-10.14 | verify: check-layers.mjs → no new error-level violation | Implemented | server:check-layers exit 0 "OK" |
| S-11.1 | `server/test/project-context.it.test.ts` (new) | Implemented | stat +335; 14 tests passed |
| S-11.2 | Testcontainers + temp fixture clone via `MockGitClient({cloneRoot})`, clone_path set | Implemented | it test :182 `cloneRoot`; `clonePath` set (:175) |
| S-11.3 | list for AC-01 fixture, usage (disabled skill not counted), rescan picks new file, stub provider no call | Implemented | it :147,251,208 |
| S-11.4 | clone_path null → repo_not_cloned; path set but no dir → repo_not_cloned | Implemented | it :200 |
| S-11.5 | attach stores repo+path only, versions unchanged, no new version rows | Implemented | it :217-246 |
| S-11.6 | order stored and returned; agent tokens_total over own + inherited | Implemented | it :223-226,251-259 |
| S-11.7 | symlink, env.md→../.env, .txt, 257 KB refused on attach | Implemented | it :279-288 |
| S-11.8 | negative file reads → 404, outside content not in response | Implemented | it :290-295 |
| S-11.9 | foreign agent/skill context GET → 404 | Implemented | it :301-303 |
| S-11.10 | foreign agent/skill/repo and undiscovered path on PUT rejected, no row | Implemented | it :306-322 |
| S-11.11 | detach of a missing path | Implemented | it :266-277 |
| S-11.12 | 501 documents | Implemented | it :162-166 |
| S-11.13 | NFR-03 cold cache, fresh app, tokenizer warmed, retry 1, <2 s | Implemented | it :168-198 |
| S-11.14 | deleting agent/skill removes its rows | Implemented | it :327-329 (deletes agent and skill; row-count assertions follow); suite passed |
| S-11.15 | verify: `vitest list` lists the AC-NN tests | Implemented | titles collected by Grep (14 `AC-/NFR-` tests); suite ran, not only listed |
| S-12.1 | `client/src/lib/ordered-ids.ts` (new) | Implemented | stat +33 |
| S-12.2 | `client/src/lib/ordered-ids.test.ts` (new) | Implemented | stat +25 |
| S-12.3 | SkillsTab `helpers.ts` (existing) | Implemented | stat -32 |
| S-12.4 | SkillsTab `helpers.test.ts` (existing) | Implemented | stat 31 lines |
| S-12.5 | SkillsTab `SkillsTab.tsx` (existing) | Implemented | `SkillsTab.tsx:8` imports from `@/lib/ordered-ids` |
| S-12.6 | promote `setLinked`, `stepBy`, `moveTo` | Implemented | `ordered-ids.ts:4,13,26` |
| S-12.7 | move their tests | Implemented | ordered-ids.test.ts +25; helpers.test.ts reduced |
| S-12.8 | update SkillsTab imports, delete old copies | Implemented | `SkillsTab.tsx:8`; helpers.ts -32 lines |
| S-12.9 | verify: ordered-ids + SkillsTab tests pass | Implemented | client:unit exit 0 |
| S-13.1 | `ContextAttachments.tsx` (new) | Implemented | stat +199 |
| S-13.2 | `ContextAttachments.test.tsx` (new) | Implemented | stat +204 |
| S-13.3 | `context-attachments/helpers.ts` (new) | Implemented | stat +97 |
| S-13.4 | `context-attachments/helpers.test.ts` (new) | Implemented | stat +88 |
| S-13.5 | `context-attachments/constants.ts` (new) | Implemented | stat +2 |
| S-13.6 | `context-attachments/styles.ts` (new) | Implemented | stat +46 |
| S-13.7 | `context-attachments/index.ts` (new) | Implemented | stat +1 |
| S-13.8 | `AttachmentRow/AttachmentRow.tsx` (new) | Implemented | stat +125 |
| S-13.9 | `AttachmentRow/index.ts` (new) | Implemented | stat +1 |
| S-13.10 | `PreviewDrawer/PreviewDrawer.tsx` (new) | Implemented | stat +56 |
| S-13.11 | `PreviewDrawer/index.ts` (new) | Implemented | stat +1 |
| S-13.12 | `NoRepositoryState/NoRepositoryState.tsx` (new) | Implemented | stat +31 |
| S-13.13 | `NoRepositoryState/index.ts` (new) | Implemented | stat +1 |
| S-13.14 | `client/messages/en/context.json` (existing) | Implemented | `context.json:38-64` attachments keys |
| S-13.15 | rows: own attached in saved order (missing greyed with Detach), then other discovered not inherited | Implemented | `helpers.ts:19-45`; `ContextAttachments.tsx:101-102,164-165` |
| S-13.16 | checkbox, path, source label, Preview per row | Implemented | `AttachmentRow.tsx` (125 lines; row rendered at `ContextAttachments.tsx:112-127`); test :86 asserts them |
| S-13.17 | badge "N of M attached" (N own non-missing, M discovered) | Implemented | `ContextAttachments.tsx:137`, `helpers.ts:70-72` |
| S-13.18 | filter field, case-insensitive substring, view only | Implemented | `ContextAttachments.tsx:141-147`, `helpers.ts:48-51` |
| S-13.19 | reorder by drag handle and Alt+arrows | Implemented | `ContextAttachments.tsx:104-127`; tests :101,110 |
| S-13.20 | "≈ N tokens" from effectiveTokens, "over 4K soft cap" above SOFT_CAP_TOKENS | Implemented | `ContextAttachments.tsx:98,151-153`, `helpers.ts:74` |
| S-13.21 | optional read-only "From skills" with skill name per row | Implemented | `ContextAttachments.tsx:167-181` |
| S-13.22 | no-repository state with message and picker from `useActiveRepo().repos` (setRepoId) | Implemented | `NoRepositoryState.tsx:10-27` |
| S-13.23 | `PreviewDrawer` Drawer + DocumentPreview, tokens, usage, Attach/Attached toggle | Implemented | `PreviewDrawer.tsx:36-53` |
| S-13.24 | pure helpers buildRows, filterRows, effectiveTokens, attachedCount with tests; effectiveTokens test uses shared fixture | Implemented | `helpers.ts:19,48,57,70`; helpers.test.ts:28,52,61,66 |
| S-13.25 | verify: context-attachments tests pass with named tests | Implemented | titles ContextAttachments.test.tsx:86-191, helpers.test.ts:61; client:unit exit 0 |
| S-14.1 | `AgentEditor/constants.ts` (existing) | Implemented | `constants.ts:5` |
| S-14.2 | `AgentEditor/AgentEditor.tsx` (existing) | Implemented | `AgentEditor.tsx:10,29` |
| S-14.3 | agent `ContextTab/ContextTab.tsx` (new) | Implemented | stat +22 |
| S-14.4 | agent `ContextTab/ContextTab.test.tsx` (new) | Implemented | stat +101 |
| S-14.5 | agent `ContextTab/index.ts` (new) | Implemented | stat +1 |
| S-14.6 | `SkillDetail/constants.ts` (existing) | Implemented | `constants.ts:1` |
| S-14.7 | `SkillDetail/SkillDetail.tsx` (existing) | Implemented | `SkillDetail.tsx:12,78` |
| S-14.8 | skill `ContextTab/ContextTab.tsx` (new) | Implemented | stat +37 |
| S-14.9 | skill `ContextTab/ContextTab.test.tsx` (new) | Implemented | stat +84 |
| S-14.10 | skill `ContextTab/styles.ts` (new) | Implemented | stat +22 |
| S-14.11 | skill `ContextTab/index.ts` (new) | Implemented | stat +1 |
| S-14.12 | `client/messages/en/agents.json` (existing) | Implemented | stat +1 |
| S-14.13 | `client/messages/en/skills.json` (existing) | Implemented | stat +1 |
| S-14.14 | agent tab `context` using useActiveRepo, useContextFiles, useAgentContext, useSetAgentContext, with "From skills" | Implemented | agent `ContextTab.tsx:10-20` + shared panel From skills |
| S-14.15 | skill tab with "Any agent using this skill inherits these documents." | Implemented | skill `ContextTab.tsx:20` |
| S-14.16 | "Serializes as" block showing `serialized` when at least one document attached | Implemented | skill `ContextTab.tsx:17,27-34`; tests :61,69 |
| S-14.17 | tab labels in agents.json / skills.json | Implemented | stat +1 each; tabs registered (`constants.ts`) |
| S-14.18 | verify: AgentEditor and SkillDetail tests pass with named tests | Implemented | agent :54-90, skill :51-76; client:unit exit 0 |
| S-15.1 | reviews `application/ports.ts` (existing) | Implemented | `ports.ts:98-117` |
| S-15.2 | `reviews/run-executor.ts` (existing) | Implemented | stat 65 lines |
| S-15.3 | `reviews/service.ts` (existing) | Implemented | `service.ts:48,61` |
| S-15.4 | `reviews/index.ts` (existing) | Implemented | `index.ts:39,51` |
| S-15.5 | `composition.ts` (existing) | Implemented | `composition.ts:98` |
| S-15.6 | `server/test/review-project-context.test.ts` (new) | Implemented | stat +282; 13 tests passed |
| S-15.7 | add `ReviewProjectContext` structural copy of collectForRun to ports | Implemented | `ports.ts:112-117` |
| S-15.8 | `ReviewRunExecutor` option `projectContext?` | Implemented | `run-executor.ts:78` |
| S-15.9 | in runOneAgent after skills: collect for pull.repoId; exception → one info line, run continues | Implemented | `run-executor.ts:278-284,436-450` |
| S-15.10 | one info line per skipped document naming path and reason | Implemented | `run-executor.ts:451` |
| S-15.11 | summary line `project context: N read · M skipped · ≈T tokens` when effective documents exist | Implemented | `run-executor.ts:452-455`; test NFR-06 |
| S-15.12 | pass `specs` (path + text) only when documents were read | Implemented | `run-executor.ts:310-312` |
| S-15.13 | write specs_read, specs_read_tokens, specs_tokens, specs_skipped into the trace | Implemented | `run-executor.ts:393-394,22-31` |
| S-15.14 | `createReviewsModule` accepts `projectContext` | Implemented | `reviews/index.ts:39,51` |
| S-15.15 | `composition.ts` passes `projectContext.facade` | Implemented | `composition.ts:98` |
| S-15.16 | verify: review-project-context, review-intent, review-skills pass with named tests | Implemented | titles review-project-context.test.ts:124-273; server:unit exit 0 |
| S-16.1 | `server/test/project-context-run.it.test.ts` (new) | Implemented | stat +341; 13 tests passed |
| S-16.2 | stored `prompt_assembly.specs` and `specs_read` | Implemented | run.it :191-200 |
| S-16.3 | AC-10: headings in the provider's user message follow the new order after PUT | Implemented | run.it :212-221 |
| S-16.4 | no attachments → specs null | Implemented | run.it :225 |
| S-16.5 | AC-19: all attached documents deleted → no section, specs null | Implemented | run.it :234 |
| S-16.6 | deleted attached file → run done, skipped missing, persisted log names it | Implemented | run.it :252-261 |
| S-16.7 | 8000/6000/3000 → first and third read, second over budget | Implemented | run.it :264 |
| S-16.8 | provider call count equal with and without attachments | Implemented | run.it :273-280 |
| S-16.9 | stored specs equals the section in the provider's user message | Implemented | run.it :202 (AC-26) |
| S-16.10 | run on a second repository: no section, no skipped entry | Implemented | run.it :296 |
| S-16.11 | single-pass and two-file map-reduce over budget: specs_tokens ≤ 12000, same section every call | Implemented | run.it :306 |
| S-16.12 | agent tab `tokens_total` equals trace `specs_tokens` | Implemented | run.it :325 (NFR-04) |
| S-16.13 | persisted log contains the summary line | Implemented | run.it :334-339 |
| S-16.14 | wait for the `run_traces` row itself | Implemented | run.it :117-120 `vi.waitFor` on `t.runTraces` |
| S-16.15 | verify: `vitest list` lists the tests | Implemented | titles at run.it :191-334 (13); suite ran and passed |
| S-17.1 | `TraceBody.tsx` (existing) | Implemented | stat 58 lines |
| S-17.2 | `TraceBody.test.tsx` (new) | Implemented | stat +109 |
| S-17.3 | `RunTraceDrawer/styles.ts` (existing) | Implemented | stat +6 |
| S-17.4 | `client/messages/en/runs.json` (existing) | Implemented | `runs.json:60` |
| S-17.5 | "Specs read" row: path with `≈ N tokens`, total from specs_tokens, skipped list with reason text | Implemented | `TraceBody.tsx:69-100` |
| S-17.6 | "none" when specs_read empty and nothing skipped | Implemented | `TraceBody.tsx:66-68`; tests :67,75,104 |
| S-17.7 | `specs` PromptBlock keeps position, label "Project context — attached specs", meta specs_tokens | Implemented | `TraceBody.tsx:149-156`; `runs.json:60` |
| S-17.8 | verify: RunTraceDrawer tests pass with AC-25/26/27/28/32 | Implemented | TraceBody.test.tsx:35,53,67,75,82; client:unit exit 0 |
| S-18.1 | `e2e/specs/09-project-context.flow.json` (new) | Implemented | Read; stat +14 |
| S-18.2 | `e2e/docs/how-e2e-works.md` (existing) | Implemented | `how-e2e-works.md:92` row 09 |
| S-18.3 | flow opens the page from the sidebar for the seeded repo, asserts page title and "not cloned" text | Partial | flow opens via sidebar and asserts not-cloned text (flow :7,:10-11) and absence of list; it asserts the error title, not the page title "Project Context" (implementer-reported deviation). Accepted open by the user: the sidebar link carries the same text, so a title assertion would not tell the page from the link. Verdict unchanged |
| S-18.4 | verify: `cd e2e && npm run typecheck` → 0 errors | Implemented | e2e:typecheck exit 0 |
| S-18.5 | verify: flow runs with `E2E_ONLY=09 ./scripts/e2e.sh` | Implemented | e2e:flows exit 0, "PASS Project Context page…", "1/1 flows passed" (e2e_flows.log:197-199) |
| S-19.1 | `server/docs/review-execution.md` (existing) | Implemented | stat 153 lines; project-context section incl. path set (`:185`) |
| S-19.2 | `server/docs/run-events-and-trace.md` (existing) | Implemented | stat 44 lines; Grep `specs_tokens\|Project context`: 4 matches |
| S-19.3 | `server/README.md` (existing) | Implemented | stat +21; Grep 2 matches |
| S-19.4 | `reviewer-core/docs/review-engine.md` (existing) | Implemented | stat 50 lines; Grep 3 matches; `:71` ProjectContextDocument |
| S-19.5 | `reviewer-core/README.md` (existing) | Implemented | `README.md:34-43` specs now passed, format described |
| S-19.6 | `client/README.md` (existing) | Implemented | stat 26 lines |
| S-19.7 | verify: grep matches in run-events-and-trace.md and review-engine.md; no "not passed" left for `specs` | Implemented | Grep: matches 4 and 3; remaining "not passed" lines are for `memory` only (`review-engine.md:26`, `README.md:38`) |
| T-1 | per-group suites: typecheck, arch:check, check-layers, architecture.test.ts + shared-imports.test.ts | Implemented | pack: server:typecheck, arch-check, check-layers, client:typecheck, client:architecture-tests, reviewer-core:typecheck/unit all exit 0 (run once at the end, not per group) |
| T-2 | end-of-run `vitest run .it.test` (Docker) incl. both new it suites and migration 0015 | Implemented | server:integration exit 0, 19 files, project-context.it (14) and project-context-run.it (13) passed |
| T-3 | `E2E_ONLY=09 ./scripts/e2e.sh` | Implemented | e2e:flows exit 0, flow 09 PASS |
| T-4 | then the full `./scripts/e2e.sh` because labels in runs.json / context.json changed | Implemented | `docs/homework/hw5/evidence/6/e2e-full.log`: flows 01-09 listed (:59-:2101), nine PASS lines (:2236-2244), "9/9 flows passed" (:2246), then stack teardown. The log has no exit-code line; exit 0 and HEAD afb8917 are stated by the coordinator. Earlier pass (pack, flow 09 only) was Missing |
| T-5 | new reviewer-core tests AC-16, 17, 19, 21 (case/whitespace), 33 | Implemented | prompt.test.ts:116,129,137,148,157; run.test.ts:169 |
| T-6 | new server unit tests (contracts, contained-read, domain, source, use-cases, review-project-context) with listed AC/NFR names | Implemented | titles listed by Grep in all six files cover every listed id; server:unit exit 0 |
| T-7 | new server it tests (project-context.it: AC-01,03,06,07,09,10,11,15,22,30,31,34,NFR-03; run.it list) | Implemented | titles present; AC-03 and AC-10 are folded into the titles of the AC-11 test (:251) and AC-09 test (:217) rather than own tests; both suites passed |
| T-8 | new client tests (hooks, view, helpers, DocumentPreview, ordered-ids, ContextAttachments, tabs, TraceBody) | Implemented | titles listed by Grep for every named id; client:unit exit 0 |
| T-9 | e2e: one flow `09-project-context` (AC-07 on seeded repo) | Implemented | flow file and pass (e2e_flows.log:197) |

### Traceability (AC → step → test → commit)
| AC/NFR | steps | test or check | commit | verdict |
|---|---|---|---|---|
| AC-01 | 1,4,7,8,10,11 | contracts.test.ts:261; project-context-domain.test.ts:12; project-context-source.test.ts:48; project-context.it.test.ts:147; ProjectContextView.test.tsx:53 | fece6eb, 1fc40e8, 770a53f, 73b9c42 | Implemented |
| AC-02 | 4,9,10 | ProjectContextView.test.tsx:70; project-context-use-cases.test.ts:353 | 1fc40e8, 73b9c42 | Implemented |
| AC-03 | 1,4,8,9,11 | contracts.test.ts:288; use-cases :158; DocumentPreview.test.tsx:20; ProjectContextView.test.tsx:81; it :251 (inside AC-11 title) | fece6eb, 1fc40e8, 73b9c42 | Implemented |
| AC-04 | 1,4,9 | ProjectContextView.test.tsx:89 | fece6eb, 1fc40e8, 73b9c42 | Implemented |
| AC-05 | 4 | ProjectContextView.test.tsx:95 | 1fc40e8 | Implemented |
| AC-06 | 3,4,8,9,10,11 | context.test.tsx:43; ProjectContextView.test.tsx:108; project-context.it.test.ts:208 | 1fc40e8, 73b9c42 | Implemented |
| AC-07 | 4,7,9,10,11,18 | use-cases :169; source :78; it :200; ProjectContextView.test.tsx:121,134; e2e flow 09 (e2e_flows.log:194) | 1fc40e8, 770a53f, 73b9c42, afb8917 | Implemented |
| AC-08 | 9,13,14 | ContextAttachments.test.tsx:86; helpers.test.ts:28; agent ContextTab.test.tsx:54 | 73b9c42, 8fdcb76 | Implemented |
| AC-09 | 3,5,8,9,10,11,14 | context.test.tsx:62; it :217; agent ContextTab.test.tsx:63 | 1fc40e8, 770a53f, 73b9c42, 8fdcb76 | Implemented |
| AC-10 | 5,8,9,11,12,13,16 | it :217 (in AC-09 title); use-cases :319; ContextAttachments.test.tsx:101,110; run.it :212 | 770a53f, 73b9c42, 8fdcb76, 8ffce8b | Implemented |
| AC-11 | 1,3,9,11,13,14 | use-cases :189; helpers.test.ts:61; ContextAttachments.test.tsx:120; agent ContextTab.test.tsx:74; it :251 | fece6eb, 1fc40e8, 73b9c42, 8fdcb76 | Implemented |
| AC-12 | 13 | ContextAttachments.test.tsx:129; helpers.test.ts:84 | 8fdcb76 | Implemented |
| AC-13 | 13 | ContextAttachments.test.tsx:139; helpers.test.ts:52 | 8fdcb76 | Implemented |
| AC-14 | 9,13 | ContextAttachments.test.tsx:151 | 73b9c42, 8fdcb76 | Implemented |
| AC-15 | 5,9,10,11,12,13,14 | skill ContextTab.test.tsx:51; it :237 | 770a53f, 73b9c42, 8fdcb76 | Implemented |
| AC-16 | 2,9,14 | prompt.test.ts:157; use-cases :273; skill ContextTab.test.tsx:61,69 | c78b8d1, 73b9c42, 8fdcb76 | Implemented |
| AC-17 | 2,15,16,19 | prompt.test.ts:116; review-project-context.test.ts:124; run.it :191 | c78b8d1, 8ffce8b, afb8917 | Implemented |
| AC-18 | 7,9 | domain :52,64; use-cases :214 | 770a53f, 73b9c42 | Implemented |
| AC-19 | 2,15,16 | prompt.test.ts:129; review-project-context.test.ts:143,153; run.it :225,234 | c78b8d1, 8ffce8b | Implemented |
| AC-20 | 6,9,15,16 | contained-read.test.ts:101; use-cases :228,236,254; review-project-context.test.ts:173,186; run.it :252 | 770a53f, 73b9c42, 8ffce8b | Implemented |
| AC-21 | 2,7 | prompt.test.ts:137,148; domain :40 | c78b8d1, 770a53f | Implemented |
| AC-22 | 6,7,8,11 | contained-read.test.ts:92; domain :23; source :59; it :279,290,301 | 770a53f, 73b9c42 | Implemented |
| AC-23 | 7,9,16 | domain :70; use-cases :263; run.it :264 | 770a53f, 73b9c42, 8ffce8b | Implemented |
| AC-24 | 9,15,16 | use-cases :363; review-project-context.test.ts:195; run.it :273 | 73b9c42, 8ffce8b | Implemented |
| AC-25 | 1,15,17,19 | contracts.test.ts:236; review-project-context.test.ts:214; TraceBody.test.tsx:35 | fece6eb, 8ffce8b, c0d4208, afb8917 | Implemented |
| AC-26 | 16,17 | run.it :202; TraceBody.test.tsx:53 | 8ffce8b, c0d4208 | Implemented |
| AC-27 | 1,17 | contracts.test.ts:228; TraceBody.test.tsx:67 | fece6eb, c0d4208 | Implemented |
| AC-28 | 17 | TraceBody.test.tsx:75; review-project-context.test.ts:230 | c0d4208 | Implemented |
| AC-29 | 9,15,16 | use-cases :289; review-project-context.test.ts:240; run.it :296 | 73b9c42, 8ffce8b | Implemented |
| AC-30 | 9,10,11 | use-cases :298; it :306 | 73b9c42 | Implemented |
| AC-31 | 9,11,13 | use-cases :326; it :266; ContextAttachments.test.tsx:170 | 73b9c42, 8fdcb76 | Implemented |
| AC-32 | 1,15,17 | contracts.test.ts:250; review-project-context.test.ts:247; TraceBody.test.tsx:82,104 | fece6eb, 8ffce8b, c0d4208 | Implemented |
| AC-33 | 2,15 | run.test.ts:169; review-project-context.test.ts:263 | c78b8d1, 8ffce8b | Implemented |
| AC-34 | 1,4,7,8,11 | contracts.test.ts:273; domain :93,102; source :108; it :162; ProjectContextView.test.tsx:159; helpers.test.ts:8 | fece6eb, 1fc40e8, 770a53f, 73b9c42 | Implemented |
| AC-35 | 13,14 | ContextAttachments.test.tsx:183; agent ContextTab.test.tsx:82; skill ContextTab.test.tsx:76 | 8fdcb76 | Implemented |
| AC-36 | 9,13,14 | use-cases :341; ContextAttachments.test.tsx:191; agent ContextTab.test.tsx:90 | 73b9c42, 8fdcb76 | Implemented |
| NFR-01 | 15,16 | review-project-context.test.ts:208; run.it :286 | 8ffce8b | Implemented |
| NFR-02 | 7,15,16 | domain :82; run.it :306 | 770a53f, 8ffce8b | Implemented |
| NFR-03 | 8,11 | source :117; it :168 | 73b9c42 | Implemented |
| NFR-04 | 8,9,16 | source :130; run.it :325 | 73b9c42, 8ffce8b | Implemented |
| NFR-05 | 4 | DocumentPreview.test.tsx:26 | 1fc40e8 | Implemented |
| NFR-06 | 15,16 | review-project-context.test.ts:273; run.it :334 | 8ffce8b | Implemented |

### Open rows
- No AC or NFR traceability row is open: each has steps, a test, a commit and verdict Implemented.
- T-4 is closed: the full e2e log shows 9/9 flows passed (see its row).
- Item rows still not Implemented. The user accepted all three as open (accepted open, not closed); the verdicts are unchanged and the status rules still give `gaps` because S-18.3 is Partial:
  - S-18.3 — Partial, accepted open by the user: flow 09 asserts the error title and not-cloned text, not the page title "Project Context", because the sidebar link carries the same text.
  - C-12 — Not verifiable, accepted open by the user: the pack does not record `DATABASE_URL=…` on the vitest commands; the exact command lines would decide it.
  - C-15 — Not verifiable, accepted open by the user: no evidence of who made the commits or that nothing was pushed or switched; a run-plan log or reflog would decide it.

### Unplanned changes
- `e2e/README.md` — changed (one line; step 18 lists only the flow and `e2e/docs/how-e2e-works.md`)
- `server/docs/README.md` — changed (step 19 does not list it)
- `client/src/app/repos/[repoId]/context/_components/ProjectContextView/constants.ts` — added (step 4 does not list it)
- `client/src/app/repos/[repoId]/context/_components/ProjectContextView/_components/DocumentTree/styles.ts` — added (step 4 lists only DocumentTree.tsx and index.ts)
- `client/src/components/context-attachments/_components/AttachmentRow/styles.ts` — added (step 13 lists only `*.tsx` and `index.ts` there)
- `client/src/components/context-attachments/_components/NoRepositoryState/styles.ts` — added (same)

### Claims not backed by evidence
- implementers: "no 'Criteria without a test'" — not shown for the spec's e2e Verify of AC-26 ("e2e — text equals stored `prompt_assembly.specs`"): no e2e test exists; the plan's Recommendations substitute run.it :202 plus TraceBody.test.tsx:53 (AC-26). Every other criterion has a named test (traceability above).
- G9: "flow asserts the error title instead of the page title" — confirmed by `09-project-context.flow.json:10`; S-18.3 is Partial for that reason.
- G3 "mutation scope per owner+repo" — confirmed, `context.ts:93,99` (S-3.7).
- G5 "`DocumentSource.checkRoot` added; `discoverDocuments` returns uncapped entries; capping in `ListProjectDocuments`" — confirmed (`ports.ts:57`, `discover-documents.ts:29`, `list-documents.ts:42`); S-9.9, S-8.9.
- G7 "optional trace fields only when the agent had effective documents" — confirmed, `run-executor.ts:25`.
- AC-15 "skill version unchanged proven only in the server integration suite" — confirmed, `project-context.it.test.ts:237-246`; it ran in Docker (server:integration exit 0).
- Full e2e suite (T-4): now shown by `docs/homework/hw5/evidence/6/e2e-full.log` (9/9). Not run, as stated: any manual browser check; NFR-05 and the jsdom-checked browser criteria rest on jsdom tests only.
- Security review note (TOCTOU between the two symlink resolutions at `fs-document.source.ts:95-105`) — not a plan item; code matches the described two-step check.
- doc-writer note that `server/docs/data-model.md` may still call the new tables future/empty — not checked, no plan item names that file.

### Missing inputs
- Exact vitest command lines with `DATABASE_URL` as run — C-12.
- Run-plan log or reflog showing the implementer did not commit, push, switch branches or create worktrees — C-15.
- none for T-4 any more (full e2e log supplied). C-12 and C-15 inputs above stay missing, accepted open by the user.
