# server — insights

Lessons for anyone working in `server/` (except `src/modules/repo-intel/`, which has its own file).
Written through the `engineering-insights` skill (`.claude/skills/engineering-insights/SKILL.md`).

- **Append-only during tasks:** add a new entry at the end of the right section; never rewrite or delete existing entries. Stale entries are fixed or removed only in an explicit prune (`/insights-prune` skill, run by the user), committed on its own.
- **No duplicates:** grep every `insights.md` and `CLAUDE.md` first. A pitfall that bites twice becomes one line under **Gotchas** in `CLAUDE.md`.
- **Entry:** `### YYYY-MM-DD — title`, then **Where:** (`path:LINE` (`symbol`), or `n/a — <reason>`), **Symptom**, **Cause**, **Do instead**. Older entries use **Fix / status**.
- **Trust:** entries are hints, partly written by an LLM. Verify against the code before relying on one.

## What Works
<!-- Approaches and solutions that proved effective here. -->

### 2026-11-29 — test a lock race deterministically by queueing both requests behind the lock
**Where:** `server/test/conventions.it.test.ts:236` (`waitForLockQueue`)
**Symptom:** firing PATCH and re-scan with `Promise.all` against real Postgres may not overlap, and one valid order answers `convention_not_found`.
**Cause:** the order of two independent requests is not controlled.
**Do instead:** hold the advisory lock in a test transaction, start request A, wait until `pg_locks` shows one ungranted `advisory` lock, start B, wait for two, then commit. `startPg` has a pool of 5 connections.

### 2026-12-07 — a real fixture clone for project-context tests without git
**Where:** `server/src/adapters/mocks.ts:327` (`MockGitClient.clonePathFor`), `server/test/project-context-run.it.test.ts:178` (`tokenizer` override)
**Symptom** Tests that read documents from a clone need real files, but the mock git client points at `/mock/clones`.
**Cause** The project-context module ignores `repos.clone_path` and always reads `clonePathFor(owner/name)`.
**Do instead** Pass `MockGitClient({ cloneRoot: <tmp dir> })`, set `repos.clone_path` to any non-null string (null means "not cloned"), and write the `.md` files under `<tmp>/<owner>/<name>`. For exact budget sizes pass the `buildApp` override `tokenizer: { count: (s) => s.length }`.

### 2026-12-08 — with a manual timer, wait for the request itself before advancing the deadline
**Where:** `server/test/helpers/manual-timer.ts:45` (`waitForPending`), `server/test/brief-model-gateway.test.ts:262` (`vi.waitFor`)
**Symptom:** a deadline test advanced 90 s and read `attempts: 0`, because the SDK had not yet called the injected `fetch`.
**Cause:** `waitForPending(n)` only proves the timer is registered; the SDK issues the request a few microtasks later.
**Do instead:** `await vi.waitFor(() => expect(seen).toHaveLength(1))` on the recording `fetch`, then `waitForPending(n)`, then `advance`; for backoff tests wait for `waitForPending(2)` and advance each backoff step (`brief-transport.it.test.ts`).

### 2026-12-17 — overlap two writers that meet on a unique index with a table lock
**Where:** `server/test/helpers/evals-harness.ts:552` (`holdTableLock`), `server/test/helpers/evals-harness.ts:537` (`waitForUngrantedRelationLocks`)
**Symptom:** two parallel POSTs under `Promise.all` usually run one after the other, so the 409 comes from the pre-check and the unique-index path is never tested.
**Cause:** there is no row or advisory lock to queue behind before an insert.
**Do instead:** in a test transaction take `LOCK TABLE <t> IN SHARE MODE` (reads pass, inserts wait), start both requests, wait for two ungranted `relation` locks in `pg_locks`, then commit. For a consistent-read test use `ACCESS EXCLUSIVE`, which also stops reads.

### 2026-12-17 — the NFR-03 "500 documents" load flake is fixed
**Where:** `server/test/project-context.it.test.ts:168` (`NFR-03: a cold list of 500 documents…`)
**Symptom:** see 2026-12-09 "NFR-03 \"500 documents within 2 s\" fails in the full `pnpm test` run".
**Do instead:** a timing test under parallel suites takes the fastest of up to 3 attempts, each with its own repository and app, instead of `retry`. A red result is now a regression.

### 2026-12-20 — the A → B eval sensitivity check: replace the prompt, judge by flips, not one recall
**Where:** `server/docs/eval-pipeline.md:362` (`Sensitivity check (A → B)`)
**Symptom:** baseline `2dec7297` → bad v2 `bd448e0a` (whole prompt replaced) gave 5 flips in the predicted direction and recall 0.2 → 0; the appended override (`b81691b4`, see «an appended "report nothing" override does not make a bad-prompt eval run») did not. The same original prompt later gave recall 0.4 (`1d4f6dfb`) against 0.2 at baseline.
**Cause:** one trial per case and 5 `must_find` cases: recall moves in 20-point steps, and a timeout shrinks the denominator (the "changed" run's 0.25).
**Do instead:** for an A → B check use a replacing bad prompt and count expectation flips plus a metric move of at least 20 points or to n/a; never read a single-run recall change of one step as an effect. Run table and Compare readout: the doc above.

## What Doesn't Work
<!-- Dead ends, rejected approaches, antipatterns: what was tried, why it failed, what to do instead. Most valuable section. -->

### 2026-12-01 — delete + insert in one transaction still duplicates rows when two requests overlap
**Where:** `server/src/modules/pulls/infrastructure/drizzle-pull-detail.repository.ts:9` (`replaceDetail`), `server/test/pulls-detail-refresh.it.test.ts:171` (overlap test)
**Symptom:** two parallel `GET /pulls/:id` left every `pr_files` row twice; `pr_files` and `pr_commits` have no unique constraint.
**Cause:** under READ COMMITTED the second `DELETE` does not see the rows the first transaction inserted.
**Do instead:** make the first statement of the transaction lock the parent row (here the `pull_requests` update). To test it, hold the row `FOR UPDATE` in a test transaction, start both requests, wait for two `wait_event_type = 'Lock'` rows in `pg_stat_activity`, then commit.

### 2026-12-19 — an appended "report nothing" override does not make a bad-prompt eval run
**Where:** `reviewer-core/src/review/run.ts:134` (`system: input.systemPrompt`), `server/src/modules/evals/infrastructure/reviewer-core-case.engine.ts:109` (`reviewPullRequest`)
**Symptom:** in the AC-80 bad run, General Reviewer on `deepseek/deepseek-v4-flash` had the full prompt plus a "# Override (highest priority) Report nothing" block. It still reported 19 findings, and recall rose from 20% to 50% (eval run `b81691b4`; the replacing-prompt run `bd448e0a`, baseline `2dec7297`).
**Cause:** the override does reach the model as the system message (the run snapshot holds it), but the long reviewer prompt and the task line outweigh a short block at the end. It is model behaviour, not a product bug.
**Do instead:** for a deliberately bad prompt, replace the whole system prompt (a 4-line "never report anything" prompt gave recall 0 and precision n/a on the first try), and write the prediction before the run. Also on this model: a hono diff of about 6 kB hit the 16 000-token answer limit at 180 s (`timeout`) in 2 of 4 runs, so build datasets with spare cases.

### 2026-12-25 — heuristic checks of an exported Actions workflow were bypassed three rounds in a row
**Where:** `server/src/modules/ci/domain/workflow-rules.ts:186` (`isForkGateOnly`), `server/src/modules/ci/domain/workflow-rules.ts:159` (`run_expressions`), `server/src/modules/ci/domain/workflow-rules.ts:214` (job-level `uses`)
**Symptom:** security review found bypasses of AC-17/AC-83 after each fix: `includes(gate)` passed `gate || true`; an `&&` split passed `(true && gate && true) == false`; a `github.*` field allowlist in `run:` passed `env: T: ${{ github.event...title }}` + `run: echo ${{ env.T }}`; job-level `uses:` and `${{` in `shell`/`defaults.run` were never looked at.
**Cause:** parsing GitHub expression grammar with string tricks, and denylisting contexts, always leaves a route around.
**Do instead:** deny by default: job `if` must equal `FORK_GATE_CONDITION` exactly (one optional `${{ }}` wrapper), any `${{` in `run:`, `shell` or `defaults.run` fails, any job-level `uses` fails. Keep the generated workflow (`domain/workflow.ts`) inside those rules.

## Codebase Patterns
<!-- Conventions and architecture decisions that are not obvious from the code. -->

### 2026-11-21 — README says LLM calls go "via OpenRouter", code has three providers
**Where:** `server/src/platform/container.ts` (`Container.llm`), `README.md:58` (`via OpenRouter`)
**Symptom:** `container.llm()` resolves `openai`, `anthropic` or `openrouter` by the agent's provider.
**Fix / status:** trust the code; the README sentence is a simplification.

### 2026-11-21 — `.gitignore` mentions a missing `agent-runner/`
**Where:** `.gitignore:5` (`!agent-runner/dist/`)
**Cause:** the CI runner package returns in milestone M6 (Export to CI).
**Fix / status:** expected.

### 2026-11-22 — PR-list SCORE and FINDINGS use different bases
**Where:** `server/src/modules/pulls/routes.ts` (`latestReviewByPr`), `server/src/modules/pulls/findings.ts:39` (`pickLatestRunPerAgent`)
**Symptom:** with two agents, the list's SCORE ring reflects one agent while FINDINGS sums both.
**Cause:** SCORE = the single newest `kind='review'` row for the PR; FINDINGS = the latest `status='done'` run of each agent, summed (product decision, `server/specs/m1-findings-column.md`). Runs link to findings only via `reviews.run_id` (no FK).
**Do instead:** do not "unify" one into the other without a spec change; to join run → findings use `reviews.run_id`, never `reviews.agent_id`/`created_at`.

### 2026-11-22 — PR list syncs on GET; `/poll` has no client caller; seed review has no run
**Where:** `server/src/modules/pulls/routes.ts:32` (`GET /repos/:id/pulls`), `server/src/modules/polling/routes.ts:20` (`/repos/:id/poll`), `server/src/db/seed.ts:137` (`insert(t.reviews)`)
**Symptom:** you look for the "import PRs" step and find only `POST /repos/:id/poll`. On a fresh seed, PR #482 shows score 61 but no cost and no findings.
**Cause:** `GET /repos/:id/pulls` upserts from GitHub and backfills stats on every read (the client refetches every 60 s). The seed inserts a `review` with no `agent_runs` row and no `run_id`, and cost and findings are built from runs.
**Do instead:** change PR sync in `pulls/routes.ts`, not `polling/`. Do not treat the seed's null cost/findings as a bug. Details: `server/docs/repo-and-pr-ingestion.md`, `server/docs/pr-list-aggregates.md`.

### 2026-11-22 — a `done` run can have no review (DELETE /reviews/:id)
**Where:** `server/src/modules/reviews/routes.ts:134` (`/reviews/:id`), `server/src/modules/pulls/routes.ts:171` (`innerJoin` reviews)
**Symptom:** after deleting a review, the PR list showed FINDINGS `0` instead of the agent's previous result (or «—»).
**Cause:** `DELETE /reviews/:id` removes the review and its findings but leaves the `agent_runs` row `done`; a "latest done run" picked from `agent_runs` alone selects the now-empty run.
**Do instead:** any run-based aggregate that reads review content must inner-join `reviews` on `reviews.run_id = agent_runs.id AND kind = 'review'` before picking the latest run. Cost stays run-based (the money was spent). Test: `server/test/pulls-findings.it.test.ts`.

### 2026-11-28 — clone dirs are shared by every workspace that adds the same repo
**Where:** `server/src/adapters/git/simple-git.ts:125` (`SimpleGitClient.clonePathFor`), `server/src/db/schema/repos.ts:22` (`repos_ws_fullname_uq`)
**Symptom:** deleting a repo's clone on `DELETE /repos/:id` would break the same repo in another workspace.
**Cause:** the clone path is `<cloneDir>/<owner>/<name>` with no workspace segment, while `repos` is unique only per `(workspace_id, full_name)`.
**Do instead:** before removing or rewriting a clone, check that no other `repos` row (any workspace) still has that `owner/name`.

### 2026-11-29 — a review of a PR whose base is not in the clone has an empty diff until the PR page was opened
**Where:** `server/src/modules/reviews/diff-loader.ts:12` (`loadDiff`), `server/src/modules/pulls/routes.ts:237` (`/pulls/:id`)
**Symptom:** a listed PR with a base such as `v5` has 0 rows in `pr_files`, so a run started before its page was opened would review nothing. unverified (2026-12-06): read from the code and the dev DB, not reproduced.
**Cause:** clones are shallow, `git diff base...head` fails or is empty, and the fallback rebuilds the diff from `pr_files`, which only `GET /pulls/:id` fills.
**Do instead:** open the PR page (or call `GET /pulls/:id`) and check the file list before running a review on such a PR.

### 2026-11-29 — a new LLM step in the review run makes integration suites use the developer's real keys
**Where:** `server/test/reviews.it.test.ts:119` (`appWith`), `server/test/skills.it.test.ts:95`, `server/src/adapters/secrets/local.ts:37` (`LocalSecretsProvider.get`)
**Symptom:** suites that override only `llm.openai` stay green while the intent step resolves `openrouter` with the key from `~/.devdigest/secrets.json` or the environment. unverified (2026-12-06): read from the code, not reproduced; both suites now override it.
**Cause:** an adapter without an override is built from real secrets, and the step swallows its own errors, so no test fails.
**Do instead:** every `buildApp` in a suite that starts a run passes `secrets: new MockSecretsProvider()` and `github: new MockGitHubClient()`.

### 2026-11-29 — `adapters/mocks.ts` must not import npm-dependent server files
**Where:** `server/src/adapters/mocks.ts:36` (`GitHubFileError` import), `.github/workflows/reviewer-core.yml:45` (`npm ci`)
**Symptom:** a value import from `github/octokit.js` would make reviewer-core tests need `octokit`, which its CI job does not install. unverified (2026-12-06): read from the workflow, not reproduced.
**Cause:** `reviewer-core/test/run.test.ts` imports the server mocks, and that job installs only `reviewer-core/`.
**Do instead:** put anything the mocks share with a real adapter in a dependency-free file, as `github/file-error.ts` does.

### 2026-11-29 — a run is `done` before its trace row is saved
**Where:** `server/src/modules/reviews/run-executor.ts:324` (`completeAgentRun`), `server/src/modules/reviews/run-executor.ts:370` (`saveRunTrace`), `server/test/intent.it.test.ts:579` (`vi.waitFor`)
**Symptom:** a test that reads `run_traces` right after `waitForPrRuns` found no row in one full integration run, then passed.
**Cause:** `runOneAgent` marks the run `done` first and writes the trace afterwards.
**Do instead:** wait for the `run_traces` row itself, not only for the run status.

### 2026-11-30 — a review without an agent disappears from "per agent" aggregates
**Where:** `server/src/db/schema/reviews.ts:19` (`reviews.agentId`), `server/src/db/seed.ts:137` (seed review), `server/src/modules/reviews/domain/latest-reviews.ts:7` (`pickLatestReviews`)
**Symptom:** the seeded PR showed no findings in Smart Diff, although its Findings tab did.
**Cause:** the seed review has no `agent_id`, and code that grouped by agent skipped it. `reviews.agent_id` has no foreign key, so a deleted agent's review keeps its id (unlike `agent_runs.agent_id`; read from the schema).
**Do instead:** group agent-less reviews explicitly (or reuse `pickLatestReviews`) and test with the seed shape.

### 2026-12-08 — `StructuredResult.attempts` counts re-asks, not HTTP requests
**Where:** `reviewer-core/src/llm/openrouter.ts:82` (`OpenRouterProvider`), `reviewer-core/src/llm/openrouter.ts:139` (`attempts`), `server/src/adapters/llm/openai.ts:56` (`withRetry`)
**Symptom:** a spec that bounds HTTP requests per model call ("≤ 3 requests", "exactly one call") cannot be checked through the existing `LLMProvider` adapters.
**Cause:** the OpenRouter SDK client retries on its own (`maxRetries: 2`) where the caller cannot see it, `attempts` counts only invalid-JSON re-asks, and `OpenAIProvider` wraps `withRetry` around the SDK's own retries (up to 12 requests); the SDK timeout also stops once headers arrive.
**Do instead:** for a bounded call build the SDK client with `maxRetries: 0` and a counting `fetch`, one whole-call abort timer, and count/verify at transport level (SPEC-02 plan, step 16).

### 2026-12-08 — repo sync moves `head_sha` without refreshing `pr_files`
**Where:** `server/src/modules/polling/routes.ts:42` (`headSha: pr.head_sha`)
**Symptom:** anything cached "per head SHA" from `pr_files` (e.g. the PR brief) can be stored under the new SHA while built from the old file list, so a SHA-only staleness check never fires.
**Cause:** the poll upsert updates the PR row; `pr_files` is refreshed only by `GET /pulls/:id`.
**Do instead:** store a fingerprint of the files used next to the SHA and treat a mismatch as stale (SPEC-02 plan, finding 1 of plan-review).

### 2026-12-17 — `agents.version` does not identify what the agent sends to the model
**Where:** `server/src/modules/agents/repository.ts:213` (`linkSkill`, `setSkills`), `server/src/modules/agents/helpers.ts:50` (`ConfigChangePatch`)
**Symptom:** two runs with the same agent version can use different prompts, and two versions can send the same prompt.
**Cause:** linking, unlinking or reordering skills and editing a skill body do not raise the version; renaming the agent does.
**Do instead:** to compare runs, store a hash of provider, model, system prompt, strategy and the rendered enabled skills next to the version (SPEC-03, "Prompt version").

### 2026-12-17 — `sliceDiff` matches the path as a substring
**Where:** `reviewer-core/src/review/reduce.ts:58` (`sliceDiff`)
**Symptom:** the slice for `a.ts` also contains `a.tsx`; for an unknown path it returns the whole diff.
**Cause:** the `diff --git` line is tested with `includes()`, and the fallback for a missing file is `diff.raw`.
**Do instead:** when exactly one file is needed (a frozen eval case), pick the section by exact parsed path and refuse when it is missing.

### 2026-12-17 — `parseUnifiedDiff` adds a phantom line when the diff ends with a newline
**Where:** `server/src/adapters/git/diff-parser.ts:72` (`parseUnifiedDiff`)
**Symptom:** the same last hunk covers lines `[1,2]` without a final newline and `[1,2,3]` with one, so grounding accepts a line that is not in the diff.
**Cause:** the empty string after the last `\n` falls into the context-line branch.
**Do instead:** drop one trailing newline before parsing when line sets are compared or stored (`ParsedDiffInspector.files` in `modules/evals` does it).

### 2026-12-17 — `parseUnifiedDiff` reads content lines as headers and needs `diff --git`
**Where:** `server/src/adapters/git/diff-parser.ts:39` (`line.startsWith('+++ ')`), `server/src/modules/evals/infrastructure/parsed-diff.inspector.ts` (`normalizePastedDiff`)
**Symptom:** two files pasted without `diff --git` become one; an added line `++ y` (printed `+++ y`) inside a hunk renames the file.
**Cause:** the parser starts a file only at `diff --git` and never counts the lines that the `@@` header announces.
**Do instead:** pass pasted text through `normalizePastedDiff` first (it inserts the headers and counts hunk lines). The rename by a `+++ y` content line is still open in the parser itself.

### 2026-12-17 — recovery in `buildApp` also runs in a process that never gets the port
**Where:** `server/src/app.ts:103` (`onListen` hook of the eval run recovery)
**Symptom:** a second `pnpm dev` died with EADDRINUSE and had already marked the live run of the first one `interrupted`.
**Cause:** `buildApp` runs before `listen`, and in every integration test.
**Do instead:** put recovery that closes live work in `onListen` and limit it to rows older than the process. `listen()` does not await that hook, and `inject` never fires it: tests must listen and use `vi.waitFor`.

### 2026-12-24 — `OctokitGitHubClient` passes an injected `fetch` to both Octokit instances, and the artifact zip bypasses Octokit
**Where:** `server/src/adapters/github/octokit.ts:47` (constructor, `request: { fetch }`), `server/src/adapters/github/octokit.ts:548` (`downloadArtifactZip`, `doFetch`)
**Symptom:** a fetch-double test of `commitFiles`, `openPullRequest` or `findOpenPr` called the real GitHub ("Bad credentials") when only `onceOctokit` got `opts.fetch`.
**Cause:** the write paths go through the retrying `this.octokit`. Octokit's own redirect following would also resend the token to the artifact storage host.
**Do instead:** keep `opts.fetch` on both instances. Download artifacts with raw fetch in two hops: `redirect: 'manual'` with the token, then the https `Location` with no auth and `redirect: 'error'`, with a streamed byte cap (`server/test/github-ci-adapter.test.ts`).

### 2026-12-25 — `loadDiffWithSource` never throws when the diff is missing
**Where:** `server/src/modules/reviews/diff-loader.ts:16` (`loadDiffWithSource`), `server/test/multi-agent-executor.it.test.ts` (AC-08)
**Symptom:** a "diff load fails, every run fails" test that makes the git client throw stays green for the wrong reason: the runs go on with an empty diff.
**Cause:** a clone error is caught and the loader falls back to `diffFromPrFiles`; with no `pr_files` that returns an empty diff, not an error.
**Do instead:** to make the diff load fail, make `repo.getPrFiles` itself throw (build `ReviewRunExecutor` directly over the test DB with such a repository); `buildApp` cannot reach that path.

### 2026-12-26 — `head.repo.fork == false` skips every PR in a repository that is itself a fork
**Where:** `server/src/modules/ci/domain/constants.ts:68` (`FORK_GATE_CONDITION`), `server/src/modules/ci/domain/workflow-rules.ts:186` (`isForkGateOnly`)
**Symptom:** the exported workflow's run on mshcherb/dev-digest (a fork of upstream) was `skipped` even for a same-repo PR.
**Cause:** in the `pull_request` payload `head.repo.fork` describes the head repository; when the repo itself is a fork it is `true` for its own branches too.
**Do instead:** gate on `github.event.pull_request.head.repo.full_name == github.repository`. The validator compares exact text, so generator, validator and spec AC-08 change together.

## Tool & Library Notes
<!-- Dependency and tooling quirks: name the package and version. -->

### 2026-11-21 — `server/package.json` skip-worktree is a per-developer convention
**Where:** `TESTING.md:84` (`server/package.json is skip-worktree`)
**Symptom:** `TESTING.md` says the file is `skip-worktree`, but `git ls-files -v` shows a normal `H` flag locally.
**Cause:** the flag is local git state, not committed.
**Fix / status:** CI calls `pnpm exec vitest run …` directly, so it does not depend on local scripts.

### 2026-11-28 — dependency-cruiser `exclude` silently disables rules on excluded targets
**Where:** `.claude/skills/onion-architecture/assets/dependency-cruiser.cjs:124` (`options.doNotFollow`)
**Symptom:** a rule forbidding `domain/` → `@devdigest/shared` (or → `drizzle-orm` types) never fired, although such imports existed.
**Cause:** modules matched by `options.exclude` (e.g. `^src/vendor/`, `\.d\.ts$`) are dropped from the graph, so no dependency points at them and `to:` rules cannot match.
**Do instead:** put such paths in `doNotFollow`, keep `exclude` for things nothing should depend on (`src/db/migrations`). Verify a new rule with a fixture import before trusting a green run.

### 2026-11-28 — `pnpm typecheck` does not type-check `server/test/**`
**Where:** `server/tsconfig.json:28` (`include: ["src/**/*.ts"]`)
**Symptom:** a test file with a type error passes `pnpm typecheck`; vitest (esbuild) runs it without type-checking too.
**Cause:** the server tsconfig includes only `src/`.
**Do instead:** when a change touches tests or test helpers, also run `pnpm exec tsc --noEmit -p tsconfig.json` with the test files added (e.g. a temporary `tsconfig.test.json` extending it with `"include": ["src", "test"]`), or rely on the tests actually executing the changed paths.

### 2026-11-29 — a route plugin with a second parameter is not a `FastifyPluginAsync`
**Where:** `server/src/modules/repos/index.ts:37` (`createReposModule` → `routes`)
**Symptom:** `app.register(reposRoutes)` fails to type-check (`TS2322 … not assignable to FastifyPluginAsync`) once the plugin is `(app, service) => …`.
**Cause:** Fastify passes plugin *options* as the second argument; a service parameter there is not options.
**Do instead:** keep `routes(app, deps)` a plain function and expose `routes: async (app: FastifyInstance) => routes(app, service)` from the module factory; register that in `src/composition.ts`.

### 2026-11-29 — `import type` cycles still fail `pnpm arch:check` (`no-circular`)
**Where:** `server/.dependency-cruiser.cjs:126` (`tsPreCompilationDeps`), `server/src/modules/reviews/runtime.ts:8` (`ReviewsRuntime`)
**Symptom:** a shared type exported from `reviews/service.ts` and imported by `run-executor.ts` (which `service.ts` imports) is a cycle for dependency-cruiser, although `tsc` accepts it and the JS has no import.
**Cause:** `tsPreCompilationDeps: true` makes type-only imports edges of the graph.
**Do instead:** put a type shared by two files that import each other in its own file (or in `application/ports.ts`), not in either of them.

### 2026-11-29 — `fflate` `unzipSync` trusts the size the zip declares
**Where:** `server/src/modules/skills/infrastructure/zip-archive.reader.ts:77` (`readEntry`)
**Symptom:** a size limit checked on the declared `originalSize` does not protect against a zip bomb, and a false size truncates the output silently.
**Cause:** fflate 0.8.3 `unzipSync` inflates into a buffer of the declared size.
**Do instead:** for untrusted archives use the streaming `Inflate` with small input chunks, count the real output and stop at the limit, as `readEntry` does.

### 2026-11-29 — `db:generate` does not clean data before a new unique index
**Where:** `server/src/db/migrations/0012_low_ronan.sql:3` (`DO $$` dedupe block), `server/test/skills-name-migration.it.test.ts`
**Symptom:** a generated `CREATE UNIQUE INDEX` fails to apply on any DB that already holds duplicates.
**Cause:** drizzle-kit emits only the schema change.
**Do instead:** hand-add the dedupe statement before the index in the new (not yet applied) SQL file, and test it by applying the earlier migrations, inserting duplicates, then applying the new one, as the test does.

### 2026-11-29 — a zod response schema drops unknown fields and 500s on a type mismatch
**Where:** `server/src/modules/agents/routes.ts:97` (`schema.response`)
**Symptom:** after adding `schema.response`, a field disappears from the JSON, or the route answers 500.
**Cause:** `fastify-type-provider-zod` `createSerializerCompiler` `safeParse`s the raw handler result.
**Do instead:** make the schema cover every field the client reads, use `z.date()` for a `Date` value, and assert the fields in an integration test.

### 2026-11-29 — the openai SDK `timeout` stops counting once response headers arrive
**Where:** `reviewer-core/src/llm/openrouter.ts:81` (`OpenRouterProvider` constructor, `timeout`)
**Symptom:** the 90 s limit does not bound a response whose headers came early and whose body is slow.
**Cause:** openai 4.104.0 `fetchWithTimeout` (`core.js`) clears the timer as soon as `fetch` resolves. This narrows the reviewer-core insight "`OpenRouterProvider` ignores the per-request `timeoutMs`", which says a long generation is cut at 90 s.
**Do instead:** do not rely on it as a total deadline; bound the answer with `maxTokens`, or pass an abort signal if a hard limit is needed.

### 2026-11-29 — type-checking `server/test` shows errors that predate your change
**Where:** `server/test/prompt-callers.test.ts:29`, `server/test/settings-test-connection.test.ts:4`, `server/test/repo-intel-facade-degraded.test.ts:112`
**Symptom:** with `"include": ["src", "test"]`, `tsc` fails in five files (also `adapters.test.ts`, `agents-versions.it.test.ts`).
**Cause:** tests are never type-checked (see "`pnpm typecheck` does not type-check `server/test/**`").
**Do instead:** read the output for the files you touched; zero errors overall is not the baseline.

### 2026-12-08 — `TiktokenTokenizer.count` is quadratic on one long run of non-space characters
**Where:** `server/src/adapters/tokenizer/index.ts:29` (`count`), `server/src/modules/brief/domain/fit-input.ts:123` (`boundedCount`)
**Symptom:** one `count` of 12 000 `a` or `~` took 8–10 s (3 000 took 0.5 s); a fitting loop that probes counts many times over author text would block the event loop for minutes.
**Cause:** js-tiktoken's BPE merge cost grows with the length of a single pre-tokenized piece, and a run without spaces is one piece.
**Do instead:** count author text through `boundedCount` (runs over 32 characters counted in slices; same result for normal text) and clip raw text to `cap × 8` characters before counting; a hostile 64 KB description now takes about 2 s in `brief-input.test.ts`.

### 2026-12-08 — a route-level `rateLimit` is only testable with `nodeEnv: 'production'`, and a 409 counts
**Where:** `server/src/app.ts:117` (`if (config.nodeEnv !== 'test')`), `server/test/brief.it.test.ts:586` (`AC-83`)
**Symptom:** `config: { rateLimit: { max: 5 } }` on a route never answered 429 in a suite.
**Cause:** `@fastify/rate-limit` is registered only outside `test`, and the limiter runs before the handler, so 409/422 answers use up the budget too.
**Do instead:** build the app with `config: { ...loadConfig(...), nodeEnv: 'production', logLevel: 'silent' }` for the rate-limit test only, and count every response (incl. errors) in the sequence.

### 2026-12-08 — the umbrella `octokit` retries and throttles unless both plugins are disabled
**Where:** `server/src/adapters/github/octokit.ts:41` (`retry`/`throttle` `enabled: false`), `server/src/adapters/github/octokit.ts:377` (`fetchIssueOnce`)
**Symptom:** a "one request, caller owns the deadline" GitHub call can turn into several requests on a 5xx or a 403/429 rate-limit answer.
**Cause:** `new Octokit()` from the `octokit` package bundles the retry and throttling plugins, on by default.
**Do instead:** build a dedicated instance with `retry: { enabled: false }, throttle: { enabled: false }`, pass `request: { signal }`, and prove it with a counting `request.fetch` (`server/test/github-issue-once.test.ts`).

### 2026-12-09 — OpenRouter `deepseek-v4-flash` spends a small output cap on reasoning
**Where:** `server/src/modules/brief/domain/constants.ts:41` (`isReasoningOptionalModel`), `server/src/modules/brief/infrastructure/sdk-brief-model.gateway.ts:212` (`reasoning: { effort: 'none' }`)
**Symptom:** every PR Brief generation with the default model ended `invalid_answer`: tokens out exactly 1 500, `finish_reason: length`, empty or cut JSON. Mocked tests never showed it.
**Cause:** the model reasons by default (`default_effort: high`); reasoning tokens count against `max_tokens`. `isReasoningModel` in `adapters/llm/openai.ts` only knows OpenAI ids. Sending `reasoning` to every model is not an option: `openai/gpt-4.1-mini` does not list it in `supported_parameters`, and with `provider.require_parameters: true` it would get no provider.
**Do instead:** for any tight output cap on OpenRouter, check `https://openrouter.ai/api/v1/models` (public) for `reasoning.mandatory` / `supported_efforts`, and add the model prefix to `REASONING_OPTIONAL_MODEL_PREFIXES` (or an equivalent per-feature list) so only those get `reasoning: { effort: 'none' }`.

### 2026-12-17 — an optional JSON body needs `.nullish()`, and an empty JSON request is Fastify's own 400
**Where:** `server/src/modules/evals/http/routes.ts:119` (`evalsRoutes`, `onRequest` hook)
**Symptom:** a POST without a body answers 422 with `Schema.optional()`; with `content-type: application/json` and zero bytes it answers 400 before validation.
**Cause:** Fastify 5 gives the validator `null` for an absent body, and its JSON parser rejects an empty one.
**Do instead:** declare `body: Schema.nullish()` and drop the content type in `onRequest` when `content-length` is `0`.

### 2026-12-17 — `MockGitClient.diff()` hides the stored-patches path
**Where:** `server/src/adapters/mocks.ts:361` (`MockGitClient.diff`), `server/test/helpers/evals-harness.ts:252` (`gitDiff`)
**Symptom:** a test that stores `pr_files` patches gets `diff_source: clone` and a diff of `src/config.ts`.
**Cause:** without the `diff` option the mock returns a fake non-empty diff, so the fallback to stored patches never runs.
**Do instead:** pass `new MockGitClient({ diff: '' })` when the test needs the stored patches.

### 2026-12-25 — a keyset cursor over `timestamptz` must carry the database text, not a JS `Date`
**Where:** `server/src/modules/ci/infrastructure/drizzle-ci-runs.read-model.ts:15` (`RAN_AT_KEY`), `server/src/modules/ci/domain/ci-run-cursor.ts:11` (`encodeCiRunCursor`)
**Symptom:** rows whose `ran_at` differ only in microseconds can be skipped or repeated at a page edge.
**Cause:** Postgres keeps microseconds; a JS `Date` truncates to milliseconds, so the cursor no longer equals the stored key.
**Do instead:** select the key as `to_char(col at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`, put that text in the cursor and compare against it in SQL.

### 2026-12-25 — capture Fastify (pino) log lines in vitest through `process.stdout.write`
**Where:** `server/test/multi-agent-start.it.test.ts:262` (NFR-07 spy)
**Symptom:** a test that asserts a log line sees nothing when it spies on `console` or `fs.writeSync`, and a substring match on the raw chunk misses because quotes are escaped.
**Cause:** under vitest pino writes each JSON line with `process.stdout.write`.
**Do instead:** `buildApp({ logLevel: 'info', ... })`, `vi.spyOn(process.stdout, 'write')`, split the chunks by line and `JSON.parse` each one before matching fields such as `multiRunId`.

### 2026-12-26 — the export commit needs Workflows RW on a fine-grained PAT, and the 403 hides which call failed
**Where:** `server/src/adapters/github/octokit.ts:324` (`commitFiles`, `createTree`), `server/src/modules/ci/infrastructure/github-export.gateway.ts:12` (`mapError`)
**Symptom:** Install answered "GitHub refused the export…" (400 `github_permission_missing`); with Contents RW + Pull requests RW the real answer was still `403 POST /git/trees` "Resource not accessible by personal access token".
**Cause:** the tree carries `.github/workflows/devdigest-review.yml` inline, and GitHub refuses any git-data write touching workflow files without the Workflows permission. `mapError` turns every 403/404/422 into the same message, so the failing call and status are not logged.
**Do instead:** give the studio PAT Workflows RW together with Contents RW and Pull requests RW (verified on mshcherb/dev-digest, stage G). To diagnose, log `err.status`, `err.request.method/url` and `err.response.data` (never headers) in `mapError` temporarily.

## Recurring Errors & Fixes
<!-- Error message or symptom → cause → exact fix. -->

### 2026-11-29 — server unit tests that call `buildApp` write to the dev database
**Where:** `server/src/app.ts:90` (`reapStaleRuns`), `server/test/routes-smoke.test.ts:15` (`buildApp`)
**Symptom:** a "hermetic" `pnpm exec vitest run --exclude '**/*.it.test.ts'` can mark running `agent_runs` in the dev DB as failed.
**Cause:** `buildApp` reaps stale runs on boot, and without a `db` override it connects to `DATABASE_URL` or the default dev Postgres.
**Do instead:** run server vitest with `DATABASE_URL=postgres://devdigest:devdigest@127.0.0.1:1/devdigest` when the dev DB must not change (an agent's trial run reported all 269 unit tests passing that way).

### 2026-11-29 — `pnpm arch:check` reports false errors when `node_modules` is a symlink
**Where:** `server/package.json:16` (`arch:check`), `server/.dependency-cruiser-known-violations.json`
**Symptom:** in a scratch copy with `server/node_modules` symlinked to the real folder, a clean tree gave 4 `legacy-routes-no-new-persistence` errors (exit 4); with a real copy of `node_modules` it gave 0 errors.
**Cause:** resolved paths become `../../…/node_modules/…`, so they no longer match the entries `--ignore-known` hides.
**Do instead:** in a copy used for layer checks, `cp -a server/node_modules` instead of linking it (about 250 MB).

### 2026-12-01 — a pattern that looks linear stalls the event loop on 64 KB of author text
**Where:** `server/src/modules/intent/domain/links.ts:54` (`FENCE`), `server/src/modules/intent/domain/links.ts:56` (`IMAGE`)
**Symptom:** 0.3-1.9 s of synchronous matching for `x+$` after a long run, repeated `![` or `<img `, and `~~~~…` followed by U+2028 (the last one was not in the review report).
**Cause:** a part that can run to the end of the text is retried from every position; `.` does not match U+2028, so `.*$` fails there and backtracks even on one line split by `\n`.
**Do instead:** time each pattern on 64 KB of its own opening repeated, with tails `a` and `\u2028`; stop a repeated part at the next opening (`(?:(?!!\[)[^\]\n])*`) or write a loop.

### 2026-12-06 — an invalid `:id` answers 422 `validation_error`, not 400
**Where:** `server/src/app.ts:144` (`validation_error` in `setErrorHandler`), `server/src/modules/_shared/schemas.ts` (`IdParams`), `server/test/blast.it.test.ts:216`
**Symptom:** a plan or AC that says "invalid id → 400" fails against any route using `IdParams`; the test gets 422.
**Cause:** the global error handler maps zod validation errors to `validation_error`, which `error-status.ts` serves as 422.
**Do instead:** check `http/error-status.ts` and `app.ts` before writing a status into an AC; do not change the global handler for one route.

### 2026-12-09 — NFR-03 "500 documents within 2 s" fails in the full `pnpm test` run, and its retry fails differently
**Where:** `server/test/project-context.it.test.ts:168` (`NFR-03: a cold list of 500 documents…`, `{ retry: 1 }`)
**Symptom:** full `pnpm test` (unit + all `*.it.test.ts` in parallel): `expected 2342 to be less than 2000`, then the retry fails with `duplicate key … repos_ws_fullname_uq` for `acme/perf`. Alone, the file passes 14/14.
**Cause:** CPU load from parallel Testcontainers suites pushes the cold list past 2 s; the retry re-inserts the same repo row the first attempt left behind, so `retry: 1` can never rescue it.
**Do instead:** treat it as a load flake, not a regression: rerun `pnpm exec vitest run test/project-context.it.test.ts` alone and record both outputs. A real fix makes the test's repo name unique per attempt (or deletes it in `finally`) so the retry works.

### 2026-12-17 — model text with NUL or a lone surrogate passes Zod and JSON, then `jsonb` rejects the insert
**Where:** `server/src/modules/evals/infrastructure/reviewer-core-case.engine.ts:161` (`clean`)
**Symptom:** one odd character in one finding title ended a whole eval run as `store_failed`.
**Cause:** `"\u0000"` and `"\ud83d"` are valid JSON strings and pass `z.string()`; Postgres `jsonb` accepts neither.
**Do instead:** pass every model string through `clean()` (drop NUL, `toWellFormed()`) before scoring and storing. `toWellFormed` needs a cast: the server `lib` is ES2022.

### 2026-12-17 — parallel `PUT /agents/:id` lost a row of `agent_versions`
**Where:** `server/src/modules/agents/repository.ts:142` (`update`)
**Symptom:** two edits at once both became version 2; the history showed one, the agent held the other, no error.
**Cause:** the version was read without a lock, and `onConflictDoNothing` on the snapshot hid the collision.
**Do instead:** read with `.for('update')` inside the transaction of the update. To prove it in a test, queue both writers behind `LOCK TABLE agents IN SHARE MODE` and wait for two `wait_event_type='Lock'` sessions in `pg_stat_activity` (`server/test/agents-update-version.it.test.ts`).

### 2026-12-24 — `drizzle(sql)` makes the raw postgres-js client return timestamptz as strings
**Where:** `server/node_modules/drizzle-orm/postgres-js/driver.js:17` (`construct`, `transparentParser`), `server/test/ci-merged-at-migration.it.test.ts:94` (`to_char`)
**Symptom:** in a migration it-test, a raw `` sql`SELECT merged_at ...` `` row gave `row.merged_at.toISOString is not a function` after `migrate(drizzle(sql), ...)` on the same client.
**Cause:** drizzle-orm 0.45 `construct` overwrites `client.options.parsers` for date/time OIDs (1184, 1114, 1082, …) with an identity parser, so every later raw query on that client returns strings, not `Date`.
**Do instead:** in raw-SQL assertions compare in SQL (`col = '...'::timestamptz AS same`, `to_char(col AT TIME ZONE 'UTC', ...)`), or read with a separate `postgres()` client that never went through `drizzle()`.

## Session Notes
<!-- Dated wrap-ups: what changed, what is left. 2–3 lines each. -->

## Open Questions
<!-- Unresolved issues. When one is answered, add a new entry in the right section that cites this title. -->

### 2026-11-21 — `server/docker-compose.yml` exposes Postgres on all interfaces
**Where:** `server/docker-compose.yml:13` (`postgres.ports`), `docker-compose.yml:13` (`postgres.ports`)
**Symptom:** the root `docker-compose.yml` binds `127.0.0.1:5432`, but `server/docker-compose.yml` binds `5432:5432` with the well-known password `devdigest/devdigest`.
**Cause:** the security backport (24a8bc4) hardened only the root compose file.
**Fix / status:** open. Either delete the server copy or bind it to loopback too. Use the root file.

### 2026-11-22 — cancelling a running review does not stop it (single-pass or map-reduce)
**Where:** `server/src/modules/reviews/service.ts:103` (`ReviewService.cancelRun`: `runBus.cancel` → `cancelRunIfRunning` → `runBus.complete`), `server/src/platform/sse.ts:79` (`RunBus.complete` → `cancelled.delete`), `server/src/modules/reviews/run-executor.ts:287` (`checkCancelled`), `reviewer-core/src/review/run.ts:168` (`checkCancelled`), `server/src/modules/reviews/repository/run.repo.ts:142` (`completeAgentRun`)
**Symptom:** unverified (2026-12-06), read from the code, not reproduced: a cancelled run keeps going and later shows `done`, with a review and findings.
**Cause:** `cancelRun` sets the cancel flag, awaits `cancelRunIfRunning`, then immediately calls `runBus.complete`, which deletes the flag. The runner reads the flag only synchronously at chunk checkpoints, so it sees it only if a checkpoint lands inside that one-UPDATE window. Every later checkpoint (all map-reduce chunks, the single-pass one if not yet reached) sees `false`. When the runner finishes, `completeAgentRun` (no `status = 'running'` guard) overwrites `cancelled` with `done`.
**Do instead:** open. Keep the flag until the runner exits (do not clear it in `complete`, or clear it from the executor's `finally`), and guard `completeAgentRun('done')` with `status = 'running'`. Documented in `server/docs/run-events-and-trace.md` (Pitfalls).

### 2026-11-29 — a conventions scan can fail once and the cause is only in the API log
**Where:** `server/src/modules/conventions/infrastructure/llm-convention.extractor.ts:96` (`LlmConventionExtractor.extract`, `maxTokens: 4000`)
**Symptom:** on `pmndrs/zustand` with `deepseek/deepseek-v4-flash`, 1 of 3 scans ended in `conventions_extraction_failed` after tens of seconds; the other two succeeded with the same input.
**Cause:** unknown (the log line was not read). Candidates: JSON truncated at `maxTokens`, the 90 s OpenRouter cut, or a schema miss with `maxRetries: 0`.
**Do instead:** open. Read the `conventions: extraction failed` log line first; raise `maxTokens` to 6000 only if it shows truncated JSON (`specs/m2-conventions.md`).

### 2026-12-01 — the intent evidence reader can mix two PR refreshes
**Where:** `server/src/modules/intent/infrastructure/drizzle-pull-evidence.reader.ts:11` (`DrizzlePullEvidenceReader.load`)
**Symptom:** unverified (2026-12-06), read from the code, not reproduced: the PR row and its commits and files may come from different refreshes.
**Cause:** `load` runs three separate statements; the atomic write (`replaceDetail`) only guarantees that each statement sees a whole refresh.
**Fix / status:** open. Read all three in one `repeatable read` transaction.
