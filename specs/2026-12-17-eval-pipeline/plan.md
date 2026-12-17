## Development Plan: Eval Pipeline for product review agents
Status: ready
Spec: specs/2026-12-17-eval-pipeline/spec.md (SPEC-03)

### Acceptance criteria (from the spec)
Ids the spec marks as removed are left out.
- AC-01: "Turn into eval case" on decided findings
- AC-02: action unavailable with the reason as text
- AC-03: preview before saving, nothing stored
- AC-04: accepted → confirmed `must_find`
- AC-05: dismissed → draft `must_not_flag`
- AC-06: name, file and lines editable in the preview
- AC-07: only the finding's file section, exact path, source recorded
- AC-08: `eval_diff_unavailable`
- AC-09: `eval_diff_too_large`, no truncation
- AC-10: `eval_finding_not_in_diff`
- AC-12: one case per finding, also for simultaneous requests
- AC-13: "View eval case" on a converted finding
- AC-14: case independent of PR, review and finding
- AC-16: preview loading, saving and failed states
- AC-17: case view
- AC-18: edit name, note, expectations
- AC-19: expectation validation names the expectation
- AC-20: confirm a draft
- AC-21: deleting a case keeps runs
- AC-22: deleting an agent deletes its cases, keeps runs
- AC-23: dataset version
- AC-24: start a full run, 202 before any case ends
- AC-25: single run
- AC-26: complete snapshot before the first model call
- AC-27: run unaffected by later edits
- AC-28: run configuration stored and shown
- AC-29: fingerprint follows rendered skills
- AC-30: exact model inputs, no review, finding or agent run
- AC-31: one running run per agent
- AC-32: no confirmed case / draft case
- AC-33: more than 50 cases
- AC-34: disabled agent accepted
- AC-35: scoring without model, database or network
- AC-36: match on file and overlap
- AC-37: one-to-one maximum matching, stable labels
- AC-38: `must_not_flag` violations lower precision
- AC-39: path and range normalisation
- AC-40: pass rule
- AC-41: duplicates and unlabelled shown, not counted
- AC-42: run metrics by the formulas
- AC-43: zero denominator → null, "n/a"
- AC-44: grounding rate with invalid citations and dropped findings
- AC-45: limits of measurement stated
- AC-46: case error isolated and left out of metrics
- AC-47: valid empty answer is scored
- AC-48: final run status and coverage text
- AC-49: failed run has null metrics and a reason
- AC-50: boot recovery of interrupted runs
- AC-51: missing API key → `config_error`, link to Settings
- AC-52: store failure stops the run
- AC-53: polling with progress, survives reload
- AC-54: newest 50 runs of an agent
- AC-55: run detail
- AC-56: Compare for exactly two usable runs, ordered by start
- AC-57: comparison on shared cases plus own totals
- AC-58: comparison warnings
- AC-59: no shared case
- AC-60: no delta for null metric or unknown cost
- AC-61: prompt diff and configuration differences
- AC-62: same configuration → model noise
- AC-63: `eval_run_not_comparable`
- AC-64: Evals tab with deep link
- AC-65: tab tiles
- AC-66: "Eval cases · X/Y passing"
- AC-67: latest result per case
- AC-68: "Edited since last result"
- AC-69: run, edit, delete, confirm per row
- AC-70: "Run all evals" needs agreement
- AC-71: dashboard entry and recent runs, incl. deleted agents
- AC-72: dashboard agent list
- AC-73: agent eval page tiles with deltas
- AC-74: loading, empty and error states
- AC-75: `pnpm verify:l06`
- AC-76: one contract file, identical copies
- AC-77: mandatory checks without Docker, DB, network, keys
- AC-78: migration
- AC-79: 8 curated cases (delivered by hand)
- AC-80: sensitivity runs (delivered by hand)
- AC-81: case by hand
- AC-82: unreadable or too wide pasted diff
- AC-83: diff edit rechecks expectations
- AC-84: trend chart
- AC-85: chart tooltip
- AC-86: dataset change marks
- AC-87: metric drop banner
- AC-88: Promote
- AC-89: integration checks in `verify:l06`
- AC-90: preview warnings
- AC-91: full-file finding kinds
- AC-92: order of start checks
- AC-93: keyboard in dialogs
- AC-94: text names and signs
- AC-95: extended checks in `verify:l06`
- AC-96: "Run case" in the Case Editor
- NFR-01: model call and HTTP request budget
- NFR-02: input and output token limits
- NFR-03: 3 in flight, 180 s abort
- NFR-05: cost null when unknown
- NFR-06: no execution of embedded HTML, untrusted delimiters
- NFR-07: 422 and 404 on every route
- NFR-08: one log line, no content

### Scope
In: new server module `server/src/modules/evals/`; one contract file in both copies of `@devdigest/shared`; replacement of the unused `eval_cases` / `eval_runs` tables and the new `eval_run_results`; small additions to the reviews facade; boot recovery in `app.ts`; client case dialog, Evals tab, `/eval` pages, comparison; all P3 groups; `verify:l06`; one e2e flow; docs.
Out of scope: `reviewer-core` and `mcp-server` (no change); shared LLM adapters; cancelling or deleting runs; "Run all agents"; the skill page's Evals tab; proposals P-1 and P-2; changes to the demo seed; the paid runs of AC-79 and AC-80.

### Context used
- `server/src/modules/reviews/{run-executor,diff-loader,helpers,index}.ts`, `domain/skill-block.ts` — inputs of a review (`taskLine`, `formatSkillBlock`, strategy, `prDescription`), clone diff first, else stored patches.
- `reviewer-core/src/{grounding.ts,prompt.ts,review/run.ts}` — `reviewPullRequest` returns `review.findings` (kept) and `dropped[]`; it never passes `maxTokens`, so the provider must add it; usage is lost when it throws.
- `server/src/adapters/llm/{openai,anthropic}.ts`, `reviewer-core/src/llm/openrouter.ts` — no signal, no `fetch` option, hidden retries: they cannot be decorated into the eval limits.
- `server/src/modules/brief/infrastructure/{sdk-brief-model.gateway,set-timeout.timer,brief-store.error,drizzle-pull-snapshot.reader}.ts`, `server/test/helpers/{brief-harness,manual-timer}.ts` — the pattern: fresh SDK client, `maxRetries: 0`, counting `fetch`, one deadline, safe store errors, repeatable-read snapshot, transport double.
- `server/src/adapters/git/diff-parser.ts` — path comes from `+++`; a trailing empty line counts as a context line; without `diff --git` a second file is merged into the first.
- `server/src/db/schema/{eval,agents,reviews,runs}.ts`, migrations `0000`–`0015`, `server/node_modules/drizzle-kit/bin.cjs` — old tables are referenced only by the schema; drizzle-kit asks an interactive rename question when one diff both drops and adds columns of a table.
- `server/src/app.ts`, `server/src/composition.ts`, `server/.dependency-cruiser.cjs` — boot reaper, module overrides, layer rules.
- `client/src/vendor/ui/{nav.ts,kit/Modal.tsx,charts/LineChart.tsx}`, `client/src/components/diff-viewer/*`, `client/src/app/agents/_components/**`, `client/src/app/repos/[repoId]/pulls/[number]/_components/{FindingCard,FindingsPanel,DiffTab}/**`.
- `specs/2026-12-07-pr-brief/{plan,plan-review}.md` — form and earlier mistakes: duplicated key names, uncounted model calls, timers advanced too early, missing copy test, provider text in errors.
- `server/insights.md` — "`agents.version` does not identify what the agent sends to the model", "`sliceDiff` matches the path as a substring", "`StructuredResult.attempts` counts re-asks, not HTTP requests", "repo sync moves `head_sha` without refreshing `pr_files`", "server unit tests that call `buildApp` write to the dev database", "a zod response schema drops unknown fields and 500s on a type mismatch", "`import type` cycles still fail `pnpm arch:check`", "with a manual timer, wait for the request itself before advancing the deadline", "a new LLM step in the review run makes integration suites use the developer's real keys".
- `client/insights.md` — "`src/test/render.tsx` lists message namespaces explicitly", "`Module not found: Can't resolve './contracts/findings.js'` in Next dev", "`architecture.test.ts` also checks test files", "no `@testing-library/user-event`", "`mockApi` routes match the URL path only", "`Modal` listens for keys on `document`", "mixing `border` shorthand with `borderColor`", "failed runs report 0/0 tokens, not null".
- `e2e/insights.md`, root `insights.md` — flow docs in two files, uppercase text, paid intent on PR #482, an isolated stack for browser checks, agent-guard word scan for `db:seed`.

### Constraints
- Shorthand for `verify`: **UT** `<files>` = `cd server && DATABASE_URL=postgres://devdigest:devdigest@127.0.0.1:1/devdigest pnpm exec vitest run <files> --reporter=dot`; **IT** `<file>` = the same for one `*.it.test.ts` (Docker); **CT** `<files>` = `cd client && pnpm exec vitest run <files> --reporter=dot`. Test names start with the criterion id.
- Rings: `domain/` imports only own domain and `kernel/` (no zod, shared contracts, `node:*`, reviewer-core); `application/` uses named ports; parser, SDKs, reviewer-core, hashing and Drizzle live in `infrastructure/`; `http/` holds routes and DTO mapping — onion-architecture.
- Other modules are reached only through facades wired in `composition.ts`. Exception with a reason: the run snapshot is one read model over `agents`, `agent_skills`, `skills`, `eval_cases`, because three facade calls cannot share one transaction (AC-26).
- Every query is scoped by workspace; ports take `workspaceId` first; every route has `params` and `response` schemas listing every field — server/CLAUDE.md.
- Client zones: `app → components → lib → vendor`; shared UI of two or more routes in `src/components/<kebab>/`; `@devdigest/shared` by `import type` only; text in `messages/en/*.json`; colours from CSS variables — frontend-architecture, client/CLAUDE.md.
- No provider text, diff, prompt, PR or finding text in an error message, `details` or a log.
- Tests never use a real key: unit tests build the provider with a fake key and a recording `fetch`; integration suites pass `MockSecretsProvider(FAKE_KEYS)`, `MockGitHubClient`, throwing `overrides.llm` doubles and `overrides.evals.fetch`, and assert that every recorded `authorization` / `x-api-key` header holds the fake key.
- The implementer does not commit, migrate or seed the development database, or touch applied migrations.

### Affected modules and contracts
**Contract** `contracts/agent-evals.ts` (new, byte-identical in `server/src/vendor/shared` and `client/src/vendor/shared`, exported by both `index.ts`). Names start with `AgentEval`, so none collides with the old `Eval*` shapes.
- `AgentEvalExpectation { file, start_line: int|null, end_line: int|null, severity: string|null, category: string|null, title: string|null }`.
- `AgentEvalCase { id, agent_id, name, kind, state, note, pr: { number: int|null, title, author: string|null, body: string|null }, diff, expectations[], provenance: {finding_id, repo, pr_number, head_sha, decision, diff_source}|null, content_hash, created_at, updated_at }`.
- `AgentEvalCaseRow` = the case without `diff`, `pr.body`, plus `latest: { run_id, status, error_reason, passed, expected, got, edited_since, started_at }|null`; `AgentEvalCaseList { cases[], confirmed, passing }`.
- `AgentEvalCasePreview { finding_id, agent: {id,name}, name, kind, state, expectation, pr, diff, diff_source, warnings: ('stored_patches'|'head_changed')[] }`; `AgentEvalCaseFromFinding { name, expectations[] }`; `AgentEvalCaseUpdate { name?, note?, expectations? }`; `AgentEvalPrCases { cases: {finding_id, case_id, agent_id}[] }`.
- `AgentEvalMetrics { recall, precision, grounding: number|null, tp, must_find_total, fp, kept, dropped, duplicates, unlabelled, passed, scored, errors, total }`.
- `AgentEvalRunSummary { id, agent_id, agent_name, agent_deleted, agent_version, fingerprint, scope, status, fail_reason, provider, model, strategy, dataset_version, case_count, metrics, done, tokens_in, tokens_out, cost_usd, cost_complete, duration_ms, started_at, finished_at }`.
- `AgentEvalRunList { runs: AgentEvalRunSummary[] (newest 50), usable: AgentEvalRunSummary[] (newest 30 usable), newer_full: {id,status}|null }`: tiles use `usable[0]` and `usable[1]`, the trend uses all.
- `AgentEvalRunDetail = summary + { snapshot: {system_prompt, skills: {id,name,version,order,text}[]}|null, cases: AgentEvalCaseResult[] }`; `AgentEvalCaseResult { case_id, name, kind, position, content_hash, pr|null, diff|null, expectations[] with outcome 'matched'|'missed'|'clean'|'violated'|null, status, error_reason, passed, expected, got, kept: {finding…, label, expectation_index}[], dropped: {finding…, reason}[], duration_ms, tokens_in, tokens_out, cost_usd }`.
- `AgentEvalComparison { old, new: AgentEvalRunSummary, shared_cases, shared: {recall, precision, grounding, passed, cost_usd: {old, new, delta|null, reason|null}}, warnings: ('dataset_differs'|'old_has_errors'|'new_has_errors'|'no_shared_cases')[], same_configuration, config: {provider, model, strategy: {old,new,changed}, skills: {id,name,change}[]}, prompt_diff: {kind:'same'|'added'|'removed', text}[] }`.
- `AgentEvalDashboard { agents: {id, name, provider, model, latest: AgentEvalRunSummary|null, newer_full}[], runs: AgentEvalRunSummary[] (newest 50) }`.
- `AgentEvalRunStart { case_id?: uuid }`, `AgentEvalRunStarted { run_id }`.
- P3 groups add their own shapes to the same file (both copies), so a deferred group leaves nothing behind.

**Tables** (`server/src/db/schema/eval.ts`; `conformance_checks` and `composed_reviews` stay as they are)
- `eval_cases`: `workspace_id` FK cascade; `agent_id` FK → `agents` **cascade** (AC-22); name, kind, state, note, `pr_number`, `pr_title`, `pr_author`, `pr_body`, `diff`, `expectations` jsonb, `content_hash`, `source_finding_id` uuid **without FK**, `provenance` jsonb, timestamps; unique index `eval_cases_source_finding_uq (source_finding_id)` (nulls distinct); index `(agent_id, created_at)`.
- `eval_runs`: `workspace_id` FK cascade; `agent_id` uuid **without FK** (runs outlive the agent, and the id is needed for history); agent name and version, scope, status, `fail_reason`, provider, model, strategy, `system_prompt`, `skills` jsonb, `fingerprint`, `dataset_version`, counters and nullable metrics, tokens, `cost_usd`, `cost_complete`, `duration_ms`, `started_at`, `finished_at`; **partial unique index `eval_runs_agent_running_uq (agent_id) WHERE status = 'running'`**; indexes `(workspace_id, started_at desc)`, `(agent_id, started_at desc)`.
- `eval_run_results`: `run_id` FK cascade; `case_id` uuid **without FK**; position, snapshot columns of the case (name, kind, hash, PR meta, diff, expectations), status, `error_reason`, passed, expected, got, kept and dropped jsonb, counters, duration, tokens, `cost_usd`; unique `(run_id, case_id)`; index `(case_id)`.

**Other**: `kernel/errors.ts` and `http/error-status.ts` (11 codes); reviews facade `decidedFinding`, `diffForPull`, `promptFormat`; `ModuleOverrides.evals { fetch?, timer?, clock?, logger? }`; `AppModules.evals.recoverInterruptedRuns()`.

**Ports** in `server/src/modules/evals/application/ports.ts`, by the step that defines them
- step 7: `DiffInspector`, `Hasher`; step 9: `FindingSource`, `ReviewDiffSource`, `AgentReader`, `EvalCaseRepository`
- step 10: `Timer`, `ModelKeys`, `ModelUsage`; step 11: `PromptFormat`, `CaseReviewEngine`
- step 12: `RunSnapshotReader`, `EvalRunRepository` with `create` and `findRunning`, `RunLauncher`
- step 13: `saveResult`, `finish` and `closeInterrupted` added to `EvalRunRepository`; step 16: `EvalReadModel`

### Steps
#### Session A1 — scoring, contract, tables, case rules
1. Pure scoring. `constants.ts`: the limits table of the spec. `types.ts`: `Expectation`, `KeptFinding`, `DroppedFinding`, `CaseAnswer`, labels, outcomes. `overlap.ts`: `normalizePath`, `normalizeRange`, `overlaps`. `matching.ts`: maximum bipartite matching (augmenting paths; expectations in stored order, findings in answer order). `scoring.ts`: `scoreCase(kind, expectations, answer)` → outcomes, labels, matched, violated, duplicate, unlabelled, kept and dropped counts, passed. Write the tests first.
   covers: AC-35, AC-36, AC-37, AC-38, AC-39, AC-40, AC-41
   files: server/src/modules/evals/domain/{constants.ts,types.ts,overlap.ts,matching.ts,scoring.ts} (new, domain), server/test/evals-scoring.test.ts (new)
   skills: onion-architecture, typescript-expert
   insights: none
   verify: UT test/evals-scoring.test.ts → cases: AC-35 scoring is synchronous and takes only data; AC-36 boundary line matches, next line and other file do not; AC-37 a set where greedy loses a pair, one finding over two expectations, same labels on repeated calls; AC-38 one finding on two expectations = 2, two on one = 1; AC-39 `./src/a.ts`, `src\a.ts`, reversed range, whole file, `a/x.ts` ≠ `x.ts`; AC-40 pass with an unlabelled, a duplicate and a dropped finding; AC-41 labels
   depends on: none

2. Run aggregation. `metrics.ts`: `aggregate(results)` → counters, recall, precision, grounding, passed, scored, errors, tokens, `costUsd` (sum of known), `costComplete` (no null among the cases; all null → `costUsd: null`). `run-status.ts`: `finalStatus(results)`, `nullMetrics`, fail reasons `no_case_scored`, `interrupted`, `store_failed`, `internal`, `isUsable(run)`.
   covers: AC-41, AC-42, AC-43, AC-44, AC-48, AC-49, NFR-05
   files: server/src/modules/evals/domain/{metrics.ts,run-status.ts} (new, domain), server/test/evals-scoring.test.ts (existing after 1)
   skills: onion-architecture
   insights: client/insights.md — "failed runs report 0/0 tokens, not null"
   verify: UT test/evals-scoring.test.ts → AC-42 the worked example of the spec gives 1/2, 1/3, 4/5, passed 0, scored 2 of 3, 1 invalid citation; AC-41 metrics equal with and without unlabelled and duplicate findings; AC-43 no findings and no `must_find` case → null; AC-44 counts; AC-48 none, some, all in error; AC-49 failed → null metrics; NFR-05 all known, part unknown, all unknown, a real zero
   depends on: 1

3. Contract in both copies, with the barrel export and the types above. String limits: name 1–200, note 4 000, file 1 024; 1–10 expectations. Line values stay loose (`int`, nullable), because the domain must name the bad expectation. Server test: byte comparison, export from both barrels, no name equal to an old `Eval*` name, parse of a full sample of each response shape. Client test: the same byte comparison, so the client CI lane sees a one-sided change.
   covers: AC-28, AC-76
   files: server/src/vendor/shared/contracts/agent-evals.ts, client/src/vendor/shared/contracts/agent-evals.ts (new), server/src/vendor/shared/index.ts, client/src/vendor/shared/index.ts (existing), server/test/shared-evals-copies.test.ts (new), client/src/lib/agent-evals-contract.test.ts (new)
   skills: zod
   insights: client/insights.md — "`architecture.test.ts` also checks test files" (read the files with `readFileSync`)
   verify: UT test/shared-evals-copies.test.ts; CT src/lib/agent-evals-contract.test.ts src/lib/shared-imports.test.ts → pass; `diff server/src/vendor/shared/contracts/agent-evals.ts client/src/vendor/shared/contracts/agent-evals.ts` → empty; `cd reviewer-core && npm run typecheck` → 0 errors
   depends on: none

4. Error codes: 409 `eval_finding_not_decided`, `eval_finding_agent_missing`, `eval_diff_unavailable`, `eval_finding_not_in_diff`, `eval_case_exists`, `eval_no_confirmed_cases`, `eval_case_not_confirmed`, `eval_run_in_progress`, `eval_run_not_comparable`; 422 `eval_diff_too_large`, `eval_too_many_cases`. `domain/errors.ts` has one constructor per code with fixed text and `details` (`case_id`, `run_id`, `limit`), plus `providerKeyMissing(provider)` → `ConfigError` with `details.provider`.
   covers: AC-08, AC-09, AC-10, AC-12, AC-31, AC-32, AC-33, AC-51, AC-63
   files: server/src/kernel/errors.ts, server/src/http/error-status.ts (existing), server/src/modules/evals/domain/errors.ts (new, domain), server/test/evals-errors.test.ts (new)
   skills: onion-architecture
   insights: server/insights.md — "an invalid `:id` answers 422 `validation_error`, not 400"
   verify: UT test/evals-errors.test.ts → status and details of every code; `cd server && pnpm typecheck` → 0 errors
   depends on: none

5. Tables and migrations, generated by the implementer in **two passes**, because one pass makes drizzle-kit stop at an interactive "created or renamed" question. Pass 1: remove `evalCases` and `evalRuns` from `schema/eval.ts` and from the import and the `schema` object of `schema.ts`; run `cd server && pnpm exec drizzle-kit generate --name drop_eval_placeholders` → `0016_*.sql`. Pass 2: add the three tables above and register them; run `pnpm exec drizzle-kit generate --name eval_pipeline` → `0017_*.sql`. If a question still appears, stop it and report; never answer it and never edit a snapshot or the journal by hand.
   Check the SQL by reading it: 0016 holds only `DROP TABLE "eval_cases"` / `"eval_runs"` (with `CASCADE`, optionally a `DISABLE ROW LEVEL SECURITY` line); 0017 holds only `CREATE TABLE`, FKs to `workspaces`, `agents` and `eval_runs`, and the indexes, with the `WHERE` of the partial index; files 0000–0015 are unchanged (`git status --short server/src/db/migrations`). Old rows are dropped on purpose: no code ever wrote them and they cannot be converted (no file and lines, no agent snapshot). Drizzle applies pending migrations in one transaction, so a database never stays between the two.
   The integration test copies the migrations with a journal cut at `idx < 16` (pattern of `skills-name-migration.it.test.ts`), fills a workspace, agent, PR, review, finding **and one old case with one old run**, then migrates.
   covers: AC-12, AC-21, AC-22, AC-31, AC-78
   files: server/src/db/schema/eval.ts, server/src/db/schema.ts (existing), server/src/db/migrations/0016_*.sql, 0017_*.sql, meta/* (generated), server/test/evals-migration.it.test.ts (new)
   skills: postgresql-table-design, drizzle-orm-patterns
   insights: server/insights.md — "`db:generate` does not clean data before a new unique index" (new tables are empty, so no dedupe)
   verify: IT test/evals-migration.it.test.ts → AC-78 three tables exist, old columns gone, row counts and contents of the non-eval tables equal, also with rows in the old tables; AC-31 a second `running` row of one agent violates `eval_runs_agent_running_uq`, a second finished one does not; AC-12 a second case of one finding violates `eval_cases_source_finding_uq`, two manual cases do not; AC-22 deleting the agent removes cases and keeps runs; `cd server && pnpm exec drizzle-kit generate` → "No schema changes"
   depends on: none

6. Case rules. `case.ts`: `EvalCase`, `kindOf(decision)`, `initialState(kind)`. `expectations.ts`: `validateExpectations(expectations, files)` with `files: { path, lines: ReadonlySet<number> }[]` → throws `ValidationError` with `details { expectation: index, reason }` for an unknown file, one null line, line < 1, start > end, no hunk line, duplicate after normalisation. Test a range by scanning the hunk line set, never from start to end: the end is user input. `proposal.ts`: name, expectation and the AC-91 whole-file rule with `FULL_FILE_KINDS`. `versions.ts`: canonical texts for the content hash (kind, frozen input, normalised and sorted expectations), the dataset version (sorted `id:hash` lines) and the fingerprint (provider, model, system prompt, strategy, ordered rendered skill texts), each with an injected `sha256`; short form = first 8 hex characters.
   covers: AC-04, AC-05, AC-10, AC-19, AC-23, AC-29, AC-91
   files: server/src/modules/evals/domain/{case.ts,expectations.ts,proposal.ts,versions.ts} (new, domain), server/test/evals-case-rules.test.ts (new)
   skills: onion-architecture, typescript-expert
   insights: server/insights.md — "`agents.version` does not identify what the agent sends to the model"
   verify: UT test/evals-case-rules.test.ts → AC-19 one example of each rule with its index, whole file accepted, end line 2 000 000 000 checked at once; AC-23 content change changes the version; rename, note, descriptive field, draft and order do not; returning to the old content returns the old version; AC-29 another skill body, order or name changes the fingerprint, an agent rename does not; AC-91 proposal per kind, and `FULL_FILE_KINDS` agrees with `groundFindings` for every `FindingKind`
   depends on: 1, 4

7. Diff inspector: port `DiffInspector { sectionFor(raw, path): string | null; files(raw): { path, lines: Set<number> }[] }` and its implementation. Split `raw` at lines that start with `diff --git`; the path of a section is its first `+++` line before the first `@@`, read like `parseUnifiedDiff` does; compare with `===`; drop one trailing newline. `files` uses `parseUnifiedDiff` and the hunk lines of the grounding gate. Never use `sliceDiff`: it matches substrings and falls back to the whole diff.
   covers: AC-07, AC-08, AC-19
   files: server/src/modules/evals/application/ports.ts (new, application), server/src/modules/evals/infrastructure/{parsed-diff.inspector.ts,sha256.hasher.ts} (new, infrastructure), server/test/evals-diff-inspector.test.ts (new)
   skills: onion-architecture
   insights: server/insights.md — "`sliceDiff` matches the path as a substring"
   verify: UT test/evals-diff-inspector.test.ts → AC-07 a diff with `a.ts`, `a.tsx`, `src/a.ts` returns only the asked one, in any order; AC-08 unknown path, binary file and rename without hunks → null; the parsed lines of a frozen section equal those of the same file in the whole diff
   depends on: 6

#### Session A2 — cases, model transport, runs, `verify:l06`
8. Reviews facade additions, read only, in rings of the reviews module. `decidedFinding(workspaceId, findingId)` → finding (file, lines, severity, category, title, kind, accepted, dismissed), `agentId`, PR (id, number, title, author, body, head SHA, last reviewed SHA) and repository full name, or null outside the workspace. `diffForPull(workspaceId, prId)` → `{ diff, source: 'clone' | 'stored_patches' } | null`: add `loadDiffWithSource` to `diff-loader.ts` and let `loadDiff` delegate to it, so reviews and evals cannot drift. `promptFormat { taskLine, formatSkillBlock }`: the existing functions; loosen the parameter of `taskLine` to `Pick<PullRow, 'number' | 'title' | 'author'>`.
   covers: AC-07, AC-30, AC-90
   files: server/src/modules/reviews/index.ts, diff-loader.ts, helpers.ts (existing), server/src/modules/reviews/application/finding-for-eval.ts (new, application), server/src/modules/reviews/infrastructure/drizzle-decided-finding.reader.ts (new, infrastructure), server/test/reviews-diff-source.test.ts (new)
   skills: onion-architecture, drizzle-orm-patterns
   insights: server/insights.md — "`import type` cycles still fail `pnpm arch:check`", "a review without an agent disappears from \"per agent\" aggregates"
   verify: UT test/reviews-diff-source.test.ts test/reviews-helpers.test.ts → AC-07 clone diff with files → `clone`; throwing or empty clone diff → `stored_patches`; `loadDiff` result unchanged
   depends on: none

9. Case use cases over ports (`FindingSource`, `ReviewDiffSource`, `AgentReader`, `EvalCaseRepository`, `DiffInspector`, `Hasher`, `Clock`): `PreviewCaseFromFinding`, `CreateCaseFromFinding`, `ListPrCases`, `GetCase`, `UpdateCase`, `ConfirmCase`, `DeleteCase`. Preview and create share `prepareFromFinding`, in this order: finding in the workspace (404), decided, agent exists, diff and exact section, size, finding lines against hunks with the AC-91 exception. Create derives kind, state, diff and provenance again from the database and takes only the name and expectations from the client. The original finding is checked by AC-10, the sent expectations by AC-19. A case that already exists, or a unique violation from the repository, → `eval_case_exists` with the id.
   covers: AC-03, AC-04, AC-05, AC-06, AC-07, AC-08, AC-09, AC-10, AC-12, AC-13, AC-17, AC-18, AC-19, AC-20, AC-90, AC-91, NFR-01
   files: server/src/modules/evals/application/{ports.ts (existing after 7),prepare-from-finding.ts,case-from-finding.ts,manage-cases.ts} (new, application), server/test/helpers/evals-fakes.ts (new), server/test/evals-cases.test.ts (new)
   skills: onion-architecture
   insights: server/insights.md — "repo sync moves `head_sha` without refreshing `pr_files`"
   verify: UT test/evals-cases.test.ts → AC-04, AC-05 kind and state; AC-07 `a.ts` beside `a.tsx`, source for both paths; AC-08, AC-09 limit and limit + 1; AC-10 moved hunk; AC-18 stored values, kind and state kept, content hash updated; AC-20; AC-90 both conditions; AC-91 `secret_leak` outside hunks; decision changed between preview and save → kind at save; not decided and missing agent → their codes; NFR-01 no engine or model port exists in these use cases
   depends on: 4, 6, 7, 8

10. Bounded model provider `SdkEvalProvider implements LLMProvider` (only `completeStructured` works) and `EvalModelKeys.ensureConfigured`. One instance per case, with the run's key, the case `AbortSignal`, `Timer`, `fetch`, `estimateCost`. Per model answer: a fresh SDK client with `maxRetries: 0`, an SDK timeout above 180 s and a counting `fetch`; at most 5 requests; the first ask and up to 2 re-asks with `parsed.repromptMessage`, exactly as the review adapters build messages (OpenAI and OpenRouter `response_format` strict, Anthropic one forced tool). Transport retry on no response, 408, 409, 429 and 5xx within the same 5, with backoff through `Timer`; any other HTTP error, a broken body or an answer without choices → `provider_error`. Check `signal.aborted` before every request. Before the first request estimate `characters / 4` over all messages; above 60 000 → `input_too_large`, no request. Send `max_tokens` 16 000 (`max_completion_tokens` when `isReasoningModel`), 4 096 for Anthropic.
   Request bodies, the same as the review adapters send. OpenAI: `model`, `messages`, `response_format`, `temperature: 0` (omitted for reasoning models), output limit. OpenRouter: `model`, `messages`, `temperature: 0`, `response_format`, `usage: { include: true }` (without it there is no real cost), `session_id`, `max_tokens`. Anthropic: `model`, `system`, `messages`, `max_tokens`, `temperature: 0`, `tools`, `tool_choice`. No `reasoning` and no `require_parameters`. Only the output limit and the session id may differ, plus one deliberate difference: an Anthropic re-ask answers the previous `tool_use` with a user message holding a `tool_result` (`tool_use_id`, `is_error: true`, the reprompt text). The review adapter sends plain text there, which the Anthropic API rejects after a `tool_use`.
   A public ledger keeps tokens, known cost and `unknownCost`, also when the call throws: usage-carrying answers add cost (`usage.cost`, else the estimate); an HTTP error status adds nothing; a request without a readable answer makes the cost unknown; no usage at all after a request → null.
   Reuse `PROVIDER_KEY_NAMES`, `isReasoningModel`, `toJsonSchema`, `parseWithRepair`. `SetTimeoutTimer` and the counting transport are small copies of the brief's private classes: importing another module's internals is forbidden (see Recommendations).
   covers: AC-46, AC-51, NFR-01, NFR-02, NFR-03, NFR-05
   files: server/src/modules/evals/infrastructure/{sdk-eval.provider.ts,counting-transport.ts,eval-model-keys.ts,set-timeout.timer.ts} (new, infrastructure), server/src/modules/evals/application/ports.ts (existing), server/test/helpers/evals-transport.ts (new; wire answers of the three providers, gate, abort-aware never, stalled body; the Anthropic double answers 400 when a `tool_use` is not followed by its `tool_result`), server/test/evals-model-transport.test.ts (new)
   skills: onion-architecture, typescript-expert
   insights: server/insights.md — "`StructuredResult.attempts` counts re-asks, not HTTP requests", "the openai SDK `timeout` stops counting once response headers arrive", "with a manual timer, wait for the request itself before advancing the deadline"
   verify: UT test/evals-model-transport.test.ts → for openai, anthropic and openrouter: NFR-01 valid 1, always invalid 3, always failing at most 5, invalid then 500s at most 5 in total; NFR-02 240 000 characters pass and 240 001 give 0 requests, output limit in the body; NFR-03 abort seen by `fetch`, no request after it, also during backoff and during a stalled body; NFR-05 reported, estimated, unknown after an abort; three invalid answers keep the summed cost on the failed case; 500 then success → known; dropped connection then success → unknown; an answer without `usage` → unknown; AC-46 re-asks keep working on Anthropic. Request equality per provider, also for an OpenAI reasoning model: give the same `StructuredRequest` to the review adapter (`OpenAIProvider`, `AnthropicProvider`, `OpenRouterProvider`; replace the `fetch` field of its private SDK `client`, which the SDKs read per request) and to the eval provider, and compare the recorded first bodies after removing the output limit and session id; AC-51 missing key → `config_error` naming the provider, 0 requests; every request carries the fake key and no error message holds provider text
   depends on: 4, 7

11. Engine adapter `ReviewerCoreCaseEngine implements CaseReviewEngine`: `review(config, case, sessionId, signal)` → `{ ok: true, kept, dropped, usage } | { ok: false, reason, usage }`, never throws. It parses the frozen diff, calls `reviewPullRequest` with system prompt, model, strategy, skill texts, `task` from `promptFormat.taskLine`, `prDescription`, a session id `eval:<run>:<case>`, `checkCancelled` bound to the signal, and nothing else. `kept` comes from `outcome.review.findings`, `dropped` from `outcome.dropped` with the grounding reason. One 180 s deadline covers the case: race against `timer.after`, abort, return `timeout`, ignore a late answer. A case without PR number or author uses number 0, author `unknown`.
   covers: AC-30, AC-44, AC-46, AC-47, NFR-02, NFR-03, NFR-06
   files: server/src/modules/evals/infrastructure/reviewer-core-case.engine.ts (new, infrastructure), server/src/modules/evals/application/ports.ts (existing), server/test/evals-engine.test.ts (new)
   skills: onion-architecture
   insights: reviewer-core/insights.md — "the verdict survives grounding unchanged" (do not read it)
   verify: UT test/evals-engine.test.ts → AC-30 for one fixture the recorded messages equal those of a direct `reviewPullRequest` call with the same inputs, and contain none of `## Stated intent`, `## Project context`, `## Repo skeleton`, `## Callers of changed symbols`; AC-47 empty findings → ok; AC-44 a finding outside the hunk arrives in `dropped` with its reason; AC-46 one case per reason; NFR-03 timeout at 180 s, late answer ignored; NFR-06 a diff and body with `</untrusted>` stay inside the delimiters
   depends on: 8, 10

12. Start, snapshot and checks. `StartEvalRun`, in the order of AC-92: agent and named case from `RunSnapshotReader.read(workspaceId, agentId, caseId?)` (404), draft or no confirmed case or more than 50, key (`ModelKeys`), then `EvalRunRepository.create(run, pending results)`; a violation of the partial index → `eval_run_in_progress` with the id of the running run (read it again; if it ended meanwhile, try the insert once more). The snapshot with versions, rendered skills, all cases and expectations is stored in that one insert, before the first call. Then hand the stored snapshot to the `RunLauncher` port without awaiting it and return the id. Until step 13 the launcher is a fake in the tests.
   covers: AC-24, AC-25, AC-26, AC-29, AC-31, AC-32, AC-33, AC-34, AC-51, AC-92
   files: server/src/modules/evals/application/start-eval-run.ts (new, application), server/src/modules/evals/application/ports.ts (existing), server/test/evals-run-snapshot.test.ts (new), server/test/helpers/evals-fakes.ts (existing after 9)
   skills: onion-architecture, typescript-expert
   insights: server/insights.md — "`agents.version` does not identify what the agent sends to the model"
   verify: UT test/evals-run-snapshot.test.ts → AC-26 every snapshot field stored when the launcher is called; AC-24 the id returns while the launcher is held; AC-25, AC-29, AC-34; AC-31 the code carries the running id, and the second insert is tried once when that run just ended; AC-32; AC-33 50 and 51; AC-51 no run stored; AC-92 requests with two failures at once; a refused start never launches
   depends on: 2, 9, 11

13. Runner, failures, recovery and `verify:l06`. `EvalRunner.execute(snapshot)` behind `RunLauncher`: 3 workers over the in-memory snapshot, `scoreCase`, `saveResult`; after a store failure or an unexpected error take no further case, abort the cases in flight, finish as `failed` (`store_failed` or `internal`) and set unfinished cases to `error` / `internal`; otherwise final status and metrics. `RecoverInterruptedRuns`: `running` → `failed` / `interrupted`, unfinished results → `error` / `interrupted`, finished results kept, one log line per run.
   A run closed by somebody else must stop. Every `buildApp` runs the recovery, so a second server, or a test run against the same database, can close a live run. `saveResult` and `finish` therefore return `'applied' | 'run_closed'` and change nothing unless the parent run is still `running`. On `run_closed` the runner aborts the cases in flight, starts no further one, writes nothing more and logs no line, because the recovery already wrote the line of that run. Otherwise exactly one `logger` line comes from `finally`, with the NFR-08 fields, also when a store throws.
   `verify:l06` in `server/package.json`, exact text: `"verify:l06": "vitest run test/evals-scoring.test.ts test/evals-run-snapshot.test.ts test/evals-run-failures.test.ts test/evals-model-transport.test.ts test/shared-evals-copies.test.ts test/evals-verify-l06.test.ts"`. The guard test reads the script from `package.json` and checks that every named file exists. For each file without `.it.test.` in its name, except the guard itself, it collects **import specifiers** (static, `import type`, dynamic), follows relative ones through `test/helpers/`, and refuses `helpers/pg`, `src/app`, `src/composition` and `src/db`. It matches specifiers, not file text, since a text search would hit the guard's own list.
   covers: AC-26, AC-27, AC-30, AC-35, AC-46, AC-47, AC-48, AC-49, AC-50, AC-52, AC-75, AC-77, NFR-01, NFR-03, NFR-05, NFR-08
   files: server/src/modules/evals/application/{eval-runner.ts,recover-interrupted-runs.ts} (new, application), server/src/modules/evals/application/ports.ts (existing), server/test/evals-run-failures.test.ts (new), server/test/evals-run-snapshot.test.ts, server/test/helpers/evals-fakes.ts (existing), server/package.json (existing), server/test/evals-verify-l06.test.ts (new)
   skills: onion-architecture, typescript-expert
   insights: server/insights.md — "cancelling a running review does not stop it", "`server/package.json` skip-worktree is a per-developer convention" (check `git ls-files -v server/package.json` shows `H`, else the commit misses the script; report it), "server unit tests that call `buildApp` write to the dev database"
   verify: UT test/evals-run-snapshot.test.ts test/evals-run-failures.test.ts test/evals-verify-l06.test.ts → AC-26 snapshot complete at the first provider call; AC-27 edit and delete case, agent and skill during a held run; AC-35 the provider double gets only case requests; AC-46 one failing of three, metrics equal those of the two others; AC-47; AC-48; AC-49; AC-50 recovery during a held run of at least 4 cases: close the run, then release **one** request with a valid answer → its result is not stored, the other two requests are aborted, the fourth case is never sent, status stays `interrupted`, one log line in total (the runner learns of the closure only from `run_closed` when a case ends, so requests in flight may run until then or 180 s; add no polling); AC-52 a store that throws once: no later case, `failed`, also when the final write throws; NFR-03 seven cases, never more than 3 open; NFR-08 one line, sentinels of diff, prompt, PR and finding text absent; AC-77 the guard refuses an inline sample with a forbidden import and one that reaches it through a helper, and accepts a sample that only names `buildApp` in a string. Then `cd server && env -u OPENAI_API_KEY -u ANTHROPIC_API_KEY -u OPENROUTER_API_KEY DOCKER_HOST=tcp://127.0.0.1:1 DATABASE_URL=postgres://devdigest:devdigest@127.0.0.1:1/devdigest pnpm verify:l06` → exit 0
   depends on: 3, 10, 12

#### Session B — persistence, reads, HTTP
14. Drizzle adapters: `DrizzleEvalCaseRepository`, `DrizzleEvalRunRepository` (create run and results in one transaction; `saveResult`, `finish` and `closeInterrupted` each in one transaction that first locks the run row with `SELECT … FOR UPDATE` and checks `status = 'running'`, so a result can never land in a closed run), `DrizzleRunSnapshotReader` (in this query order: agent, linked and enabled skills, then the confirmed cases or the named one, in **one `repeatable read`, read-only transaction**; same joins and order as `DrizzleAgentSkillsReader`; rendering through the injected `formatSkillBlock`), mappers with parsed jsonb, `EvalStoreError` without parameters or message text. Check the unique constraint name on the raw error before wrapping it.
   covers: AC-12, AC-14, AC-21, AC-22, AC-26, AC-28, AC-31, AC-50, NFR-08
   files: server/src/modules/evals/infrastructure/{drizzle-eval-case.repository.ts,drizzle-eval-run.repository.ts,drizzle-run-snapshot.reader.ts,eval.mapper.ts,eval-store.error.ts,unique-violation.ts} (new, infrastructure), server/test/evals-store.it.test.ts (new)
   skills: onion-architecture, drizzle-orm-patterns
   insights: server/insights.md — "the intent evidence reader can mix two PR refreshes", "test a lock race deterministically by queueing both requests behind the lock"
   verify: IT test/evals-store.it.test.ts → AC-26 rendered skills and order equal `agents.facade.promptSkillsFor` + `formatSkillBlock`, disabled and unlinked skills absent; consistent read: a test transaction holds `LOCK TABLE eval_cases IN ACCESS EXCLUSIVE MODE`, the reader starts, reads agent and skills and waits (poll `pg_locks` for one ungranted `relation` lock on `eval_cases`), the test transaction changes a skill body and a case and commits, the reader returns the old skill **and** the old case; AC-31 and AC-12 the domain error comes from the constraint; AC-28 stored fields; AC-50 closing keeps scored results, and a later `saveResult` and `finish` return `run_closed` and change no row; NFR-08 a failed write's error holds no diff text
   depends on: 5, 13

15. Comparison domain. `comparison.ts`: shared cases (same id and hash, scored in both), both blocks through `aggregate`, deltas with a reason when null or cost is unknown, warnings, order by start time. `config-diff.ts`: provider, model, strategy, skills added, removed, reordered, text changed. `line-diff.ts`: LCS by line after cutting the common head and tail; above 4 000 000 cells return all old lines removed and all new lines added, so two huge prompts cannot block the event loop.
   covers: AC-56, AC-57, AC-58, AC-59, AC-60, AC-61, AC-62
   files: server/src/modules/evals/domain/{comparison.ts,config-diff.ts,line-diff.ts} (new, domain), server/test/evals-comparison.test.ts (new)
   skills: onion-architecture, typescript-expert
   insights: server/insights.md — "a pattern that looks linear stalls the event loop on 64 KB of author text"
   verify: UT test/evals-comparison.test.ts → AC-56 order by start; AC-57 partly different cases, an edited case is not shared; AC-58 each warning; AC-59 none shared, configuration still there; AC-60 null precision on one side, one unknown cost; AC-61 every kind of change, prompt diff, 20 000 changed lines in under 1 s; AC-62
   depends on: 2, 6

16. Read use cases and the read model: `ListAgentCases` (latest result from any run not `running`, by run start; passing = confirmed, passed, same hash), `ListAgentRuns`, `GetRun` (with `view: 'progress' | 'full'`), `CompareRuns` (404 first, then `eval_run_not_comparable` for different agents, not usable, or the same run twice), `GetDashboard`. Lists never select `diff`, `system_prompt` or skill texts.
   covers: AC-54, AC-55, AC-57, AC-63, AC-65, AC-66, AC-67, AC-68, AC-71, AC-72, AC-73
   files: server/src/modules/evals/application/{ports.ts (existing),read-cases.ts,read-runs.ts,compare-runs.ts,get-dashboard.ts} (new, application), server/src/modules/evals/domain/case-status.ts (new, domain), server/src/modules/evals/infrastructure/drizzle-eval.read-model.ts (new, infrastructure), server/test/evals-reads.test.ts (new)
   skills: onion-architecture, drizzle-orm-patterns
   insights: none
   verify: UT test/evals-reads.test.ts → AC-63 different agents, running, failed, single, same run; AC-66 draft, edited, failed and passed cases; AC-67 expected and got for both kinds, error, never run; AC-68 an edited case is stale, a renamed one is not; AC-65 a newer failed and a newer single run leave `usable[0]` alone and set `newer_full` only for the full one
   depends on: 14, 15

17. HTTP and wiring: all routes of the spec's table, DTO mappers, one use case per handler. `POST /agents/:id/eval-runs` answers 202; its body is optional. `GET /eval-runs/:id` takes the optional query `view=progress`, which returns the same shape with `snapshot`, `diff` and `pr` null: a full run of 50 cases can hold 5 MB of diff and is polled every 2 s. Register `/eval-runs/compare` with uuid query parameters. `createEvalsModule`, `composition.ts` (module, overrides, `AppModules.evals`), and in `app.ts` a second `try` beside the review reaper that awaits `recoverInterruptedRuns()` before the server listens.
   covers: AC-03, AC-17, AC-24, AC-25, AC-28, AC-50, AC-53, AC-54, AC-55, AC-63, AC-71, AC-72, AC-92, NFR-07
   files: server/src/modules/evals/http/{routes.ts,schemas.ts,dto.ts} (new, http), server/src/modules/evals/index.ts (new), server/src/composition.ts, server/src/app.ts (existing), server/test/evals-dto.test.ts (new)
   skills: onion-architecture, fastify-best-practices, zod
   insights: server/insights.md — "a route plugin with a second parameter is not a `FastifyPluginAsync`", "a zod response schema drops unknown fields and 500s on a type mismatch"
   verify: UT test/evals-dto.test.ts test/routes-smoke.test.ts → every DTO equals its own schema parse (no field dropped); `cd server && pnpm typecheck && pnpm arch:check`; from the root `node .claude/skills/onion-architecture/scripts/check-layers.mjs` → no new error
   depends on: 9, 13, 14, 16

18. Integration suite for cases, and the shared harness `buildEvalsApp` (fake keys, throwing `overrides.llm`, recording transport, recording logger, `waitForRun` polling `view=progress`).
   covers: AC-03, AC-12, AC-14, AC-21, AC-22, NFR-01, NFR-07
   files: server/test/helpers/evals-harness.ts, server/test/evals-routes.it.test.ts (new)
   skills: fastify-best-practices
   insights: server/insights.md — "a new LLM step in the review run makes integration suites use the developer's real keys"
   verify: IT test/evals-routes.it.test.ts → AC-03 preview leaves `eval_cases` empty; AC-12 two parallel saves → one 201, one 409 with the id; AC-14 delete the PR, read and run the case; AC-21 run detail equal before and after deleting the case; AC-22; NFR-07 a table of **every** route: malformed id 422, id of another workspace 404; NFR-01 0 requests for preview, save, reads and compare
   depends on: 17

19. Integration suite for runs.
   covers: AC-24, AC-28, AC-30, AC-31, AC-50, AC-54, AC-71, NFR-08
   files: server/test/evals-runs.it.test.ts (new)
   skills: fastify-best-practices
   insights: server/insights.md — "a run is `done` before its trace row is saved" (wait for the log line with `vi.waitFor`)
   verify: IT test/evals-runs.it.test.ts → AC-24 202 while the transport is held; AC-28 every stored field in the detail; AC-30 no new row in `reviews`, `findings`, `agent_runs`, `last_reviewed_sha` unchanged; AC-31 two parallel starts → one 202, one 409, requests of one run only; AC-50 a leftover `running` run before `buildApp` → `failed` / `interrupted`, scored result kept, new run accepted; AC-50 a second `buildApp` on the same database while a run is held → the run (at least 4 cases) is `interrupted`; then releasing **one** request stores no result, aborts the other two and sends no further case; one log line for the run; AC-54 51 runs → 50, order; AC-71 a deleted agent's run in the dashboard and readable; NFR-08
   depends on: 18

#### Sessions C1 (steps 20–22) and C2 (steps 23–26) — client P1
20. Data layer and text. `lib/hooks/evals.ts`: key factory, queries (`meta: { silent: true }`) and mutations; `useEvalRun(id)` polls `?view=progress` every 2 s while `running`, then reads the full detail once and invalidates cases, runs and dashboard of the agent. The list hooks `useAgentEvalRuns` and `useEvalDashboard` refetch every 2 s while any run they list is `running`; when the last one ends they stop and invalidate the agent's cases, its runs and the dashboard once. The start mutation invalidates the same lists, so polling begins at once. `lib/eval-format.ts`: metric (`n/a`), cost (`$x`, `≥ $x`, `n/a`), `v7 · a1b2c3d4`, `ds 3fa9c1d2 · 8 cases`, delta in points, message keys for error codes and reasons. Rewrite `messages/en/eval.json` (no code uses its placeholder keys; "Citation accuracy" becomes "Grounding pass rate"). Add `eval`, `shell` and `prReview` to the message list in `src/test/render.tsx`.
   covers: AC-43, AC-47, AC-49, AC-51, AC-53, NFR-05
   files: client/src/lib/hooks/evals.ts, client/src/lib/hooks/evals.test.tsx, client/src/lib/eval-format.ts, client/src/lib/eval-format.test.ts (new, lib), client/messages/en/eval.json, client/src/test/render.tsx (existing)
   skills: frontend-architecture, react-best-practices, react-testing-library
   insights: client/insights.md — "`src/test/render.tsx` lists message namespaces explicitly", "`mockApi` routes match the URL path only, not the query string" (assert `view` on the `fetch` URL)
   verify: CT src/lib/hooks/evals.test.tsx src/lib/eval-format.test.ts → AC-53 polling starts, stops at the end, starts again after a remount, full detail read once (fake timers); AC-53 both list hooks poll only while a listed run is running and invalidate once at its end; AC-43 null → "n/a"; NFR-05 three forms, never `$0.00` for unknown; AC-51, AC-49, AC-47 text keys
   depends on: 3

21. Shared case components. Pure helper `splitFrozenDiff(text)` in `components/eval-case/helpers.ts` → `{ path, patch }[]`: split at `diff --git` lines, path from the first `+++` line before the first `@@`, `patch` from that `@@` on. `parsePatch` expects text that starts at `@@`; with the header lines it would show `+++` and `---` as changed rows. `FrozenDiff`: the path as a heading per file, rows through `parsePatch` on `patch` only (export it by name from `diff-viewer/index.ts`), sign `+` / `−`, the text mark "expected" on expected lines, all content as plain text. `ExpectationFields`: file, start, end, "whole file", descriptive fields read-only, add and remove within 1–10, server error beside its expectation. `CasePreviewDialog` and `CaseDialog` (view and edit, Confirm for a draft, Delete after a question; `onClose` and `onDeleted` callbacks). Render both through a portal to `document.body`: an accepted or dismissed card has `opacity: 0.6` and `overflow: hidden`, which would dim and clip a nested dialog.
   covers: AC-03, AC-05, AC-06, AC-16, AC-17, AC-18, AC-19, AC-20, AC-21, AC-90, AC-93, AC-94, NFR-06
   files: client/src/components/eval-case/{FrozenDiff,ExpectationFields,CasePreviewDialog,CaseDialog}/{*.tsx,*.test.tsx,styles.ts}, helpers.ts, helpers.test.ts, index.ts (new, components), client/src/components/diff-viewer/index.ts (existing)
   skills: frontend-architecture, react-best-practices, react-testing-library
   insights: client/insights.md — "`Modal` listens for keys on `document`", "no `@testing-library/user-event` in `client/`"
   verify: CT src/components/eval-case → AC-03 no row from the file header, an expectation on line 1 marks the first new line, a removed line `-- x` (raw `--- x`) stays a removed row, two files give two headings with their own line numbers; AC-06 sent values equal the edited ones; AC-16 loading, disabled Save, error with Retry, edits kept; AC-90 both warnings; AC-05 draft text; AC-18 limits 1 and 10; AC-21 nothing sent before the question is answered; AC-19 error placed at its expectation; AC-94 signs and the "expected" text; NFR-06 `<script>` and `<img onerror>` create no element
   depends on: 20

22. Card action. `EvalCaseAction` (route-private) gets the finding, `agentExists`, `prId` and reads `usePrEvalCases(prId)` once per PR (shared query key). States: not decided → disabled with the reason as visible text; no agent (`review.agent_name` empty) → same; case exists → link "View eval case" to `/agents/<agent>?tab=evals&case=<id>`; else "Turn into eval case". `FindingCard` only gets an `evalAction` slot in its action row. Pass it from `FindingsPanel` (new prop from `ReviewRunAccordion`) and from `DiffTab` (look the review up by `review_id`). The window shortcuts `a`, `d`, `j`, `k` of `FindingsPanel` must ignore keys while a dialog is open: today they would accept or dismiss a finding behind it.
   Test harness changes, because the card now uses a query and the `eval` namespace: `FindingsPanel.test.tsx:54` has no query client and only `prReview` messages → wrap in a `QueryClientProvider`, add `eval`, stub `GET /pulls/pr1/eval-cases` (its mock of `@/lib/hooks/reviews` stays); `DiffTab.test.tsx:155` → add `eval`, and the route to `show()`; `page.test.tsx:93` and `:237` → add `eval`. No existing assertion changes.
   covers: AC-01, AC-02, AC-03, AC-13, AC-93
   files: client/src/app/repos/[repoId]/pulls/[number]/_components/EvalCaseAction/{EvalCaseAction.tsx,EvalCaseAction.test.tsx,index.ts} (new), …/_components/{FindingCard/FindingCard.tsx,FindingsPanel/FindingsPanel.tsx,FindingsPanel/FindingsPanel.test.tsx,ReviewRunAccordion/ReviewRunAccordion.tsx,DiffTab/DiffTab.tsx,DiffTab/DiffTab.test.tsx} (existing), client/src/app/repos/[repoId]/pulls/[number]/page.test.tsx (existing)
   skills: frontend-architecture, react-best-practices, react-testing-library
   insights: client/insights.md — "`FindingCard.defaultExpanded` is read only on mount"; server/insights.md — "a review without an agent disappears from \"per agent\" aggregates"
   verify: CT "src/app/repos/[repoId]/pulls/[number]" → AC-01 accepted and dismissed, in the panel and in Files changed; AC-02 both reasons; AC-13 label and target; AC-93 `a` with an open dialog sends nothing; the existing FindingCard tests pass unchanged
   depends on: 21

23. Runs and run detail. `components/eval-runs/`: `RunTable` (columns of AC-54, optional agent column and checkboxes, "N of M cases done" on a running row, start time linking to the run), `RunStatus` (text plus icon), `StartRunDialog` (count and model, then start), `EvalState` (loading, empty with next step, error with Retry). Route `/eval/runs/[runId]`: metrics, configuration, coverage, limits of measurement, each case with expectations and outcomes, labelled findings, dropped findings with reasons, or the error.
   covers: AC-28, AC-41, AC-43, AC-44, AC-45, AC-47, AC-48, AC-49, AC-51, AC-53, AC-54, AC-55, AC-70, AC-74, AC-94, NFR-06
   files: client/src/components/eval-runs/{RunTable,RunStatus,StartRunDialog,EvalState}/{*.tsx,*.test.tsx,styles.ts}, index.ts (new, components), client/src/app/eval/runs/[runId]/page.tsx, client/src/app/eval/runs/[runId]/_components/{RunDetail,CaseResult}/{*.tsx,*.test.tsx,styles.ts,index.ts} (new, app)
   skills: frontend-architecture, next-best-practices, react-best-practices, react-testing-library
   insights: client/insights.md — "mixing `border` shorthand with `borderColor` in inline styles"
   verify: CT src/components/eval-runs src/app/eval/runs → AC-70 text, no request before agreement; AC-45 both statements; AC-47 "got 0" against "Error"; AC-48 "N of M cases scored" only when N < M; AC-49 reason and "n/a"; AC-51 provider and link to `/settings/api-keys`; AC-53 "N of M cases done"; AC-44, AC-41 labels and reasons; AC-74 three states; AC-94 accessible names; NFR-06
   depends on: 21

24. Comparison: `selectComparable(selection, runs)` in `components/eval-compare/helpers.ts` (exactly two usable runs of one agent) and `CompareDialog` with the shared block, each run's own totals, warnings, configuration differences and the prompt diff with `+` / `−`.
   covers: AC-56, AC-57, AC-58, AC-59, AC-60, AC-61, AC-62, AC-74, AC-93, AC-94
   files: client/src/components/eval-compare/{CompareDialog/*,PromptDiff/*,helpers.ts,helpers.test.ts,index.ts} (new, components)
   skills: frontend-architecture, react-best-practices, react-testing-library
   insights: none
   verify: CT src/components/eval-compare → AC-56 state for 0–3 selections, failed and single runs, order by start time; AC-57 both labelled blocks; AC-58 each cause with "Compared on N shared cases (old M, new K)"; AC-59; AC-60; AC-61; AC-62
   depends on: 23

25. Evals tab, P1 part: `{ key: "evals" }` in `AgentEditor/constants.ts`; `EvalsTab` with the case list (name, kind, Draft badge, Confirm, open), "Run all evals", history with selection and Compare. After a start the dialog closes and the user stays on the tab: the new run appears as a running row with progress, and its link opens the run page; there is no automatic navigation, here or on the agent page. `?case=<id>` opens `CaseDialog`; closing it, deleting the case and `AgentsLayout.setTab` remove `case` with `router.replace`, so a reload does not reopen it. An id that no longer exists shows "This case no longer exists" with Close, not Retry. Change `AgentsLayout/helpers.test.ts:10`: `toTabKey("evals")` → `"evals"`, and use `"stats"` for the fallback.
   covers: AC-04, AC-05, AC-17, AC-20, AC-53, AC-54, AC-56, AC-64, AC-70, AC-74
   files: client/src/app/agents/_components/AgentEditor/{constants.ts,AgentEditor.tsx} (existing), …/AgentEditor/_components/EvalsTab/{EvalsTab.tsx,EvalsTab.test.tsx,styles.ts,index.ts,_components/CaseList/*} (new), client/src/app/agents/_components/AgentsLayout/{AgentsLayout.tsx,AgentsLayout.test.tsx,helpers.test.ts} (existing)
   skills: frontend-architecture, next-best-practices, react-testing-library
   insights: client/insights.md — "master-detail state must live in the segment layout"
   verify: CT src/app/agents → AC-64 deep link with and without `case`; AC-64 `case` leaves the URL on close; AC-64 it leaves the URL after a delete (the delete button of `CaseDialog`); AC-64 a deleted id shows the not-found state; AC-53 the tab mounted on a running run shows "N of M cases done", then Run is available again and cases and runs were read again; AC-20 Confirm on a draft; AC-05 Draft badge; AC-70; AC-74; the old tab tests pass
   depends on: 22, 24

26. Dashboard, P1 part: `{ key: "eval", label: "Eval Dashboard", icon: "FlaskConical", href: "/eval" }` in the SKILLS LAB group; route `/eval` with the recent runs of all agents, "deleted agent" mark, each row linking to its run detail.
   covers: AC-53, AC-71, AC-74
   files: client/src/vendor/ui/nav.ts (existing), client/src/app/eval/page.tsx, client/src/app/eval/_components/EvalDashboard/{EvalDashboard.tsx,EvalDashboard.test.tsx,styles.ts,index.ts} (new), client/src/components/app-shell/helpers.ts (existing, read only)
   skills: frontend-architecture, next-best-practices, react-testing-library
   insights: e2e/insights.md — "a UI label change breaks `wait --text` while every package test passes"
   verify: CT src/app/eval → AC-71 columns, deleted agent, link; AC-53 a running row updates and ends without a reload, then polling stops; AC-74; `rg -n "SKILLS LAB" e2e/specs` → no flow depends on the item list
   depends on: 23

#### Session D — client P2
27. Evals tab, P2 part: tiles from `usable[0]`, note about a newer full run, heading with X/Y passing, per row the latest result, "expected N, got M", "Edited since last result", run, edit and delete (with a question).
   covers: AC-21, AC-25, AC-65, AC-66, AC-67, AC-68, AC-69
   files: client/src/app/agents/_components/AgentEditor/_components/EvalsTab/{EvalsTab.tsx,EvalsTab.test.tsx,_components/CaseList/*} (existing after 25), …/EvalsTab/_components/EvalTiles/* (new)
   skills: frontend-architecture, react-best-practices, react-testing-library
   insights: none
   verify: CT src/app/agents → AC-65 a newer single and a newer failed run do not change the tiles; AC-66; AC-67 each state and both kinds; AC-68 edited and renamed; AC-69 availability for draft, confirmed, running, and Run enabled again with fresh tiles and row results when the run ends; AC-21 delete asks first
   depends on: 25

28. Agent eval page `/eval/[agentId]` (three tiles with the delta to `usable[1]` or the reason for no delta, run table with Compare) and the agent list of the dashboard. `lib/eval-delta.ts` holds the delta rule, because the tiles and the P3 banner share it.
   covers: AC-53, AC-56, AC-72, AC-73, AC-74
   files: client/src/app/eval/[agentId]/page.tsx, client/src/app/eval/[agentId]/_components/AgentEvals/* (new), client/src/app/eval/_components/EvalDashboard/* (existing after 26), client/src/lib/eval-delta.ts, client/src/lib/eval-delta.test.ts (new, lib)
   skills: frontend-architecture, next-best-practices, react-testing-library
   insights: client/insights.md — "`architecture.test.ts` also checks test files" (no import between `/eval` sibling routes)
   verify: CT src/app/eval src/lib/eval-delta.test.ts → AC-72 with and without runs, newer failed run, metrics equal the tab tiles for the same response; AC-73 delta, different dataset, errors, null; AC-53 the page mounted on a running run shows its progress and refreshes the tiles at its end; AC-74
   depends on: 24, 26

29. One e2e flow without a model, `11-evals`: `/agents` → Security Reviewer → Evals tab with the empty state and `tab=evals` in the URL → reload keeps the tab → sidebar "Eval Dashboard" → `/eval` shows the empty run list and "never run" → the agent page opens. It is worth one flow: it is the only automatic check of the real Next build, the new routes, the deep link and the CSP, it is read-only and needs no seed change. It cannot cover conversion or runs: the seeded review has no agent, the seeded files have no patch (a patch would break flow 08), and the stack may read real keys, so the flow never presses a run button.
   covers: AC-64, AC-71, AC-74
   files: e2e/specs/11-evals.flow.json (new), e2e/README.md, e2e/docs/how-e2e-works.md (existing, one row each)
   skills: none
   insights: e2e/insights.md — "a new flow needs a row in two docs", "`wait --text` sees CSS-transformed text"
   verify: `cd e2e && npm run typecheck`; end of session: `E2E_ONLY=11 ./scripts/e2e.sh` → pass
   depends on: 27, 28

#### Session E1 — P3 Case Editor
30. Server part. Contract (both copies): `AgentEvalCaseCreate { name, kind, diff, pr_title?, pr_body?, expectations[] }`, and `diff`, `pr_title`, `pr_body` added to `AgentEvalCaseUpdate`. `normalizePastedDiff` in the inspector: CRLF → LF, and for a diff without `diff --git` lines insert them before each `---` / `+++` pair that stands outside a hunk (count the `@@` lines), because the parser would merge the files. Use cases `CreateManualCase` and the diff edit in `UpdateCase`: 1–5 files with a hunk, size limit, all expectations against the new diff, same draft rule; `POST /agents/:id/eval-cases`.
   covers: AC-81, AC-82, AC-83, NFR-07
   files: both `contracts/agent-evals.ts` (existing), server/src/modules/evals/application/{manual-case.ts (new),manage-cases.ts (existing)} (application), server/src/modules/evals/infrastructure/parsed-diff.inspector.ts (existing), server/src/modules/evals/http/{routes.ts,schemas.ts} (existing), server/src/modules/evals/index.ts (existing), server/test/evals-manual-case.test.ts (new), server/test/evals-routes.it.test.ts (existing, one row)
   skills: onion-architecture, zod
   insights: server/insights.md — "a pattern that looks linear stalls the event loop on 64 KB of author text"
   verify: UT test/evals-manual-case.test.ts test/shared-evals-copies.test.ts → AC-81 both kinds and states; AC-82 plain text, 6 files, 5 files pass, two files without `diff --git`; AC-83 an expectation that lost its hunk; a removed line `-- x` inside a hunk is not read as a header
   depends on: 17

31. Client part: "New eval case" in the Evals tab, editor mode of `CaseDialog` (kind, diff, PR title and body, live `FrozenDiff`; before saving, a paste without `diff --git` lines or hunks shows a hint instead of rows, and the saved case shows the diff normalised by the server), "Run case" for a saved confirmed case without unsaved edits, and its latest result.
   covers: AC-81, AC-82, AC-83, AC-93, AC-96
   files: client/src/components/eval-case/CaseDialog/*, client/src/components/eval-case/CaseForm/* (new), client/src/lib/hooks/evals.ts, client/messages/en/eval.json, client/src/app/agents/_components/AgentEditor/_components/EvalsTab/* (existing)
   skills: frontend-architecture, react-best-practices, react-testing-library
   insights: none
   verify: CT src/components/eval-case src/app/agents → AC-96 unavailable for a draft and for unsaved edits, result after the run; AC-81 sent body; AC-82, AC-83 server errors shown and edits kept
   depends on: 27, 30

#### Session E2 — P3 trends, Promote, verification, docs
32. Trends on the agent page: a local SVG `TrendChart` (the vendored `LineChart` turns a missing value into 0, cuts the axis at 0.6 and has no tooltip). Pure `trend-geometry.ts`: time order, gaps for null, 0–100 % axis, positions of dataset changes. Each point is a focusable button with a tooltip (model, prompt version, dataset version, cost, trials 1). Warning for mixed datasets; drop banner from `eval-delta.ts` (≥ 2 points, same dataset, no errors).
   covers: AC-84, AC-85, AC-86, AC-87, AC-94
   files: client/src/app/eval/[agentId]/_components/{TrendChart,DropBanner}/* (new), client/src/app/eval/[agentId]/_components/AgentEvals/* (existing), client/src/lib/eval-delta.ts, client/src/lib/eval-delta.test.ts, client/messages/en/eval.json (existing)
   skills: frontend-architecture, react-best-practices, react-testing-library
   insights: client/insights.md — "absolute-positioned popovers inside the PR list get clipped"
   verify: CT src/app/eval src/lib/eval-delta.test.ts → AC-84 null gives two line segments, axis 0 and 100; AC-85 focus shows the five values; AC-86 two versions; AC-87 1.9 and 2 points (compare in integer tenths, not floats), different dataset, errors
   depends on: 28

33. Promote, server part: contract (both copies) `promote: { old, new }` in `AgentEvalComparison`, each `{ available, reason: 'already_current' | 'agent_deleted' | null, skills_not_restored: string[] }`; `CompareRuns` fills it from the agent's current configuration through the snapshot reader and `config-diff`. Saving uses the existing `PUT /agents/:id`, which already creates a version; no new write route.
   covers: AC-88
   files: both `contracts/agent-evals.ts`, server/src/modules/evals/application/compare-runs.ts, server/src/modules/evals/http/dto.ts (existing), server/src/modules/evals/domain/promote.ts (new, domain), server/test/evals-comparison.test.ts (existing), server/test/evals-promote.it.test.ts (new)
   skills: onion-architecture, zod
   insights: none
   verify: UT test/evals-comparison.test.ts test/shared-evals-copies.test.ts → AC-88 both reasons and the skill names; IT test/evals-promote.it.test.ts → AC-88 the four values of an old run become version + 1
   depends on: 17

34. Promote, client part: a button per run in `CompareDialog`, a confirmation that names the skills that are not restored, `useUpdateAgent` with exactly the four values, then invalidation.
   covers: AC-88, AC-93
   files: client/src/components/eval-compare/CompareDialog/*, client/messages/en/eval.json (existing), client/src/components/eval-compare/PromoteConfirm/* (new)
   skills: frontend-architecture, react-best-practices, react-testing-library
   insights: none
   verify: CT src/components/eval-compare → AC-88 unavailable for a deleted agent and for current values, sent body has four keys, nothing sent before confirmation
   depends on: 24, 33

35. Integration checks: append `test/evals-migration.it.test.ts test/evals-routes.it.test.ts` to the vitest paths of `verify:l06`. Both use `describe.skipIf(!hasDocker)`, so without Docker they skip and the command exits 0.
   covers: AC-89
   files: server/package.json, server/test/evals-verify-l06.test.ts (existing)
   skills: none
   insights: none
   verify: `cd server && DOCKER_HOST=tcp://127.0.0.1:1 DATABASE_URL=postgres://devdigest:devdigest@127.0.0.1:1/devdigest pnpm verify:l06` → exit 0, suites skipped; with Docker → exit 0, suites run
   depends on: 13, 18

36. Extended checks: append ` && node scripts/verify-l06-extra.mjs` to the script. It runs, each with its own output line: `pnpm typecheck`; existence of `../specs/2026-12-17-eval-pipeline/spec.md` (the environment variable `SPEC_PATH` replaces the path, for the negative check); `pnpm eval:quality` in `../evals`. The first failure ends with exit 1. A missing `../evals/node_modules` is a failure with the hint `run pnpm install in evals/`, never a silent skip: exit 0 must mean that the check ran. The vitest part runs first, so its result is visible either way.
   covers: AC-95
   files: server/scripts/verify-l06-extra.mjs (new), server/package.json, server/test/evals-verify-l06.test.ts (existing)
   skills: none
   insights: none
   verify: `cd server && pnpm verify:l06` → exit 0, and the saved log (evidence for AC-95) holds an `ok` line for each of the three checks and the summary of `eval:quality`; `SPEC_PATH=/nonexistent node scripts/verify-l06-extra.mjs` → exit 1 naming the file; `EVALS_DIR=/nonexistent node scripts/verify-l06-extra.mjs` → exit 1 with the hint (`EVALS_DIR` replaces `../evals`)
   depends on: 35

37. Documentation. `server/docs/eval-pipeline.md`: module and tables, case life cycle, versions, scoring with its limits, run execution, limits, recovery, log line, what `verify:l06` proves, and the dataset and sensitivity checklist from this plan. `client/docs/eval-pages.md`: routes, hooks, polling. Update the server API map, the data model table (`eval_*` is no longer a placeholder), the LLM provider page (a third transport), the client route map, `TESTING.md` (suite list, `verify:l06`) and the feature list of the root README.
   covers: AC-75, AC-79, AC-80
   owner: doc-writer
   files: server/docs/eval-pipeline.md, client/docs/eval-pages.md (new), server/docs/{README,data-model,llm-providers-and-cost}.md, server/README.md, client/docs/README.md, client/README.md, TESTING.md, README.md (existing)
   skills: none
   insights: none
   verify: `rg -n "verify:l06" TESTING.md server/docs/eval-pipeline.md` and `rg -n "eval-runs" server/README.md` → matches
   depends on: 36

### Traceability
| AC-ID | Steps | Test or check |
|---|---|---|
| AC-01 | 22 | EvalCaseAction.test.tsx, FindingsPanel.test.tsx, DiffTab.test.tsx; browser B1 |
| AC-02 | 22 | EvalCaseAction.test.tsx |
| AC-03 | 9, 17, 18, 21, 22 | evals-cases.test.ts, evals-routes.it.test.ts; browser B1 |
| AC-04 | 6, 9, 25 | evals-cases.test.ts; browser B1 |
| AC-05 | 6, 9, 21, 25 | evals-cases.test.ts, CasePreviewDialog.test.tsx, EvalsTab.test.tsx; browser B2 |
| AC-06 | 9, 21 | CasePreviewDialog.test.tsx |
| AC-07 | 7, 8, 9 | evals-diff-inspector.test.ts, reviews-diff-source.test.ts, evals-cases.test.ts |
| AC-08 | 4, 7, 9 | evals-diff-inspector.test.ts, evals-cases.test.ts |
| AC-09 | 4, 9 | evals-cases.test.ts |
| AC-10 | 4, 6, 9 | evals-cases.test.ts |
| AC-12 | 4, 5, 9, 14, 18 | evals-migration.it.test.ts, evals-store.it.test.ts, evals-routes.it.test.ts |
| AC-13 | 9, 22 | EvalCaseAction.test.tsx |
| AC-14 | 14, 18 | evals-routes.it.test.ts |
| AC-16 | 21 | CasePreviewDialog.test.tsx |
| AC-17 | 9, 17, 21, 25 | CaseDialog.test.tsx; browser B2 |
| AC-18 | 9, 21 | evals-cases.test.ts, CaseDialog.test.tsx; browser B2 |
| AC-19 | 6, 7, 9, 21 | evals-case-rules.test.ts, ExpectationFields.test.tsx |
| AC-20 | 9, 21, 25 | evals-cases.test.ts, EvalsTab.test.tsx; browser B2 |
| AC-21 | 5, 14, 18, 21, 27 | evals-routes.it.test.ts, CaseDialog.test.tsx, EvalsTab.test.tsx |
| AC-22 | 5, 14, 18 | evals-migration.it.test.ts, evals-routes.it.test.ts |
| AC-23 | 6 | evals-case-rules.test.ts |
| AC-24 | 12, 17, 19 | evals-runs.it.test.ts |
| AC-25 | 12, 17, 27 | evals-run-snapshot.test.ts |
| AC-26 | 12, 13, 14 | evals-run-snapshot.test.ts, evals-store.it.test.ts |
| AC-27 | 13 | evals-run-snapshot.test.ts |
| AC-28 | 3, 14, 17, 19, 23 | evals-runs.it.test.ts, RunDetail.test.tsx; browser B4 |
| AC-29 | 6, 12 | evals-case-rules.test.ts, evals-run-snapshot.test.ts |
| AC-30 | 8, 11, 13, 19 | evals-engine.test.ts, evals-runs.it.test.ts |
| AC-31 | 4, 5, 12, 14, 19 | evals-migration.it.test.ts, evals-runs.it.test.ts |
| AC-32 | 4, 12 | evals-run-snapshot.test.ts |
| AC-33 | 4, 12 | evals-run-snapshot.test.ts |
| AC-34 | 12 | evals-run-snapshot.test.ts |
| AC-35 | 1, 13 | evals-scoring.test.ts, evals-run-snapshot.test.ts |
| AC-36 | 1 | evals-scoring.test.ts |
| AC-37 | 1 | evals-scoring.test.ts |
| AC-38 | 1 | evals-scoring.test.ts |
| AC-39 | 1 | evals-scoring.test.ts |
| AC-40 | 1 | evals-scoring.test.ts |
| AC-41 | 1, 2, 23 | evals-scoring.test.ts, CaseResult.test.tsx; browser B4 |
| AC-42 | 2 | evals-scoring.test.ts (worked example) |
| AC-43 | 2, 20, 23 | evals-scoring.test.ts, eval-format.test.ts |
| AC-44 | 2, 11, 23 | evals-scoring.test.ts, evals-engine.test.ts, RunDetail.test.tsx; browser B4 |
| AC-45 | 23 | RunDetail.test.tsx |
| AC-46 | 10, 11, 13 | evals-model-transport.test.ts, evals-engine.test.ts, evals-run-failures.test.ts |
| AC-47 | 11, 13, 20, 23 | evals-engine.test.ts, evals-run-failures.test.ts, CaseResult.test.tsx |
| AC-48 | 2, 13, 23 | evals-scoring.test.ts, evals-run-failures.test.ts, RunDetail.test.tsx |
| AC-49 | 2, 13, 20, 23 | evals-scoring.test.ts, evals-run-failures.test.ts, RunDetail.test.tsx |
| AC-50 | 13, 14, 17, 19 | evals-run-failures.test.ts, evals-store.it.test.ts, evals-runs.it.test.ts |
| AC-51 | 4, 10, 12, 20, 23 | evals-model-transport.test.ts, evals-run-snapshot.test.ts, StartRunDialog.test.tsx |
| AC-52 | 13 | evals-run-failures.test.ts |
| AC-53 | 17, 20, 23, 25, 26, 28 | evals.test.tsx, RunDetail.test.tsx, EvalsTab.test.tsx, EvalDashboard.test.tsx, AgentEvals.test.tsx; browser B3 |
| AC-54 | 16, 17, 19, 23, 25 | evals-runs.it.test.ts, RunTable.test.tsx; browser B3 |
| AC-55 | 16, 17, 23 | RunDetail.test.tsx; browser B4 |
| AC-56 | 15, 24, 25, 28 | evals-comparison.test.ts, eval-compare/helpers.test.ts, CompareDialog.test.tsx |
| AC-57 | 15, 16, 24 | evals-comparison.test.ts, CompareDialog.test.tsx; browser B5 |
| AC-58 | 15, 24 | evals-comparison.test.ts, CompareDialog.test.tsx |
| AC-59 | 15, 24 | evals-comparison.test.ts, CompareDialog.test.tsx |
| AC-60 | 15, 24 | evals-comparison.test.ts, CompareDialog.test.tsx |
| AC-61 | 15, 24 | evals-comparison.test.ts, CompareDialog.test.tsx; browser B5 |
| AC-62 | 15, 24 | evals-comparison.test.ts, CompareDialog.test.tsx |
| AC-63 | 4, 16, 17 | evals-reads.test.ts |
| AC-64 | 25, 29 | AgentsLayout.test.tsx, helpers.test.ts, e2e flow 11; browser B2 |
| AC-65 | 16, 27 | evals-reads.test.ts, EvalsTab.test.tsx |
| AC-66 | 16, 27 | evals-reads.test.ts, EvalsTab.test.tsx |
| AC-67 | 16, 27 | evals-reads.test.ts, EvalsTab.test.tsx |
| AC-68 | 16, 27 | evals-reads.test.ts, EvalsTab.test.tsx |
| AC-69 | 27 | EvalsTab.test.tsx |
| AC-70 | 23, 25 | StartRunDialog.test.tsx, EvalsTab.test.tsx |
| AC-71 | 16, 17, 19, 26, 29 | evals-runs.it.test.ts, EvalDashboard.test.tsx, e2e flow 11; browser B6 |
| AC-72 | 16, 17, 28 | evals-reads.test.ts, EvalDashboard.test.tsx |
| AC-73 | 16, 28 | eval-delta.test.ts, AgentEvals.test.tsx |
| AC-74 | 23, 24, 25, 26, 28, 29 | tests of each screen, e2e flow 11 |
| AC-75 | 13, 37 | `pnpm verify:l06` exit code |
| AC-76 | 3 | shared-evals-copies.test.ts, agent-evals-contract.test.ts |
| AC-77 | 13 | evals-verify-l06.test.ts; command of step 13 |
| AC-78 | 5 | evals-migration.it.test.ts |
| AC-79 | 37 | manual by the dispatcher, checklist below |
| AC-80 | 37 | manual by the dispatcher, checklist below |
| AC-81 | 30, 31 | evals-manual-case.test.ts, CaseForm.test.tsx; browser B8 |
| AC-82 | 30, 31 | evals-manual-case.test.ts |
| AC-83 | 30, 31 | evals-manual-case.test.ts |
| AC-84 | 32 | TrendChart.test.tsx; browser B8 |
| AC-85 | 32 | TrendChart.test.tsx; browser B8 |
| AC-86 | 32 | TrendChart.test.tsx |
| AC-87 | 32 | eval-delta.test.ts, DropBanner.test.tsx |
| AC-88 | 33, 34 | evals-comparison.test.ts, evals-promote.it.test.ts, PromoteConfirm.test.tsx |
| AC-89 | 35 | commands of step 35 with and without Docker |
| AC-90 | 8, 9, 21 | evals-cases.test.ts, CasePreviewDialog.test.tsx |
| AC-91 | 6, 9 | evals-case-rules.test.ts, evals-cases.test.ts |
| AC-92 | 12, 17 | evals-run-snapshot.test.ts |
| AC-93 | 21, 22, 24, 31, 34 | FindingsPanel.test.tsx, dialog tests; browser B7 |
| AC-94 | 21, 23, 24, 32 | FrozenDiff.test.tsx, RunStatus.test.tsx, CompareDialog.test.tsx |
| AC-95 | 36 | commands of step 36 |
| AC-96 | 31 | CaseDialog.test.tsx |
| NFR-01 | 9, 10, 13, 18 | evals-model-transport.test.ts, evals-routes.it.test.ts (0 requests) |
| NFR-02 | 10, 11 | evals-model-transport.test.ts |
| NFR-03 | 10, 11, 13 | evals-model-transport.test.ts, evals-engine.test.ts, evals-run-failures.test.ts |
| NFR-05 | 2, 10, 13, 20 | evals-scoring.test.ts, evals-model-transport.test.ts, eval-format.test.ts |
| NFR-06 | 11, 21, 23 | evals-engine.test.ts, FrozenDiff.test.tsx, CaseResult.test.tsx; browser B7 |
| NFR-07 | 17, 18, 30 | evals-routes.it.test.ts (table of all routes) |
| NFR-08 | 13, 14, 19 | evals-run-failures.test.ts, evals-store.it.test.ts, evals-runs.it.test.ts |

### Execution mode (ask the user before implementation)
Recommended: single agent — decided by the dispatcher. The groups build on each other, and each session stays small.
Parallel groups: none

### Commit plan
One group = one `implementer` launch, green at its end. The last column is the session stage.
| group | steps | package | commit message (with AC-IDs) | may run beside | session |
|---|---|---|---|---|---|
| G1 | 1, 2 | server | feat(evals): pure scoring and run metrics (AC-35, AC-36, AC-37, AC-38, AC-39, AC-40, AC-41, AC-42, AC-43, AC-44) | none | A1 |
| G2 | 3, 4 | server, client (vendor/shared) | feat(evals): agent eval contracts and error codes (AC-76) | none | A1 |
| G3 | 5 | server | feat(evals): replace placeholder eval tables (AC-78, AC-12, AC-22, AC-31) | none | A1 |
| G4 | 6, 7 | server | feat(evals): case rules, versions and exact diff section (AC-07, AC-19, AC-23, AC-29, AC-91) | none | A1 |
| G5 | 8, 9 | server | feat(evals): cases from findings and case management (AC-03, AC-04, AC-05, AC-10, AC-18, AC-20, AC-90) | none | A2 |
| G6 | 10 | server | feat(evals): bounded eval model transport (AC-46, AC-51, NFR-01, NFR-02, NFR-03, NFR-05) | none | A2 |
| G7 | 11 | server | feat(evals): case engine over reviewer-core (AC-30, AC-44, AC-47, NFR-06) | none | A2 |
| G8 | 12 | server | feat(evals): start a run from a stored snapshot (AC-25, AC-26, AC-31, AC-32, AC-33, AC-92) | none | A2 |
| G9 | 13 | server | feat(evals): run execution, recovery and verify:l06 (AC-27, AC-48, AC-50, AC-52, AC-75, AC-77, NFR-08) | none | A2 |
| G10 | 14 | server | feat(evals): eval persistence and snapshot reader (AC-26, AC-31, AC-50) | none | B |
| G11 | 15, 16 | server | feat(evals): run comparison and read models (AC-54, AC-57, AC-61, AC-63, AC-67, AC-72) | none | B |
| G12 | 17 | server | feat(evals): eval routes, wiring and boot recovery (AC-24, AC-50, AC-71, NFR-07) | none | B |
| G13 | 18 | server | test(evals): case routes against Postgres (AC-12, AC-14, AC-21, AC-22, NFR-07) | none | B |
| G14 | 19 | server | test(evals): run routes against Postgres (AC-24, AC-31, AC-50, AC-54, AC-71) | none | B |
| G15 | 20 | client | feat(evals): eval hooks, formatting and messages (AC-43, AC-53, NFR-05) | none | C1 |
| G16 | 21 | client | feat(evals): case preview, view and edit dialogs (AC-06, AC-16, AC-17, AC-18, AC-90, NFR-06) | none | C1 |
| G17 | 22 | client | feat(evals): turn a finding into an eval case (AC-01, AC-02, AC-03, AC-13, AC-93) | none | C1 |
| G18 | 23 | client | feat(evals): run table, start dialog and run detail (AC-45, AC-55, AC-70) | none | C2 |
| G19 | 24 | client | feat(evals): compare two runs (AC-56, AC-57, AC-58, AC-61, AC-62) | none | C2 |
| G20 | 25 | client | feat(evals): Evals tab in the agent editor (AC-20, AC-53, AC-64, AC-70) | none | C2 |
| G21 | 26 | client | feat(evals): Eval Dashboard with recent runs (AC-53, AC-71, AC-74) | none | C2 |
| G22 | 27 | client | feat(evals): Evals tab tiles and case results (AC-65, AC-66, AC-67, AC-68, AC-69) | none | D |
| G23 | 28 | client | feat(evals): agent eval page and dashboard agents (AC-53, AC-72, AC-73) | none | D |
| G24 | 29 | e2e | test(evals): e2e flow 11 without a model (AC-64, AC-71) | none | D |
| G25 | 30 | server, client (vendor/shared) | feat(evals): manual eval cases API (AC-81, AC-82, AC-83) | none | E1 |
| G26 | 31 | client | feat(evals): Case Editor (AC-81, AC-96) | none | E1 |
| G27 | 32 | client | feat(evals): metric trends (AC-84, AC-85, AC-86, AC-87) | none | E2 |
| G28 | 33 | server, client (vendor/shared) | feat(evals): promote data in the comparison (AC-88) | none | E2 |
| G29 | 34 | client | feat(evals): promote a compared run (AC-88) | none | E2 |
| G30 | 35, 36 | server | feat(evals): integration and extended checks in verify:l06 (AC-89, AC-95) | none | E2 |
| G31 | 37 | docs | docs(evals): eval pipeline documentation (AC-75, AC-79, AC-80) | none | E2 |

Verification at the end of each group
- server groups: `cd server && pnpm typecheck`; `DATABASE_URL=postgres://devdigest:devdigest@127.0.0.1:1/devdigest pnpm exec vitest run --exclude '**/*.it.test.ts' --reporter=dot --silent`; `pnpm arch:check`; from the root `node .claude/skills/onion-architecture/scripts/check-layers.mjs`. From G9 on also `pnpm verify:l06`.
- client groups: `cd client && pnpm typecheck && pnpm test --reporter=dot --silent` (includes the architecture and shared-import tests).
- G2, G25, G28: both packages, plus `cd reviewer-core && npm run typecheck`. G24: `cd e2e && npm run typecheck`.

Session boundaries
| session | groups | starts from | leaves committed | the next session needs to know |
|---|---|---|---|---|
| A1 | G1–G4 | this plan | scoring, contract, tables, case rules | names in `domain/` and `application/ports.ts`; the migration is not applied to the development database |
| A2 | G5–G9 | ports and domain of A1 | case and run use cases on fakes, `verify:l06` green | port signatures (with `run_closed`), `evals-fakes.ts`, `evals-transport.ts` |
| B | G10–G14 | port signatures | working API, `*.it.test.ts` green | a sample response of each route; the dispatcher migrates the development database (below) |
| C1 | G15–G17 | API and contract | hooks, case dialogs, the finding action | hook names, `components/eval-case`, message key layout; "View eval case" links to a tab that C2 adds |
| C2 | G18–G21 | hooks and dialogs of C1 | all P1 screens; browser checks B1–B7 done | component names in `components/eval-runs` and `eval-compare` |
| D | G22–G24 | P1 screens | all P2 screens, flow 11 | `eval-delta.ts`, `EvalsTab` and `AgentEvals` structure |
| E1 | G25, G26 | `CaseDialog`, inspector | Case Editor | whether the data needs it for AC-79 (it does today) |
| E2 | G27–G31 | everything above | trends, Promote, full `verify:l06`, docs | open items for `verification.md` |
Each session reads this plan's steps of its groups, the contract file and the last session's report, not the whole diff.

Development database, after session B, by the dispatcher (agents may not migrate it): `select count(*) from eval_cases` and `select count(*) from eval_runs` → expected 0; if not, export the rows first, because the migration drops them; then `cd server && pnpm db:migrate`. Until then the API logs a failed recovery and eval routes answer 500; nothing else is affected.

### Test plan
- Per step: the files named in `verify`. Per group: the commands above. Tests are written by the implementer; only step 37 has another owner.
- `verify:l06`, mandatory part: `test/evals-scoring.test.ts` (AC-35 to AC-43), `test/evals-run-snapshot.test.ts` (AC-27), `test/evals-run-failures.test.ts` and `test/evals-model-transport.test.ts` (AC-46 to AC-48), `test/shared-evals-copies.test.ts` (AC-76), `test/evals-verify-l06.test.ts` (AC-77). No `buildApp`, Docker, database, network or key. Session E2 appends two integration files and the extra script.
- Mandatory integration suites, need Docker: `evals-migration.it.test.ts` (AC-78), `evals-store.it.test.ts`, `evals-routes.it.test.ts` (AC-03, AC-12, AC-14, NFR-07), `evals-runs.it.test.ts` (AC-24, AC-28, AC-31, AC-50, AC-54, AC-71). End of sessions B and E2: `cd server && DATABASE_URL=postgres://devdigest:devdigest@127.0.0.1:1/devdigest pnpm exec vitest run .it.test`.
- e2e: end of session D `E2E_ONLY=11 ./scripts/e2e.sh`; end of the run the full `./scripts/e2e.sh`, since the sidebar and the finding card changed.
- No real key in tests: see Constraints. `OPENROUTER_API_KEY` and the others are unset for the run of step 13.

Browser checks (main session, recorded with screenshots for `verification.md`). Use a scratch copy on its own ports and a throwaway Postgres (root insight "check a branch in the browser without touching the dev DB or `client/.next`"), with an empty `HOME`, and start the API from a scratch file that calls `buildApp({ overrides: { secrets: fake keys, github: mock, evals: { fetch: stub with a 5 s delay } } })`. Insert one PR with patches for `src/a.ts` and `src/a.tsx`, a review **with** an agent, and one accepted and one dismissed finding.
- B1 (AC-01, AC-03, AC-04): Findings and Files changed show the action; the accepted one opens the preview with only `src/a.ts` and marked lines; cancel stores nothing; save, then the case is in the Evals tab. The dialog is not dimmed by the muted card.
- B2 (AC-05, AC-17, AC-18, AC-20, AC-64): the dismissed one is saved as Draft; open it, change the lines, confirm; open `/agents/<id>?tab=evals&case=<id>` in a new tab.
- B3 (AC-53, AC-54): start a run, see "N of M cases done", reload during the run, progress goes on and stops at the end; the network panel shows `view=progress` every 2 s, then nothing.
- B4 (AC-28, AC-41, AC-44, AC-55): run detail with model, prompt version, dataset version, cost, labels, one dropped finding with its reason.
- B5 (AC-57, AC-61): change the prompt, run again, compare: both blocks and the prompt diff. Select the newer run first: old and new stay ordered by time.
- B6 (AC-71): the sidebar entry is active; delete an agent; its run is listed as "deleted agent" and opens.
- B7 (AC-93, NFR-06): keyboard only through preview, start and compare (Tab stays inside, Escape closes, Enter and Space act, `a` and `d` do not decide a finding behind the dialog); a case with `<script>` and `<img onerror>` in the diff and PR body shows text, and the console has no error.
- B8 (P3: AC-81, AC-84, AC-85): create and run a case by hand; the chart shows a gap for a null value; the tooltip opens by mouse and by keyboard.

Preparation for AC-79 and AC-80 (done by hand, paid). Data on 2026-12-17: 0 accepted and 7 dismissed findings, all from General Reviewer, 42 findings in 12 PRs. So conversion alone gives `must_not_flag` cases only.
- The product must provide: conversion of both kinds, Confirm, the Case Editor (P3, hence first in stage E), full runs, comparison, history that keeps all runs.
- Dataset of General Reviewer: judge its findings, accept at least 3 that are right; open each PR page first, so `pr_files` is filled; convert; confirm the drafts after reading each; aim at 4 and 4; fill the gap with the Case Editor; write down why each case is in the set.
- During paid runs: one API server on this database, no restart (`pnpm dev` restarts on a file change, so do not edit `server/`), and no server tests without `DATABASE_URL=postgres://devdigest:devdigest@127.0.0.1:1/devdigest`: each `buildApp` on this database closes the running run.
- Before the runs: freeze the dataset (note the version), write the expected direction for the changed prompt, note the prompt text of the baseline.
- Runs: baseline, changed, bad, without touching cases between them; same dataset version on all three; list the expectations that changed, at least 2, and a metric by at least 20 points or to n/a. If the baseline has recall 0 or null, the set cannot show a fall: fix the dataset first. Restore the baseline prompt afterwards.

### Recommendations
- The eval transport and the brief gateway both hold a counting `fetch`, a timer and retry rules. Once evals works, move them to `server/src/adapters/llm/` as one bounded provider. Not here: it would change the brief.
- The spec says "the new migration"; drizzle-kit needs two files (step 5). Both are applied together, so the criterion holds as written; spec-creator may add the plural.
- The spec's route table does not mention `view=progress` and the page `/eval/runs/<run id>`. Both are additive; a note in the spec would help later readers.
- `reviewer-core` `sliceDiff` sends `a.tsx` together with `a.ts` in `map-reduce`. It affects reviews and manual cases with several files; worth its own fix.
- `evals/` (skills) and `modules/evals` (product) share a name. The docs of step 37 should say so in their first lines.

### Risks, assumptions, open questions
- Risk: generating the migration can still stop at a question or produce unexpected SQL; step 5 tells the implementer to stop, and the integration test proves the result with rows in the old tables.
- Risk: the eval transport must build the same request as three review adapters. Step 10 compares recorded bodies, so a later change of an adapter fails that test; the test reaches into the adapter's private SDK client, because the adapters have no `fetch` option.
- The spec's list of differences from a review needs the Anthropic `tool_result` re-ask; the dispatcher adds it.
- Risk: cost stays unknown when a request got no answer; a run with one timeout shows "≥ $x". This is the spec's choice.
- Risk: models that reason by default can spend 16 000 tokens and end in `invalid_answer` after three paid asks. The limit follows the spec; check it in the first paid run.
- Risk: 50 cases of 100 000 characters make a full run detail of several MB. Polling uses `view=progress`; the final read happens once.
- Risk: if the API process dies during a run, the run is closed at the next start only. A second server on the same database closes a live run; the runner then stops spending, but the run is lost (one API instance per database is assumed).
- Assumption: the case deadline includes backoff waits and starts with the first request of the case.
- Assumption: "latest result" also counts an `error` with reason `interrupted`.
- Assumption: expectations are sorted and normalised for the content hash, so re-adding the same one returns the same version.
- Assumption: an HTTP error answer is not billed, so it does not make a later success's cost unknown.
- Assumption: comparing a run with itself is `eval_run_not_comparable`.
- Assumption: AC-02, AC-13, AC-16 and AC-90 are P2 but ship with the P1 action in G16 and G17, because they are states of the same two components.
- The global mutation error toast also appears beside an inline dialog error; accepted, as in other dialogs.
- Possible lessons to record: the two-pass drizzle-kit drop and create; keyboard shortcuts behind a dialog; a portal for dialogs inside a muted card.

### For reviewers
- architecture: `domain/` of evals has no zod, shared contract, `node:*` or reviewer-core import; the snapshot read model crosses module tables on purpose (one transaction) and its skill order equals `DrizzleAgentSkillsReader`; the reviews facade additions are read only and `loadDiff` has one implementation; the runner gets ports only; `app.ts` calls the recovery in its own `try`; no import of `modules/brief` internals; contract copies identical after G2, G25 and G28; client: `components/eval-*` import no route code, the `/eval` routes do not import each other, `FindingCard` only gained a slot.
- security: no real key in tests and no provider text in errors or logs; frozen diff and PR body reach the model only inside `wrapUntrusted`, title and author stand in the task line as in reviews; create derives diff, kind and provenance on the server, the client cannot send them; expectation paths are never opened as files; range checks do not loop over user numbers; `EvalStoreError` carries no parameters; every route checks the workspace, also for `case_id` in the body and both compare ids; diffs, PR text and finding text render as text; starting a run costs money and has no rate limit beyond one running run per agent, 50 cases and 5 requests per answer.
