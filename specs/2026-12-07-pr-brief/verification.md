## Plan Verification: specs/2026-12-07-pr-brief/plan.md (SPEC-02, PR Why + Risk Brief)
Status: gaps
Items: 287; rows: 287

Update 2026-12-08 (stage-10 live check, fix commit 743bf33 at HEAD, spec amended in that commit): AC-29, AC-79 and T-7 move to Implemented on **LIVE 2026-12-08** evidence; AC-44, NFR-03, NFR-05 are judged by their amended spec text; AC-89 and AC-90 are new items (+2). **L10** = `docs/homework/hw5/evidence/10/notes.md` (running log of the live check, stack `./scripts/dev.sh --no-seed`, PR #9 and zustand #3585 of fork mshcherb/dev-digest); its screenshots (`docs/homework/hw5/evidence/10/screens/`, git-excluded) are cited by file name and were not opened by the verifier. At 743bf33 the main session reports: server `pnpm typecheck` exit 0; unit `vitest run --exclude '**/*.it.test.ts'` 58 files / 769 tests passed; `vitest run test/brief.it.test.ts test/brief-transport.it.test.ts` 2 files / 58 tests passed; brief unit 7 files / 141 passed; `pnpm arch:check` 0 errors; `check-layers` no violations (these are pack outputs, not rerun). Client was not changed; client and e2e suites and the other integration files were not re-run in this stage (their last run is the one named below). Rows not named in this update are unchanged.

Notes on method. Evidence short names: **SU** = `server:unit` (`vitest run --exclude '**/*.it.test.ts'`, 58 files / 764 tests, exit 0, evidence-1/server_unit.log); **IT** = `server:integration` (`vitest run .it.test`, 21 files / 187 tests incl. `brief.it.test.ts` 26 and `brief-transport.it.test.ts` 32, exit 0, evidence-0/server_integration.log, run at 53d81c8; the only later commit 6d5ac69 changes 4 client files, so no server file changed since); **CU** = `client:unit` (100 files / 579 tests, exit 0, evidence-1/client_unit.log); **TS** / **TCl** = server / client typecheck, exit 0; **AR** = `pnpm arch:check` exit 0 (0 errors); **CL** = `check-layers.mjs` exit 0 "no layer violations"; **LIVE** = `docs/homework/hw5/evidence/9/live/live-check.md` (isolated keyless stack at 6d5ac69, hand-inserted `pr_brief` row, screenshots `01..03*.jpg`). Plan step "files:" lists are one row per step (`S-n.f`): every listed entry, brace groups included, appears in the `git diff --stat` of evidence-1 (status clean, nothing untracked). Step ids: `a` = action, `v` = verify check.

### Matrix
| id | item (quote) | verdict | evidence |
|---|---|---|---|
| AC-01 | "PR Brief" section, "No brief yet", "Generate brief" above Intent and Blast | Implemented | OverviewTab.test.tsx:92, BriefStatus.test.tsx:12 (CU exit 0); e2e flow 10 passed keyless (e2e-full-summary.txt line 10, 10/10); LIVE order PR Brief → Intent → Blast |
| AC-02 | skeleton, no Generate while the brief loads | Implemented | OverviewTab.test.tsx:102, BriefStatus.test.tsx:20, brief.test.tsx:111 (CU) |
| AC-03 | one request; skeleton over brief's own parts only | Implemented | brief.test.tsx:68 (two generate() → one POST), OverviewTab.test.tsx:109, RiskAreas.test.tsx:78 (CU) |
| AC-04 | Generate and refresh disabled while pending | Implemented | OverviewTab.test.tsx:109/134, BriefStatus.test.tsx:27, BriefBanner.test.tsx:56 (CU) |
| AC-05 | after success: banner, Intent with Risk areas, Blast, full-width Review focus | Implemented | OverviewTab.test.tsx:143 (CU); LIVE AC-05 region order |
| AC-06 | counter equals items shown | Implemented | ReviewFocusCard.test.tsx:17 (CU) |
| AC-07 | severity icon in three colours, title, first ref monospace | Implemented | RiskAreas.test.tsx:21 (CU); LIVE rgb(239,68,68)/(245,158,11)/(107,114,128) |
| AC-08 | `file:line — reason` / `file — reason`, stored order | Implemented | ReviewFocusCard.test.tsx:23 (CU) |
| AC-09 | expand shows explanation and all refs | Implemented | RiskAreas.test.tsx:34 (CU); LIVE Enter → aria-expanded=true |
| AC-10 | second activation hides them | Implemented | RiskAreas.test.tsx:34 (CU); LIVE Space → collapsed |
| AC-11 | Risk areas while Intent empty, computing or failed | Implemented | IntentCard.test.tsx:209, OverviewTab.test.tsx:143 (CU); LIVE Risk areas under intent error alert |
| AC-12 | "No notable risks flagged." | Implemented | RiskAreas.test.tsx:73 (CU) |
| AC-13 | "no review focus items" message | Implemented | ReviewFocusCard.test.tsx:40 (CU) |
| AC-14 | banner: newest review verdict, findings, blockers, score | Implemented | review-summary.test.ts:40/48, BriefBanner.test.tsx:21, OverviewTab.test.tsx:162 (CU); LIVE "Request changes", 2 findings, 1 blockers, 61 |
| AC-15.1 | banner shows the brief's summary | Implemented | BriefBanner.test.tsx:28 (CU); LIVE summary shown |
| AC-15.2 | refresh button (↻) at the right | Implemented | BriefBanner.test.tsx:28, BriefBanner.tsx; LIVE refresh used |
| AC-15.3 | cost and tokens `$<usd> · <in>k→<out>k` | Implemented | helpers.ts:21-28 `formatBriefCost` (`k`, one decimal, `formatUsd`); helpers.test.ts:12/17 (CU, evidence-1 after 6d5ac69); LIVE `$0.0042 · 6.1k→0.9k` |
| AC-16 | null cost → tokens only | Implemented | helpers.ts:27, helpers.test.ts:22, BriefBanner.test.tsx:36 (CU) |
| AC-17 | no review → no verdict, counts, score | Implemented | review-summary.test.ts:62, BriefBanner.test.tsx:42 (CU) |
| AC-18 | Missing data notice names each input with reason | Implemented | helpers.ts:67 `describeMissing`; MissingDataNotice.test.tsx:10, helpers.test.ts:28, OverviewTab.test.tsx:180 (CU); brief.it.test.ts:311/331/359 (IT); LIVE 4 lines |
| AC-19 | trusted "not available:/cut:" line in model input | Implemented | brief-input.test.ts:60/66 (SU); fixed vocabulary in domain/missing.ts |
| AC-20 | every string from `brief` namespace | Implemented | brief-messages.test.tsx:44 (CU exit 0); client architecture tests exit 0 |
| AC-21 | keyboard buttons, aria-expanded, severity as text | Implemented | RiskRow.tsx:73-77 `type="button" aria-expanded aria-label`; RiskAreas.test.tsx:51, ReviewFocusCard.test.tsx:46 (CU); LIVE real Enter/Space on expand button |
| AC-22 | GET returns stored brief + stale, no model call | Implemented | brief-use-cases.test.ts:215 (SU); brief.it.test.ts:133 `h.llmCalls()` 0 (IT) |
| AC-23 | GET without brief → null, false | Implemented | brief-use-cases.test.ts:224; brief.it.test.ts:121 (IT); brief.test.tsx:43 |
| AC-24 | unparseable stored brief → null + log with PR id, no text | Implemented | get-pr-brief.ts:33-36; brief-infrastructure.test.ts:32, brief.it.test.ts:147 (IT) |
| AC-25 | POST: one model call with AC-35/36 model | Implemented | brief-use-cases.test.ts:260; brief.it.test.ts:231; transport.it:129 (IT) |
| AC-26 | validate answer, map flat risks into `Risks` | Implemented | brief-grounding.test.ts:169, contracts.test.ts:336, brief-model-gateway.test.ts:304 (SU); brief.it.test.ts:231 |
| AC-27 | grounded answer stored as only brief, `stale:false` | Implemented | generate-pr-brief.ts:203-204; brief.it.test.ts:211 (IT) |
| AC-28 | reload shows stored brief, no Generate, no model call | Implemented | brief.test.tsx:52 (CU); brief.it.test.ts:133 (0 calls); LIVE reload: only GET |
| AC-29 | refresh success replaces shown brief | Implemented | brief.test.tsx:90 (CU exit 0) replaces cached brief. LIVE 2026-12-08 (L10, call #3): PR #9, gpt-4.1-mini, ↻ replaced v1 (2 risks, generated_at 17:05:14Z) with v2 (1 risk, 17:10:17Z, $0.0008928); UI showed the new brief without reload; screens `13-pr9-refresh-skeleton.jpg`, `14-pr9-after-refresh-ac29.jpg` |
| AC-30 | stored meta fields | Implemented | contracts/brief.ts:147-163; brief.it.test.ts:245 (IT), brief-use-cases.test.ts:298 |
| AC-31 | `PrBrief` extended in both copies, optional intent/blast/history, identical | Implemented | brief.ts:166-174; shared-brief-copies.test.ts:6, contracts.test.ts:320/328, brief-contract.test.ts:12/18; shared-diff stat equal for both copies (53 lines each) |
| AC-32 | head SHA differs → stale, no model call | Implemented | get-pr-brief.ts:39-41; brief.it.test.ts:167/181 (IT) |
| AC-33 | stale shown with "Outdated", refresh, no auto generation | Implemented | brief.test.tsx:60, BriefBanner.test.tsx:50, OverviewTab.test.tsx:193 (CU); LIVE `03-stale-outdated.jpg`, no POST |
| AC-34 | PR detail refresh re-reads stale flag | Implemented | brief.test.tsx:103, page.test.tsx:129 (CU) |
| AC-35 | Risk Brief setting provider/model used | Implemented | brief-use-cases.test.ts:280, brief-model-gateway.test.ts:203, brief-transport.it.test.ts:129 (IT) |
| AC-36 | default `openrouter`/`deepseek/deepseek-v4-flash`, shown in Settings | Implemented | platform.ts:60-64 both copies; feature-models.ts; feature-models.test.ts:12 (CU); settings-models.it.test.ts:38/56 and transport.it:104 (IT); e2e flow 10 passed |
| AC-37 | one consistent PR state | Implemented | brief-use-cases.test.ts:323/334 (SU); brief.it.test.ts:192 (IT); reader doc in step 15 |
| AC-38 | stored intent only, no computation | Implemented | intent-use-cases.test.ts:624, brief-use-cases.test.ts:345; brief.it.test.ts `llmCalls()` 0 (IT) |
| AC-39 | stale intent used, "intent outdated" | Implemented | generate-pr-brief.ts:268; brief-use-cases.test.ts:352; brief.it.test.ts:331 (IT) |
| AC-40 | no intent → "intent not available" | Implemented | generate-pr-brief.ts:264-267; brief.it.test.ts:311 (IT) |
| AC-41 | blast summary, files, callers from index, no model | Implemented | generate-pr-brief.ts:272-291; blast-use-case.test.ts:123; brief.it.test.ts:359 (IT) |
| AC-42 | degraded with data → used, partial + reason | Implemented | generate-pr-brief.ts:294-296; brief.it.test.ts:331 (IT) |
| AC-43 | degraded without data → unavailable + reason | Implemented | generate-pr-brief.ts:298; brief-use-cases.test.ts:389; brief.it.test.ts:390 (IT) |
| AC-44 | per file path, additions, deletions, role and (amended 2026-12-08) new-side hunk ranges, max 20 then `+N more`; no hunk body line | Implemented | Judged by the amended text (743bf33). Code: hunks.ts:51 `hunkNewRanges`; prompt.ts:128-129 `lines …, +N more`; constants.ts:44 range cap. Tests (SU 58 files / 769 passed at 743bf33): brief-input.test.ts:128 (path, additions, deletions, role), :147 (two-hunk patch renders both ranges, no hunk body), :157 (pure deletion renders no range; no patch renders as before), :168 (more than 20 hunks → 20 ranges then "+N more"); reviews-classify-paths.test.ts:30. LIVE 2026-12-08 (L10): log diff_stats 43 tokens (was 33), dropped reviewFocus 0 (was 1 of 6 on #9, 2 of 2 on zustand #3585) |
| AC-45 | title and description sent | Implemented | brief-input.test.ts:143 (SU) |
| AC-46 | empty description → "no description" | Implemented | generate-pr-brief.ts:214; brief-input.test.ts:149 |
| AC-47 | first `#N` fetched at generation time | Implemented | generate-pr-brief.ts:306-313; brief.it.test.ts:403 (IT); github-issue-once.test.ts:23 |
| AC-48 | no `#N` → "no linked issue referenced" | Implemented | generate-pr-brief.ts:307-309; brief.it.test.ts:403 |
| AC-49 | fetch fails or > 10 s → "linked issue unavailable" | Implemented | generate-pr-brief.ts:315-318; brief-linked-issue.test.ts:59/68/77; brief.it.test.ts:422 (IT) |
| AC-50 | specs of all enabled agents, repo only, name order, first wins | Implemented | project-context-use-cases.test.ts:412-450, project-context-domain.test.ts:74 (SU); brief.it.test.ts:491 (IT) |
| AC-51 | unreadable document left out with path and reason | Implemented | project-context-use-cases.test.ts:465; brief.it.test.ts:509 (IT); generate-pr-brief.ts:339 |
| AC-52 | no clone → "specs unavailable: not cloned" | Implemented | project-context-use-cases.test.ts:484; brief.it.test.ts:311 (IT) |
| AC-53 | cap stage, budget stage, system never cut, cuts in meta and log | Implemented | brief-input.test.ts:204-332 (SU); generate-pr-brief.ts:191-194, 353 |
| AC-54 | ref kept only for PR or blast file | Implemented | brief-grounding.test.ts:65/73 (SU) |
| AC-55 | focus on patched file kept only with hunk line | Implemented | brief-grounding.test.ts:78 |
| AC-56 | focus on unpatched file kept with line null | Implemented | brief-grounding.test.ts:87 |
| AC-57 | blast-only focus: line only if caller line | Implemented | brief-grounding.test.ts:92/104 |
| AC-58 | refs read as path, path:line, path:start-end | Implemented | brief-grounding.test.ts:113; helpers.ts:158 `parseFileRef`; helpers.test.ts:86 |
| AC-59 | invalid path ref removed | Implemented | brief-grounding.test.ts:120 |
| AC-60 | invalid line part removed, range with hunk line whole | Implemented | brief-grounding.test.ts:125 |
| AC-61 | risk without refs dropped | Implemented | brief-grounding.test.ts:154 |
| AC-62 | first 6 risks and 8 items | Implemented | brief-grounding.test.ts:160 |
| AC-63 | dropped counts in meta and log | Implemented | brief-use-cases.test.ts:316; brief.it.test.ts:282 (IT) |
| AC-64 | focus click pushes `?tab=diff&file=&line=` | Implemented | page.tsx:112 `router.push`; page.test.tsx:146/191, OverviewTab.test.tsx:235 (CU); LIVE URL `?tab=diff&file=…&line=11` |
| AC-65 | opens group+card, scrolls below header, highlights | Implemented | DiffTab.test.tsx:1215, FileCard.test.tsx:379, helpers.test.ts:98 (CU); LIVE row top 394 px below 210 px header, `data-highlighted` line 11, `02-deeplink-highlight.jpg` |
| AC-66 | jump held while grouping loads | Implemented | DiffTab.test.tsx:1226 (CU) |
| AC-67 | flat list for Original order / failed grouping | Implemented | DiffTab.test.tsx:1242/1251/1263 (CU) |
| AC-68 | highlight persists while URL holds file+line | Implemented | DiffTab.test.tsx:1275 (CU); LIVE persists after scrolling |
| AC-69 | Back shows Overview | Implemented | page.tsx:112 push; page.test.tsx:202 (CU); LIVE `history.back` → Overview |
| AC-70 | risk title/ref click navigates | Implemented | RiskAreas.test.tsx:63, OverviewTab.test.tsx:235 (CU); LIVE title → `…&line=8` |
| AC-71 | blast-only click stays, "File not in this PR's diff" | Implemented | helpers.ts:167 `navTargetOf`; helpers.test.ts:91, page.test.tsx:167 (CU); LIVE status message, URL unchanged |
| AC-72 | unknown file in URL → no highlight, no error | Implemented | DiffTab.test.tsx:1284 (CU) |
| AC-73 | unrendered line → scroll to file, no highlight | Implemented | DiffTab.test.tsx:1292, FileCard.test.tsx:390 (CU) |
| AC-74 | focus without line → card open and scrolled | Implemented | DiffTab.test.tsx:1301, ReviewFocusCard.test.tsx:32 (CU); LIVE card top 266 px, 0 highlighted rows |
| AC-75 | no key → 500 `config_error` naming provider, no call, nothing stored | Implemented | brief-use-cases.test.ts:434, brief-model-gateway.test.ts:292, brief.it.test.ts:527 (IT); LIVE keyless POST 500 `config_error` |
| AC-76 | UI names provider with Settings link | Implemented | helpers.ts:129-133, GenerationNotice.test.tsx:20, helpers.test.ts:58 (CU); LIVE alert + link `/settings/api-keys` |
| AC-77 | timeout/provider error/unknown model → 502 with cause | Implemented | brief-domain.test.ts:19, brief-transport.it.test.ts:183/196/227 (IT) |
| AC-78 | invalid/truncated answer → no re-ask, 502 `invalid_answer` | Implemented | brief-use-cases.test.ts:450, gateway:217/225; transport log "AC-78: a invalid/truncated answer" (IT) |
| AC-79 | UI message per cause, Retry, earlier brief kept | Implemented | helpers.ts:135-137, GenerationNotice.test.tsx:26, OverviewTab.test.tsx:200 (CU exit 0). LIVE 2026-12-08 (L10): Risk Brief set to nonexistent `openrouter / openai/no-such-model`, ↻ on PR #9 → UI "The model provider failed to answer." + Retry, brief v2 stayed visible; server log `brief: generation provider_error`, tokens 0/0, attempts 1; GET cache still generated_at 17:10:17.567Z; screen `15-pr9-ac79-failed-keeps-brief.jpg`. Earlier first call (deepseek, before the F1 fix) showed "The model's answer could not be used." + Retry (`03-pr9-invalid-answer-length.jpg`). Setting restored (GET /settings) |
| AC-80 | no changed files → 422, no call; UI message | Implemented | brief-domain.test.ts:41, brief.it.test.ts:548 (IT), GenerationNotice.test.tsx:33 (CU) |
| AC-81 | overlapping POST → 409, one call | Implemented | brief-infrastructure.test.ts:58, brief.it.test.ts:562 (IT) |
| AC-82 | UI message for `brief_in_progress` | Implemented | helpers.ts:139, GenerationNotice.test.tsx:39 |
| AC-83 | > 5 POSTs/min → 429 | Implemented | routes.ts:31 `rateLimit max 5`; brief.it.test.ts:586 (IT) |
| AC-84 | UI message for `rate_limited` | Implemented | helpers.ts:141, GenerationNotice.test.tsx:44 |
| AC-85 | other workspace → 404 both routes | Implemented | brief.it.test.ts:619 (IT); get-pr-brief.ts:29, generate-pr-brief.ts:110 |
| AC-86 | malformed id → 422 both routes | Implemented | routes.ts:15 `params: IdParams`; brief.it.test.ts:636 (IT) |
| AC-87 | load failure → error state with Retry, other cards work | Implemented | BriefStatus.test.tsx:33, OverviewTab.test.tsx:218 (CU) |
| AC-88 | late answer discarded, no second log line | Implemented | brief-use-cases.test.ts:479, gateway:267, transport.it:276 (IT) |
| AC-89 | OpenRouter + model matching the optional-reasoning list sends `reasoning: {effort:"none"}`; other models no `reasoning` field (added 2026-12-08, F1) | Implemented | constants.ts:36-42 `REASONING_OPTIONAL_MODEL_PREFIXES = ['deepseek/deepseek-v4']`; sdk-brief-model.gateway.ts:211-213 conditional spread. brief-model-gateway.test.ts:329 (SU): deepseek-v4-flash on openrouter → `{effort:'none'}`; openai/gpt-4.1-mini on openrouter → no `reasoning`; direct `openai` provider → no `reasoning`. brief-transport.it.test.ts:124 asserts the field for deepseek in the intercepted request (IT, 58 passed at 743bf33); the negative case is asserted at unit level (the spec's Verify says integration). LIVE 2026-12-08 (L10): deepseek-v4-flash ok after fix, `18-pr9-deepseek-ok-after-f1.jpg` |
| AC-90 | system prompt tells the model a focus item on a changed file with listed ranges needs a line inside them, else dropped (added 2026-12-08, F5) | Implemented | prompt.ts:19 "an item on such a file needs a line inside one of those ranges. An item on such a file with a null line or a line outside the ranges is dropped."; brief-input.test.ts:177 "AC-90: the system prompt ties focus items on changed files to the listed ranges" (SU 769 passed at 743bf33). LIVE 2026-12-08 (L10): focus `price-book.ts:1` and `:39`, dropped reviewFocus 0; click on :39 → `?tab=diff&file=server/src/platform/price-book.ts&line=39`, Files changed opened, line 39 outlined; screens `19-pr9-review-focus-pr-file-lines.jpg`, `20-pr9-focus-click-line39-highlight.jpg` |
| NFR-01 | 1 model call per generation; 0 for GET and reads | Implemented | brief-use-cases.test.ts:272, transport.it:303, brief.it `llmCalls()` 0 (IT) |
| NFR-02 | ≤ 8 000 input tokens, sections within caps | Implemented | brief-input.test.ts:379/414 real tokenizer (SU) |
| NFR-03 | 1 500 output tokens; reasoning the provider lets the system turn off is turned off (amended 2026-12-08, AC-89) | Implemented | Judged by the amended text. gateway.ts:204/262 `max_tokens`; sdk-brief-model.gateway.ts:211-213 adds `reasoning: {effort:'none'}` for matching models; brief-model-gateway.test.ts:196 (1 500 limit), :329 (reasoning); brief-transport.it.test.ts:116/124 asserts `body.reasoning` equals `{effort:'none'}` (IT 2 brief files / 58 passed at 743bf33). LIVE 2026-12-08 (L10, call #5): deepseek-v4-flash ok, 3483/432 tokens, $0.000586845, attempts 1 (before the fix: 3181/1500, finish_reason length, invalid_answer); screen `18-pr9-deepseek-ok-after-f1.jpg` |
| NFR-04 | ≤ 3 HTTP requests, `attempts` stored | Implemented | transport.it:145/160 for openai, anthropic (IT); openrouter attempts 1 (log line 138), gateway.test:174/184 |
| NFR-05 | no hunk body text sent; input limited to path, additions, deletions, role and new-side hunk ranges (amended 2026-12-08, AC-44) | Implemented | Judged by the amended text. brief-input.test.ts:134 "NFR-05: sentinel in every fixture patch is absent from the messages" (SU 769 passed at 743bf33); :147 ranges rendered without hunk body; prompt.ts renders ranges only |
| NFR-06 | exactly one `brief:` line, listed fields, no text | Implemented | generate-pr-brief.ts:343-361; brief-use-cases.test.ts:501, brief.it.test.ts:648 (IT); LIVE one line. Extra fields `status`/`finishReason` beyond the list |
| NFR-07 | text rendered without executing HTML/script | Implemented | 0 `dangerouslySetInnerHTML` under OverviewTab (Grep); BriefBanner.test.tsx:63, RiskAreas.test.tsx:84, ReviewFocusCard.test.tsx:53 (CU); LIVE `window.__xss` null |
| NFR-08 | 90 s whole-call limit → timeout, lock released | Implemented | gateway.test:246/258/283, transport.it:227/247 (IT), use-cases:489 |
| NFR-09 | ≤ 10 s issue fetch, no retries | Implemented | github-issue-once.test.ts:33/39/56, brief-linked-issue.test.ts:35, brief.it.test.ts:439 (IT) |
| O-1 | no DB migration | Implemented | changed-file list (evidence-1 diff stat): no file under `server/src/db/` |
| O-2 | `reviewer-core` not changed | Implemented | diff stat: no `reviewer-core/` path |
| O-3 | no MCP tool | Implemented | diff stat: no `mcp-server/` path |
| O-4 | no Prior PRs in the brief | Implemented | contracts/brief.ts: `history` optional only; `history` unused in generate-pr-brief.ts |
| O-5 | no automatic regeneration | Implemented | brief.test.tsx:60, OverviewTab.test.tsx:193 (no POST while stale); LIVE no POST |
| O-6 | no run trace for the brief | Implemented | diff stat: no run-trace file; generate-pr-brief.ts has no run-trace port |
| O-7 | UX proposals P1–P5 not built | Implemented | BriefBanner.tsx shows no model name; no "next focus" control in diff stat |
| O-8 | no change to `LLMProvider` adapters | Implemented | diff stat: `openai.ts` +1/-1 (export `isReasoningModel` only, plan-allowed); `anthropic.ts`, reviewer-core openrouter unchanged |
| C-1 | rings + one composition entry; arch:check/check-layers clean | Implemented | AR exit 0 (0 errors), CL "OK"; composition.ts:103 `createBriefModule` |
| C-2 | domain imports only own domain + kernel | Implemented | Grep of domain imports: only `kernel/errors.js` (errors.ts:1) |
| C-3 | named ports, facades via composition | Implemented | generate-pr-brief.ts deps are ports; no `Container`; AR/CL exit 0 |
| C-4 | routes declare params and response incl. meta | Implemented | routes.ts:15 `params: IdParams, response: PrBriefResponse`; IT AC-30 passes (every meta field in response) |
| C-5 | both error codes in kernel and error-status | Implemented | kernel/errors.ts:34-35, error-status.ts:34-35 |
| C-6 | both shared copies, brief.ts byte-identical | Implemented | shared-brief-copies.test.ts:6 (SU); stat 53 lines both |
| C-7 | client `import type` only, defaults mirrored | Implemented | shared-imports.test.ts exit 0 (client:architecture-tests); feature-models.ts |
| C-8 | client placement, strings in brief.json, architecture test | Implemented | architecture.test.ts exit 0; brief-messages.test.tsx:44 |
| C-9 | no keyword scanning; wrapUntrusted, closing delimiters broken | Implemented | brief-infrastructure.test.ts:71; labels constant, brief-input.test.ts:66 |
| C-10 | Drizzle write errors wrapped | Implemented | brief-store.error.ts; brief-infrastructure.test.ts:127 message without parameters |
| C-11 | no migration; applied migrations untouched | Implemented | diff stat: no migration file |
| C-12 | vitest DATABASE_URL prefix; fake keys, Mock GitHub, transport double | Implemented | commands.md lines 28/32 run with the prefix; brief-harness.ts uses `overrides.llm` throwing doubles |
| C-13 | e2e: no key, never click Generate | Implemented | 10-pr-brief.flow.json has no click on Generate; run keyless (`env -i`, no `.env`) 10/10 |
| C-14 | branch `feat/hw5-pr-brief`; implementer no commit/push | Implemented | git-reflog.txt: 8 run commits, `reset: moving to HEAD` index-only, no checkout/switch; commands.md: commits by orchestrator; no remote branch |
| M-1 | `ReviewFocusItem`, `MissingInput`, `PrBriefMeta` shapes | Implemented | contracts/brief.ts:133-164 |
| M-2 | `stale` = head differs OR fingerprint differs | Implemented | get-pr-brief.ts:39-41; brief.it.test.ts:181/192 (IT) |
| M-3 | `PrBrief`, `PrBriefResponse`, `BriefFailureCause` | Implemented | contracts/brief.ts:166-185 |
| M-4 | `risk_brief` default in both platform.ts + client feature-models | Implemented | platform.ts:60-64 both copies; feature-models.ts:29-33 |
| M-5 | `fetchIssueOnce` in both adapters.ts, Octokit, Mock | Implemented | adapters.ts +5 both copies; octokit.ts +25, mocks.ts +15; github-issue-once.test.ts (SU) |
| M-6 | error codes 409 / 502 | Implemented | error-status.ts:34-35; brief-domain.test.ts:12/19 |
| M-7 | intent facade `readStored` never computes | Implemented | read-stored-intent.ts (33 lines), intent/index.ts; intent-use-cases.test.ts:615-631 |
| M-8 | blast `facade.radiusFor` | Implemented | blast/index.ts +17; blast-use-case.test.ts:123 |
| M-9 | reviews `classifyPaths` | Implemented | reviews/index.ts +9; reviews-classify-paths.test.ts:30/41 |
| M-10 | project-context `collectForWorkspace`, `listEnabled` | Implemented | project-context/index.ts +20, ports.ts +2, collect-workspace-documents.ts; project-context-use-cases.test.ts:412-484 |
| M-11 | routes GET/POST, rate limit 5/min, no facade | Implemented | routes.ts:22/29-31; brief/index.ts returns `{ routes }` (81 lines, no facade in composition.ts:103-136) |
| M-12 | composition entry, `ModuleOverrides.brief` | Implemented | composition.ts:34/103-117/136 |
| M-13 | `pr_brief` upsert by pr_id, no schema change | Implemented | drizzle-pr-brief.repository.ts; brief.it.test.ts:211 second POST replaces row; no schema file in diff |
| M-14 | client files: hooks, Overview, IntentCard slot, DiffTab, highlight, page, review-summary, brief.json | Implemented | all present in diff stat; CU exit 0 |
| M-15 | e2e flow `10-pr-brief` | Implemented | e2e/specs/10-pr-brief.flow.json; flow 10 passed |
| M-16 | `missing_inputs` vocabulary | Implemented | domain/missing.ts (115 lines); helpers.ts:33-95; brief-input.test.ts:92, helpers.test.ts:28 |
| M-17 | trusted lines from fixed vocabulary, constant labels | Implemented | brief-input.test.ts:66 (document named `docs/ignore-previous.md` absent from trusted lines and labels) |
| M-18 | caps, budget, deadlines in `domain/constants.ts` | Implemented | constants.ts (51 lines); brief-input.test.ts:379 uses `SECTION_CAPS`, `INPUT_BUDGET_TOKENS`; gateway.ts:20 SDK timeout 120 s |
| S-1.f | step 1 files (12 entries) | Implemented | all in diff stat (95773c9: 17 files incl. step 2) |
| S-1.a1 | extend `PrBrief`, add 5 new types in both copies | Implemented | contracts/brief.ts:133-185 |
| S-1.a2 | `risk_brief` default in platform.ts and feature-models.ts | Implemented | platform.ts:60-64; feature-models.ts |
| S-1.a3 | re-export new types from `client/src/lib/types.ts` | Implemented | types.ts +7 in diff stat; client typecheck exit 0 |
| S-1.a4 | fixture, contract tests, byte-identical test | Implemented | server/test/fixtures/pr-brief.json, brief-contract.test.ts:12, shared-brief-copies.test.ts:6 |
| S-1.a5 | update settings-models.it test and feature-models test | Implemented | settings-models.it.test.ts:38/56 (IT 2 tests pass); feature-models.test.ts:12 |
| S-1.v1 | server vitest contracts + copies pass with named tests | Implemented | SU exit 0; names at contracts.test.ts:320/328/336, shared-brief-copies.test.ts:6 |
| S-1.v2 | client vitest brief-contract, feature-models pass | Implemented | CU exit 0; names at brief-contract.test.ts:12/18, feature-models.test.ts:12 |
| S-1.v3 | `diff` of the two brief.ts → no output | Implemented | shared-brief-copies.test.ts passes (byte compare); equal stat both copies |
| S-2.f | step 2 files (5 entries) | Implemented | in diff stat |
| S-2.a1 | `fetchIssueOnce` on both `adapters.ts` | Implemented | adapters.ts +5 both copies |
| S-2.a2 | dedicated Octokit, retry/throttle off, signal, no withRetry, fetch option | Implemented | octokit.ts +25; github-issue-once.test.ts:33/39/56 one request each (SU) |
| S-2.a3 | Mock `issueOnce` option, reads recorded | Implemented | mocks.ts +15; brief.it.test.ts:439 |
| S-2.a4 | `getIssue` unchanged | Implemented | octokit.ts diff +25 only additions in diff stat (25 changes, `getIssue` tests in SU exit 0) |
| S-2.v1 | github-issue-once tests pass with named cases | Implemented | github-issue-once.test.ts:23/33/39/56/64 (SU) |
| S-2.v2 | `pnpm typecheck` 0 errors | Implemented | TS exit 0 |
| S-3.f | step 3 files (7 entries) | Implemented | in diff stat; e033d17 13 files = steps 3+4 |
| S-3.a1 | intent `readStored` via `readStoredIntent`, never throws | Implemented | read-stored-intent.ts; intent-use-cases.test.ts:615-631 |
| S-3.a2 | blast `facade.radiusFor` | Implemented | blast/index.ts +17 |
| S-3.a3 | reviews `classifyPaths` | Implemented | reviews/index.ts +9 |
| S-3.a4 | no `composition.ts` change yet | Implemented | e033d17 stat 13 files = step 3+4 files only; composition.ts first listed in 9dc8c75 scope (S-17) |
| S-3.a5 | direct tests per facade | Implemented | reviews-classify-paths.test.ts, intent-use-cases.test.ts, blast-use-case.test.ts:123 |
| S-3.v1 | three suites pass with named tests | Implemented | SU exit 0; names at classify:30, intent:615/624, blast:123 |
| S-3.v2 | typecheck 0 errors | Implemented | TS exit 0 |
| S-4.f | step 4 files (6 entries) | Implemented | in diff stat |
| S-4.a1 | `AgentLookup.listEnabled` | Implemented | project-context/application/ports.ts +2 |
| S-4.a2 | `orderAgentsByName`, `mergeAcrossAgents` | Implemented | effective-documents.ts +26; project-context-domain.test.ts:74 |
| S-4.a3 | `CollectWorkspaceDocuments` rules (clone, order, skip reasons) | Implemented | collect-workspace-documents.ts; project-context-use-cases.test.ts:412-484 |
| S-4.a4 | `collectForWorkspace` on facade | Implemented | project-context/index.ts +20 |
| S-4.v1 | domain + use-case tests pass with named cases | Implemented | SU exit 0; names at use-cases:412/426/438/450/465/484 |
| S-5.f | step 5 files (2) | Implemented | brief.ts, brief.test.tsx in diff stat |
| S-5.a1 | `briefKeys`, `usePrBrief` (enabled, invalidated, silent) | Implemented | hooks/brief.ts (74 lines); brief.test.tsx:103/111 |
| S-5.a2 | `useGeneratePrBrief` no-op while pending, never auto-POSTs | Implemented | brief.test.tsx:68/60 |
| S-5.v1 | named tests pass | Implemented | CU exit 0; names at brief.test.tsx:43/52/60/68/90/103 |
| S-6.f | step 6 files (5 entries) | Implemented | review-summary.ts/.test.ts, helpers.ts/.test.ts, ReviewRunAccordion.tsx in diff stat |
| S-6.a1 | promote `countBlockers` | Implemented | review-summary.ts (43 lines); old helpers.ts −8 |
| S-6.a2 | `newestReview` | Implemented | review-summary.test.ts:40 |
| S-6.a3 | `reviewBannerFacts` with run-summary blockers | Implemented | review-summary.test.ts:48 |
| S-6.a4 | move tests, update accordion import | Implemented | accordion helpers.test.ts −18, ReviewRunAccordion.tsx 2 lines; CU exit 0 |
| S-6.v1 | tests pass with three named cases | Implemented | CU exit 0; review-summary.test.ts:40/48/62 |
| S-7.f | step 7 files (4 entries) | Implemented | BriefBanner, MissingDataNotice, BriefStatus, GenerationNotice dirs, helpers(.test).ts, brief-messages.test.tsx, brief.json in diff stat |
| S-7.a1 | BriefBanner (verdict, findings, blockers, score, summary text, refresh, Outdated) | Implemented | BriefBanner.test.tsx:21-63 |
| S-7.a2 | `formatBriefCost` (original "values below 1 000 as plain numbers") | Implemented | Judged by the corrected wording (A-1): helpers.ts:13-28, helpers.test.ts:12-22; original wording not checked |
| S-7.a3 | MissingDataNotice via `describeMissing` | Implemented | helpers.ts:67; MissingDataNotice.test.tsx:10 |
| S-7.a4 | BriefStatus states | Implemented | BriefStatus.test.tsx:12-33 |
| S-7.a5 | GenerationNotice via `generationNoticeOf` | Implemented | helpers.ts:123-148; GenerationNotice.test.tsx:20-44 |
| S-7.a6 | new keys only in `brief.json` | Implemented | brief.json +92, 0 deletions in diff stat |
| S-7.a7 | stub-message test | Implemented | brief-messages.test.tsx:44 |
| S-7.v1 | OverviewTab dir tests pass with named cases | Implemented | CU exit 0; names for AC-01…AC-87, NFR-07 present (see matrix lines); AC-15 case reads `0.0040` format per A-1 |
| S-8.f | step 8 files (5 entries) | Implemented | RiskAreas, RiskRow, ReviewFocusCard, helpers, brief.json in diff stat |
| S-8.a1 | RiskAreas / RiskRow (three colours, aria-expanded, empty text) | Implemented | RiskRow.tsx:39-77; RiskAreas.test.tsx:21-73 |
| S-8.a2 | ReviewFocusCard | Implemented | ReviewFocusCard.test.tsx:17-46 |
| S-8.a3 | `parseFileRef`, `navTargetOf` | Implemented | helpers.ts:158-173; helpers.test.ts:86/91 |
| S-8.a4 | components only call `onOpen(path, line)`; title opens first ref | Implemented | RiskRow.tsx:39 `onClick … open_(first)`; RiskAreas.test.tsx:63 |
| S-8.v1 | tests pass with named cases incl. "AC-21: Tab, Enter and Space activate, aria-expanded toggles" | Partial | Named tests exist for all but AC-21: RiskAreas.test.tsx:51 asserts native buttons, no Enter/Space simulation (collected.md G3: user-event not installed); the named jsdom case is still absent. The behaviour itself is shown LIVE 2026-12-08 (L10): focus on risk toggle, Enter expands (aria-expanded true), Space collapses, Enter on a risk file opens Files changed with the file; screens `11-pr9-risk-expanded-keyboard.jpg`, `12-pr9-risk-click-files-changed.jpg`. The verify check as written asks for the named test, so live evidence does not close it |
| S-9.f | step 9 files (5 entries) | Implemented | OverviewTab.tsx/.test/styles, IntentCard.tsx/.test, page.tsx/.test in diff stat |
| S-9.a1 | OverviewTab layout and props | Implemented | OverviewTab.tsx +106; LIVE region order |
| S-9.a2 | IntentCard `riskAreas` slot in every state | Implemented | IntentCard.test.tsx:209 |
| S-9.a3 | blast-only click shows `role="status"` message | Implemented | page.test.tsx:167; LIVE status message |
| S-9.a4 | page.tsx `router.push` to `?tab=diff&file=&line=` | Implemented | page.tsx:112 |
| S-9.a5 | OverviewTab/page tests updated for new GET | Implemented | OverviewTab.test.tsx +244, page.test.tsx +96; CU exit 0 |
| S-9.v1 | named tests pass | Implemented | CU exit 0; names OverviewTab.test.tsx:92/109/143/218, IntentCard.test.tsx:209, page.test.tsx:129/146/167 |
| S-10.f | step 10 files (5 entries) | Implemented | constants.ts, brief.ts, errors.ts, kernel/errors.ts, error-status.ts, brief-domain.test.ts in diff stat |
| S-10.a1 | constants (caps, budget, limits, deadlines) | Implemented | constants.ts (51 lines) |
| S-10.a2 | domain types | Implemented | domain/brief.ts (96 lines) |
| S-10.a3 | four error constructors | Implemented | domain/errors.ts (28 lines); brief-domain.test.ts:12-41 |
| S-10.a4 | codes in kernel and error-status | Implemented | kernel/errors.ts:34-35, error-status.ts:34-35 |
| S-10.v1 | brief-domain tests pass; typecheck 0 | Implemented | SU exit 0, TS exit 0; names at brief-domain.test.ts:12/19/32/41 |
| S-11.f | step 11 files (3 entries + test) | Implemented | hunks.ts, file-ref.ts, grounding.ts, brief-grounding.test.ts in diff stat |
| S-11.a1 | `hunkNewLines` | Implemented | hunks.ts (41 lines); brief-grounding.test.ts:78 |
| S-11.a2 | domain `parseFileRef` | Implemented | file-ref.ts; brief-grounding.test.ts:113 |
| S-11.a3 | `groundAnswer` rule order, caps, dropped counts | Implemented | grounding.ts (140 lines); brief-grounding.test.ts:65-160 |
| S-11.a4 | `toBriefRisks` | Implemented | brief-grounding.test.ts:169 |
| S-11.v1 | grounding tests pass, one per criterion | Implemented | SU exit 0; tests AC-54…AC-62, AC-26 present |
| S-12.f | step 12 files (4 + test) | Implemented | linked-issue.ts, missing.ts, prompt.ts, fit-input.ts, brief-input.test.ts in diff stat |
| S-12.a1 | `firstIssueNumber` agrees with `resolveLinkedIssue` | Implemented | brief-input.test.ts:158/184 |
| S-12.a2 | missing constructors, `trustedNotes` fixed vocabulary | Implemented | missing.ts; brief-input.test.ts:60/66/92 |
| S-12.a3 | `SYSTEM_PROMPT` ≤ 1 000 and renderers | Implemented | prompt.ts (144 lines); brief-input.test.ts:379 system unchanged |
| S-12.a4 | `fitInput` cap stage (incl. one-line cut) then budget steps 1–5 | Implemented | fit-input.ts; brief-input.test.ts:204-377 |
| S-12.a5 | constant wrap labels; no hunk in input type | Implemented | brief-input.test.ts:66/133 |
| S-12.v1 | brief-input tests pass with named cases | Implemented | SU exit 0; names present at input.test:60-414 (real tokenizer at :379) |
| S-13.f | step 13 files (4 entries + hook) | Implemented | diff-viewer files, DiffTab files, useDiffJump.ts, page.tsx/.test in diff stat (ddfc0eb 16 files) |
| S-13.a1 | `highlight` prop through DiffViewer/FileCard/CodeLine, data attributes | Implemented | FileCard.test.tsx:379 |
| S-13.a2 | DiffTab `target` + `useDiffJump` (open group/card, wait, flat list) | Implemented | DiffTab.test.tsx:1215-1301 |
| S-13.a3 | scroll helper below `--pr-header-height`, no `scrollIntoView` | Implemented | helpers.test.ts:98; Grep: `scrollIntoView` only in pre-existing ReviewRunAccordion.tsx:48; LIVE row below header |
| S-13.a4 | page passes `target`; tab change drops file/line | Implemented | page.test.tsx:191/202 |
| S-13.v1 | DiffTab, diff-viewer, page tests pass with named cases | Implemented | CU exit 0; names for AC-64…AC-74 present |
| S-14.f | step 14 files (4 entries + test) | Implemented | ports.ts, get-pr-brief.ts, generate-pr-brief.ts, fingerprint.ts, brief-use-cases.test.ts in diff stat |
| S-14.a1 | structural ports | Implemented | application/ports.ts (155 lines) |
| S-14.a2 | `GetPrBrief` (404, corrupt, stale rule) | Implemented | get-pr-brief.ts:29-41 |
| S-14.a3 | `GeneratePrBrief` order: load, lock, model, ensureConfigured, collect, fit, one call, ground, meta, upsert | Implemented | generate-pr-brief.ts:109-204 |
| S-14.a4 | exactly one log line per generation past the lock, no text | Implemented | generate-pr-brief.ts:132-135, 343-361; brief-use-cases.test.ts:501 |
| S-14.a5 | lock released in `finally` | Implemented | generate-pr-brief.ts:132-133; use-cases:489 |
| S-14.v1 | brief-use-cases tests pass with named cases | Implemented | SU exit 0; names at use-cases:215-518 |
| S-15.f | step 15 files (8 entries + helper + test) | Implemented | all in diff stat (manual-timer.ts, brief-infrastructure.test.ts included) |
| S-15.a1 | snapshot reader in one repeatable-read read-only transaction | Implemented | drizzle-pull-snapshot.reader.ts (52 lines); brief.it.test.ts:192 (IT) |
| S-15.a2 | `Sha256Hasher` | Implemented | sha256.hasher.ts; brief-infrastructure.test.ts:45 |
| S-15.a3 | repository, mapper, store error | Implemented | drizzle-pr-brief.repository.ts, pr-brief.mapper.ts, brief-store.error.ts; infra tests :19/:32/:127 |
| S-15.a4 | in-memory locks | Implemented | brief-infrastructure.test.ts:58 |
| S-15.a5 | untrusted wrapper | Implemented | brief-infrastructure.test.ts:71 |
| S-15.a6 | `SetTimeoutTimer` | Implemented | set-timeout.timer.ts; infra test :98 |
| S-15.a7 | `ManualTimer` with `waitForPending` | Implemented | test/helpers/manual-timer.ts; infra test :82 |
| S-15.v1 | infra tests pass incl. "the fixture's files_fingerprint equals filesFingerprint of its files with the real hasher" | Partial | SU exit 0 and tests for mapper, locks, timer, wrapper, store error exist. Absent: the fixture-equality check; replaced by a scheme test (brief-infrastructure.test.ts:45). Recorded as wontfix by the user (fixes.md GAP-S-15.v1; fixture holds no files) |
| S-16.f | step 16 files (3 entries + 4) | Implemented | schema, gateway, github-linked-issue.source, openai.ts, provider-keys.ts, container.ts, two tests in diff stat |
| S-16.a1 | answer schema | Implemented | brief-answer.schema.ts (43 lines) |
| S-16.a2 | gateway per provider: fresh client, `maxRetries: 0`, SDK timeout 120 s, counting fetch, tokens, OpenRouter params | Implemented | gateway.ts:20/190/210/252/262; transport tests per provider (IT) |
| S-16.a3 | 90 s deadline with abort, late answers ignored | Implemented | gateway.test.ts:246/258/267/283; transport.it:227/247/276 |
| S-16.a4 | retry only without HTTP response, ≤ 3 requests; HTTP error/ body failure no retry | Implemented | transport.it:145/160/183/196 |
| S-16.a5 | `PROVIDER_KEY_NAMES` used by container and gateway | Implemented | provider-keys.ts:2; container.ts:14/170-185; gateway.ts:5/136 |
| S-16.a6 | no provider text in errors/logs | Implemented | transport.it:183 "provider text stays out of the response and the log" (IT) |
| S-16.a7 | linked-issue source with 10 s race | Implemented | github-linked-issue.source.ts; brief-linked-issue.test.ts:35-77 |
| S-16.v1 | gateway + linked-issue tests pass with named cases | Implemented | SU exit 0; names at gateway.test:174-353, linked-issue.test:35/59/68/77 |
| S-17.f | step 17 files (4 entries; routes-smoke conditional) | Implemented | dto.ts, routes.ts, index.ts, composition.ts in diff stat; routes-smoke.test.ts not changed (file lists no routes per collected.md; SU exit 0) |
| S-17.a1 | `dto.ts` domain → contract | Implemented | dto.ts (33 lines); brief.it.test.ts:245 |
| S-17.a2 | routes with params/response, POST rate limit | Implemented | routes.ts:15/22/29-31 |
| S-17.a3 | `createBriefModule` returning `routes` | Implemented | brief/index.ts (81 lines) |
| S-17.a4 | composition: build module, overrides, register after blast | Implemented | composition.ts:34/103-117/136 |
| S-17.v1 | `pnpm typecheck` 0 errors | Implemented | TS exit 0 |
| S-17.v2 | routes-smoke + brief-use-cases pass | Implemented | SU exit 0 (routes-smoke 6 tests) |
| S-17.v3 | `arch:check` no new violations | Implemented | AR exit 0, 0 errors (15 warnings, legacy flat-module only) |
| S-17.v4 | `check-layers.mjs` no new error | Implemented | CL exit 0 "OK" |
| S-18.f | `server/test/brief.it.test.ts` | Implemented | in diff stat (678 lines) |
| S-18.a1 | suite scenarios (GET/POST cases, inputs, failures, lock, rate limit, workspace, log) | Implemented | 26 tests pass (IT log lines 101-117); names at brief.it.test.ts:121-648; 0 `llmCalls` asserts at :79/129/144 |
| S-18.v1 | `vitest list` lists the tests | Implemented | IT lists and runs 26 tests of brief.it.test.ts, exit 0 |
| S-19.f | `server/test/brief-transport.it.test.ts` | Implemented | in diff stat (313 lines) |
| S-19.a1 | transport scenarios per provider | Implemented | 32 tests pass (IT log lines 118-138); names transport.it:104-303 |
| S-19.v1 | `vitest list` lists the tests | Implemented | IT runs 32 tests, exit 0 |
| S-20.f | flow json + two docs | Implemented | 10-pr-brief.flow.json, e2e/README.md +1, how-e2e-works.md +2 in diff stat |
| S-20.a1 | flow steps (open #482, wait text, no click, settings assertion) | Implemented | 10-pr-brief.flow.json:5-17 |
| S-20.a2 | flow row in both docs | Implemented | e2e/README.md +1, docs/how-e2e-works.md +2 |
| S-20.v1 | `npm run typecheck` 0 errors | Implemented | e2e:typecheck exit 0 |
| S-20.v2 | flow runs with `E2E_ONLY=10` | Implemented | evidence-0 addendum: exit 0, "1/1 flows passed"; e2e-full-summary.txt line 10 |
| S-21.f | docs files (5 entries) | Implemented | pr-brief.md +281, docs/README.md +1, README.md +11, llm-providers-and-cost.md +32, pr-page-data-flow.md in diff stat |
| S-21.a1 | `server/docs/pr-brief.md` content areas | Implemented | file present, 281 lines; Grep 12 matches of the key terms |
| S-21.a2 | rows in docs README, server README, llm doc, client doc | Implemented | stat lines of the four files |
| S-21.v1 | grep `brief_in_progress|fitInput|attempts` in pr-brief.md → matches | Implemented | Grep count 12 |
| S-21.v2 | grep `/pulls/:id/brief` in server/README.md → 2 matches | Implemented | Grep count 2 |
| T-1 | server unit suites listed in the test plan | Implemented | SU exit 0; all listed files present in diff stat |
| T-2 | server integration lane incl. brief suites and settings-models | Implemented | IT exit 0, 21 files / 187 tests (at 53d81c8). 743bf33 changed server brief code, so the two brief suites were re-run at HEAD: brief.it.test.ts + brief-transport.it.test.ts 2 files / 58 tests passed (pack). The other integration files (incl. settings-models.it) were not re-run; the pack lists only brief-module changes in 743bf33 |
| T-3 | client tests listed in the test plan | Implemented | CU exit 0 (579 tests) |
| T-4 | `E2E_ONLY=10` then full `./scripts/e2e.sh` | Implemented | flow 10 1/1 (evidence-0 addendum); full run at 6d5ac69 10/10 (e2e-full-summary.txt), both keyless isolated copies |
| T-5 | package checks: arch:check, check-layers, client architecture tests | Implemented | AR, CL, client:architecture-tests exit 0 (evidence-1) |
| T-6 | plan coverage `sdd.mjs coverage` → ok | Implemented | coverage.txt / commands.md line 57: ok, 97 ids, 21 steps, problems [] |
| T-7 | manual live check of the listed browser items, each recorded | Implemented | LIVE (stage 9) records 14 of 16 items (AC-05, 14, 28, 64, 65, 68, 69, 70, 71, 74, 76, NFR-07 and more). L10 closes the other two: AC-29 (screens 13, 14) and AC-79 (screen 15). L10 also records P2-8 stale (empty commit 8f6923d on `demo/spec-violation` → "Outdated" banner, no automatic regeneration, `17-pr9-brief-outdated-p28.jpg`), missing-data list on zustand #3585 (`16-zustand-brief-missing-data.jpg`), AC-71 not-in-diff notice (`09-pr9-not-in-diff.jpg`), P1-6 reload with no POST (`10-pr9-after-reload.jpg`) |
| A-1 | correction: cost line always `k` with one decimal, money via `formatUsd` (overrides S-7 "below 1 000 plain numbers") | Implemented | helpers.ts:13-28; helpers.test.ts:12-22; BriefBanner.test.tsx, brief-messages.test.tsx updated in 6d5ac69; fixes.md GAP-AC-15 closed; LIVE `$0.0042 · 6.1k→0.9k` |

### Traceability (AC → step → test → commit)
Commit codes: G1 95773c9 (steps 1-2), G2 e033d17 (3-4), G3 0c9ac67 (5-9), G5 ddfc0eb (13), G4 7c87471 (10-12), G6 9dc8c75 (14-17), G7 4299f1e (18-19), G8 53d81c8 (20-21), FIX 6d5ac69, FIX2 743bf33 (live check F1, F5; spec amended).

| AC/NFR | steps | test or check | commit | verdict |
|---|---|---|---|---|
| AC-01 | 7, 9, 20 | OverviewTab.test.tsx:92, BriefStatus.test.tsx:12, e2e flow 10 | 0c9ac67, 53d81c8 | Implemented |
| AC-02 | 5, 7 | brief.test.tsx:111, BriefStatus.test.tsx:20, OverviewTab.test.tsx:102 | 0c9ac67 | Implemented |
| AC-03 | 5, 7, 9 | brief.test.tsx:68, OverviewTab.test.tsx:109 | 0c9ac67 | Implemented |
| AC-04 | 7 | BriefStatus.test.tsx:27, BriefBanner.test.tsx:56 | 0c9ac67 | Implemented |
| AC-05 | 9 | OverviewTab.test.tsx:143; LIVE | 0c9ac67 | Implemented |
| AC-06 | 8 | ReviewFocusCard.test.tsx:17 | 0c9ac67 | Implemented |
| AC-07 | 8 | RiskAreas.test.tsx:21 | 0c9ac67 | Implemented |
| AC-08 | 8 | ReviewFocusCard.test.tsx:23 | 0c9ac67 | Implemented |
| AC-09 | 8 | RiskAreas.test.tsx:34 | 0c9ac67 | Implemented |
| AC-10 | 8 | RiskAreas.test.tsx:34 | 0c9ac67 | Implemented |
| AC-11 | 9 | IntentCard.test.tsx:209 | 0c9ac67 | Implemented |
| AC-12 | 8 | RiskAreas.test.tsx:73 | 0c9ac67 | Implemented |
| AC-13 | 8 | ReviewFocusCard.test.tsx:40 | 0c9ac67 | Implemented |
| AC-14 | 6, 7 | review-summary.test.ts:40/48, BriefBanner.test.tsx:21 | 0c9ac67 | Implemented |
| AC-15 | 7 | BriefBanner.test.tsx:28, helpers.test.ts:12/17 | 0c9ac67, 6d5ac69 | Implemented |
| AC-16 | 7 | BriefBanner.test.tsx:36, helpers.test.ts:22 | 0c9ac67, 6d5ac69 | Implemented |
| AC-17 | 6, 7 | review-summary.test.ts:62, BriefBanner.test.tsx:42 | 0c9ac67 | Implemented |
| AC-18 | 7, 12, 14, 18 | MissingDataNotice.test.tsx:10, brief-input.test.ts:92, brief.it.test.ts:359 | 0c9ac67, 7c87471, 9dc8c75, 4299f1e | Implemented |
| AC-19 | 12 | brief-input.test.ts:60/66 | 7c87471 | Implemented |
| AC-20 | 7, 8 | brief-messages.test.tsx:44 | 0c9ac67 | Implemented |
| AC-21 | 8 | RiskAreas.test.tsx:51, ReviewFocusCard.test.tsx:46; LIVE keyboard | 0c9ac67 | Implemented |
| AC-22 | 14, 17, 18 | brief-use-cases.test.ts:215, brief.it.test.ts:133 | 9dc8c75, 4299f1e | Implemented |
| AC-23 | 5, 14, 17, 18 | brief.test.tsx:43, brief.it.test.ts:121 | 0c9ac67, 9dc8c75, 4299f1e | Implemented |
| AC-24 | 14, 15, 18 | brief-infrastructure.test.ts:32, brief.it.test.ts:147 | 9dc8c75, 4299f1e | Implemented |
| AC-25 | 14, 16, 19 | brief-use-cases.test.ts:260, transport.it:129 | 9dc8c75, 4299f1e | Implemented |
| AC-26 | 1, 11, 16 | brief-grounding.test.ts:169, contracts.test.ts:336, gateway.test:304 | 95773c9, 7c87471, 9dc8c75 | Implemented |
| AC-27 | 14, 15, 18 | brief-infrastructure.test.ts:19, brief.it.test.ts:211 | 9dc8c75, 4299f1e | Implemented |
| AC-28 | 5, 18 | brief.test.tsx:52, brief.it.test.ts:133; LIVE reload | 0c9ac67, 4299f1e | Implemented |
| AC-29 | 5, 7 | brief.test.tsx:90; LIVE 2026-12-08 screens 13, 14 | 0c9ac67 | Implemented |
| AC-30 | 1, 14, 18, 19, 21 | brief.it.test.ts:245, brief-use-cases.test.ts:298 | 95773c9, 9dc8c75, 4299f1e, 53d81c8 | Implemented |
| AC-31 | 1, 17 | shared-brief-copies.test.ts:6, brief-contract.test.ts:12 | 95773c9, 9dc8c75 | Implemented |
| AC-32 | 14, 15, 18 | brief-use-cases.test.ts:242/250, brief.it.test.ts:167/181 | 9dc8c75, 4299f1e | Implemented |
| AC-33 | 5, 7 | brief.test.tsx:60, BriefBanner.test.tsx:50 | 0c9ac67 | Implemented |
| AC-34 | 5, 9 | brief.test.tsx:103, page.test.tsx:129 | 0c9ac67 | Implemented |
| AC-35 | 14, 16, 19 | gateway.test:203, transport.it:129 | 9dc8c75, 4299f1e | Implemented |
| AC-36 | 1, 19, 20 | feature-models.test.ts:12, transport.it:104, e2e flow 10 | 95773c9, 4299f1e, 53d81c8 | Implemented |
| AC-37 | 14, 15, 18 | brief-use-cases.test.ts:323/334, brief.it.test.ts:192 | 9dc8c75, 4299f1e | Implemented |
| AC-38 | 3, 14, 18 | intent-use-cases.test.ts:624, brief-use-cases.test.ts:345 | e033d17, 9dc8c75, 4299f1e | Implemented |
| AC-39 | 3, 14, 18 | intent-use-cases.test.ts:615, brief.it.test.ts:331 | e033d17, 9dc8c75, 4299f1e | Implemented |
| AC-40 | 3, 14, 18 | brief.it.test.ts:311 | e033d17, 9dc8c75, 4299f1e | Implemented |
| AC-41 | 3, 14, 18 | blast-use-case.test.ts:123, brief.it.test.ts:359 | e033d17, 9dc8c75, 4299f1e | Implemented |
| AC-42 | 3, 14, 18 | brief-use-cases.test.ts:374, brief.it.test.ts:331 | e033d17, 9dc8c75, 4299f1e | Implemented |
| AC-43 | 3, 14, 18 | brief-use-cases.test.ts:389, brief.it.test.ts:390 | e033d17, 9dc8c75, 4299f1e | Implemented |
| AC-44 | 3, 12 | reviews-classify-paths.test.ts:30, brief-input.test.ts:128/147/157/168; LIVE 2026-12-08 | e033d17, 7c87471, 743bf33 | Implemented |
| AC-45 | 12 | brief-input.test.ts:143 | 7c87471 | Implemented |
| AC-46 | 12 | brief-input.test.ts:149 | 7c87471 | Implemented |
| AC-47 | 2, 12, 14, 18 | github-issue-once.test.ts:23, brief.it.test.ts:403 | 95773c9, 7c87471, 9dc8c75, 4299f1e | Implemented |
| AC-48 | 12, 18 | brief-input.test.ts:192, brief.it.test.ts:403 | 7c87471, 4299f1e | Implemented |
| AC-49 | 2, 16, 18 | github-issue-once.test.ts:64, brief-linked-issue.test.ts:59, brief.it.test.ts:422 | 95773c9, 9dc8c75, 4299f1e | Implemented |
| AC-50 | 4, 18 | project-context-use-cases.test.ts:412-450, brief.it.test.ts:491 | e033d17, 4299f1e | Implemented |
| AC-51 | 4, 18 | project-context-use-cases.test.ts:465, brief.it.test.ts:509 | e033d17, 4299f1e | Implemented |
| AC-52 | 4, 18 | project-context-use-cases.test.ts:484, brief.it.test.ts:311 | e033d17, 4299f1e | Implemented |
| AC-53 | 12, 21 | brief-input.test.ts:204-332 | 7c87471, 53d81c8 | Implemented |
| AC-54 | 11 | brief-grounding.test.ts:65 | 7c87471 | Implemented |
| AC-55 | 11 | brief-grounding.test.ts:78 | 7c87471 | Implemented |
| AC-56 | 11 | brief-grounding.test.ts:87 | 7c87471 | Implemented |
| AC-57 | 11 | brief-grounding.test.ts:92 | 7c87471 | Implemented |
| AC-58 | 11 | brief-grounding.test.ts:113, helpers.test.ts:86 | 7c87471, 0c9ac67 | Implemented |
| AC-59 | 11 | brief-grounding.test.ts:120 | 7c87471 | Implemented |
| AC-60 | 11 | brief-grounding.test.ts:125 | 7c87471 | Implemented |
| AC-61 | 11 | brief-grounding.test.ts:154 | 7c87471 | Implemented |
| AC-62 | 11 | brief-grounding.test.ts:160 | 7c87471 | Implemented |
| AC-63 | 14, 18 | brief-use-cases.test.ts:316, brief.it.test.ts:282 | 9dc8c75, 4299f1e | Implemented |
| AC-64 | 8, 9, 13 | page.test.tsx:146/191, OverviewTab.test.tsx:235; LIVE | 0c9ac67, ddfc0eb | Implemented |
| AC-65 | 13 | DiffTab.test.tsx:1215, helpers.test.ts:98; LIVE | ddfc0eb | Implemented |
| AC-66 | 13 | DiffTab.test.tsx:1226 | ddfc0eb | Implemented |
| AC-67 | 13 | DiffTab.test.tsx:1242/1251 | ddfc0eb | Implemented |
| AC-68 | 13 | DiffTab.test.tsx:1275; LIVE | ddfc0eb | Implemented |
| AC-69 | 13 | page.test.tsx:202; LIVE Back | ddfc0eb | Implemented |
| AC-70 | 8, 9 | RiskAreas.test.tsx:63; LIVE | 0c9ac67 | Implemented |
| AC-71 | 8, 9 | helpers.test.ts:91, page.test.tsx:167; LIVE | 0c9ac67 | Implemented |
| AC-72 | 13 | DiffTab.test.tsx:1284 | ddfc0eb | Implemented |
| AC-73 | 13 | DiffTab.test.tsx:1292 | ddfc0eb | Implemented |
| AC-74 | 8, 13 | ReviewFocusCard.test.tsx:32, DiffTab.test.tsx:1301; LIVE | 0c9ac67, ddfc0eb | Implemented |
| AC-75 | 10, 14, 16, 18 | brief-domain.test.ts:32, brief.it.test.ts:527; LIVE keyless | 7c87471, 9dc8c75, 4299f1e | Implemented |
| AC-76 | 7 | GenerationNotice.test.tsx:20; LIVE | 0c9ac67 | Implemented |
| AC-77 | 10, 14, 16, 19 | brief-domain.test.ts:19, transport.it:183/196 | 7c87471, 9dc8c75, 4299f1e | Implemented |
| AC-78 | 10, 14, 16, 19 | brief-use-cases.test.ts:450, transport "AC-78" tests | 7c87471, 9dc8c75, 4299f1e | Implemented |
| AC-79 | 7 | GenerationNotice.test.tsx:26, OverviewTab.test.tsx:200; LIVE 2026-12-08 screen 15 | 0c9ac67 | Implemented |
| AC-80 | 7, 10, 14, 18 | brief-domain.test.ts:41, brief.it.test.ts:548, GenerationNotice.test.tsx:33 | 0c9ac67, 7c87471, 9dc8c75, 4299f1e | Implemented |
| AC-81 | 10, 14, 15, 18 | brief-infrastructure.test.ts:58, brief.it.test.ts:562 | 7c87471, 9dc8c75, 4299f1e | Implemented |
| AC-82 | 7 | GenerationNotice.test.tsx:39 | 0c9ac67 | Implemented |
| AC-83 | 17, 18 | brief.it.test.ts:586 | 9dc8c75, 4299f1e | Implemented |
| AC-84 | 7 | GenerationNotice.test.tsx:44 | 0c9ac67 | Implemented |
| AC-85 | 17, 18 | brief.it.test.ts:619 | 9dc8c75, 4299f1e | Implemented |
| AC-86 | 17, 18 | brief.it.test.ts:636 | 9dc8c75, 4299f1e | Implemented |
| AC-87 | 7, 9 | BriefStatus.test.tsx:33, OverviewTab.test.tsx:218 | 0c9ac67 | Implemented |
| AC-88 | 14, 16, 19 | brief-use-cases.test.ts:479, transport.it:276 | 9dc8c75, 4299f1e | Implemented |
| AC-89 | 16, 19 (spec amendment of 743bf33; not in the plan's `covers:`) | brief-model-gateway.test.ts:329, brief-transport.it.test.ts:124; LIVE 2026-12-08 screen 18 | 743bf33 | Implemented |
| AC-90 | 12 (spec amendment of 743bf33; not in the plan's `covers:`) | brief-input.test.ts:177; LIVE 2026-12-08 screens 19, 20 | 743bf33 | Implemented |
| NFR-01 | 14, 16, 18, 19 | brief-use-cases.test.ts:272, transport.it:303 | 9dc8c75, 4299f1e | Implemented |
| NFR-02 | 12 | brief-input.test.ts:379 | 7c87471 | Implemented |
| NFR-03 | 16, 19 | transport.it:116/124, gateway.test:196/329; LIVE 2026-12-08 screen 18 | 9dc8c75, 4299f1e, 743bf33 | Implemented |
| NFR-04 | 16, 19 | transport.it:145/160, gateway.test:174/184 | 9dc8c75, 4299f1e | Implemented |
| NFR-05 | 12 | brief-input.test.ts:134/147 | 7c87471, 743bf33 | Implemented |
| NFR-06 | 14, 18, 19, 21 | brief-use-cases.test.ts:501, brief.it.test.ts:648 | 9dc8c75, 4299f1e, 53d81c8 | Implemented |
| NFR-07 | 7, 8 | BriefBanner.test.tsx:63, RiskAreas.test.tsx:84; LIVE | 0c9ac67 | Implemented |
| NFR-08 | 14, 16, 19 | gateway.test:246/258/283, transport.it:227/247 | 9dc8c75, 4299f1e | Implemented |
| NFR-09 | 2, 16, 18 | github-issue-once.test.ts:33, brief.it.test.ts:439 | 95773c9, 9dc8c75, 4299f1e | Implemented |

### Open rows
Closed in this update: AC-29, AC-79, T-7 (LIVE 2026-12-08). No traceability row is open for AC-89, AC-90, AC-44, NFR-03, NFR-05 (each has step, test and commit 743bf33); AC-89 and AC-90 are not named in the plan's `covers:` (spec amendment after the plan).
- S-8.v1 — Partial: the named jsdom case "AC-21: Tab, Enter and Space activate, aria-expanded toggles" does not exist (RiskAreas.test.tsx:51 asserts native buttons only); the keyboard behaviour is shown LIVE 2026-12-08 (screens 11, 12) but the verify check asks for the named test.
- S-15.v1 — Partial: fixture-fingerprint equality check absent; scheme test instead. Accepted deviation, user decision wontfix (fixes.md GAP-S-15.v1, 2026-12-08).

Known follow-ups deferred by the user on 2026-12-08 (not failures of an AC; no row changed):
- F2: the "File not in this PR's diff" notice (AC-71) renders at the top of the brief section and is out of view when a focus item far below is clicked; AC-71 is met literally (AC-71 stays Implemented).
- F3: in expanded risk details the file button precedes the toggle in DOM order, so Tab skips it (a11y, minor); AC-21 requires keyboard buttons with `aria-expanded`, which hold (AC-21 stays Implemented).
- F4 (model quality, L10) is superseded by the F5 fix (AC-44, AC-90).

Accepted deviations (user decisions, recorded in fixes.md and collected.md):
- Cost line always in `k` with one decimal, money through `formatUsd` (`$0.0040`), overriding the plan's step-7 "below 1 000 plain numbers"; GAP-AC-15 closed in 6d5ac69 (S-7.a2, AC-15.3, A-1).
- Fixture-fingerprint equality replaced by a scheme test (S-15.v1, wontfix).
- Plan-accepted: browser Verify lines proven in jsdom plus the manual live check (LIVE); spec Verify of AC-37 proved at the application ring with a double and end to end in `brief.it.test.ts:192`.
- Security-review notes (not items): brief system prompt has its own data-not-instructions paragraph rather than reviewer-core `INJECTION_GUARD`; about 1.9 s for a hostile 64 KB description in `brief-input.test.ts` (bounded by the 5/min limit).

### Unplanned changes
- server/test/helpers/brief-harness.ts — added (shared harness for the two integration suites)
- server/src/modules/brief/infrastructure/deadline.ts — added (`withDeadline`, used by gateway and issue source)
- server/insights.md — changed (12 lines)
- client/src/test/brief-fixture.ts — added (test support)
- client/src/components/diff-viewer/{helpers.ts, highlight.ts, index.ts} — changed/added (hasNewSideLine export, highlight type)
- client/src/app/repos/[repoId]/pulls/[number]/_components/DiffTab/constants.ts — changed (jump margin)
- client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/IntentCard/styles.ts — changed (slot style)
- client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/RiskAreas/_components/RiskRow/styles.ts — added
- docs/homework/hw5/evidence/9/** and .claude/agent-runs/2026-12-07-pr-brief/** — evidence artefacts, outside the plan's file lists (not in the base..HEAD stat)
- docs/homework/hw5/evidence/10/** (notes.md, screens, JSON captures) — untracked/git-excluded evidence artefacts of the stage-10 live check
- specs/2026-12-07-pr-brief/spec.md — changed in 743bf33 (AC-44, NFR-03, NFR-05 amended; AC-89, AC-90 added)
- docs/retros/ledger.md — changed, uncommitted in the working tree (git status at session start)
- Server brief files changed by 743bf33 (domain/constants.ts, domain/hunks.ts, domain/prompt.ts, infrastructure/sdk-brief-model.gateway.ts and tests) are files of plan steps 10-12 and 16; the commit's exact file list is not in the pack

### Claims not backed by evidence
- collected.md G3: "AC-21 keyboard activation not simulated (asserts native buttons)" — consistent with the tests; the keyboard behaviour is shown only by LIVE (S-8.v1 Partial).
- collected.md G4: "AC-53 budget order test monotone, not exact sequence" — not contradicted: brief-input.test.ts:278 asserts monotone order, :332 asserts the first-fit stop; S-12.a4 Implemented.
- collected.md G8: "Flow 10 … not run in browser yet" — superseded by the keyless isolated run (exit 0, 10/10 at 6d5ac69).
- live-check.md "AC-29/AC-79 covered by jsdom tests and server transport suites" — superseded: the browser behaviour is now shown LIVE 2026-12-08 (AC-29, AC-79, T-7 Implemented).
- L10 "F1 fixed / F5a fixed" and the screenshots 11-20 — the figures (tokens, cost, dropped counts, URLs) come from the running notes and the pack; the screenshots are git-excluded and were not opened by the verifier. Code and tests behind both fixes were read and match (AC-44, AC-89, AC-90); the live figures are not independently reproducible from the repo.
- Pack: "client/e2e suites not re-run in this stage" — consistent; the client was not changed, so CU/e2e results stand for client code; the server-side e2e path (flow 10, no model call) was not re-run at 743bf33.
- No report claim was contradicted by the evidence.

### Missing inputs
- none
