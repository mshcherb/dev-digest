## Development Plan: Export to CI
Status: ready
Spec: specs/2026-12-23-export-to-ci/spec.md (SPEC-05)

### Precondition: contract follow-up PR (outside this branch)
Shared agreements item 3 freezes `vendor/shared` (both copies), `server/src/db/schema/**` and migrations in this
worktree. The user chose option (a) for three plan questions (2026-12-24), so one follow-up PR to `main`, agreed in
SPEC-04 and SPEC-05, must land first. **No step below edits these files.** Someone works from `main` (not from this
worktree), opens the PR, merges it, and then `feat/export-to-ci` is updated from `main` before group G4 starts
(the user or the main session does this; the implementer never switches branches or merges).

Contents of the follow-up PR:
1. `server/src/vendor/shared/adapters.ts` and `client/src/vendor/shared/adapters.ts` (byte-identical): `PullRequestState`
   gains `mergedAt: string | null` (ISO time from GitHub `merged_at`; null while unmerged).
2. `server/src/vendor/shared/contracts/eval-ci.ts` and the client copy (byte-identical):
   - `CiRun.pr_number` becomes `z.number().int().nullable()` (a run whose GitHub metadata lists no PR and whose artifact
     is missing or rejected; UI shows "—").
   - Comment fixes only: `CiFilesRequest` names `POST /agents/:id/ci-files` (today `.../export-ci/files`);
     `CiRefreshResult` names `POST /ci/refresh` (today `/ci/runs/refresh`) and states that `rejects[]` also lists runs
     skipped as "artifact expired".
3. `server/src/adapters/github/octokit.ts` `getPullRequestState`: return `mergedAt: res.data.merged_at ?? null`.
4. `server/src/adapters/mocks.ts` `getPullRequestState`: default `{ state: 'open', merged: false, mergedAt: null }`;
   a `prStates` entry may carry `mergedAt`.
5. `server/src/db/schema/ci.ts`: `ciInstallations.mergedAt: timestamp('merged_at', { withTimezone: true })`, nullable,
   no default, no index (a handful of rows per workspace). Skill `postgresql-table-design`.
6. Migration, generated on `main` with `pnpm db:generate --name ci_installation_merged_at`:
   `server/src/db/migrations/0020_ci_installation_merged_at.sql` with exactly
   `ALTER TABLE "ci_installations" ADD COLUMN "merged_at" timestamp with time zone;`, plus
   `meta/0020_snapshot.json` and the `meta/_journal.json` entry. No backfill (no production rows use the CI columns yet).
   **The number 0020 is provisional**: coordinate with SPEC-04 so that each feature merges onto a unique next number.
7. Tests: `server/test/github-ci-adapter.test.ts` gets a case "AC-50: getPullRequestState maps merged_at"; `server/test/ci-contracts.test.ts`
   gets "AC-45: CiRun accepts pr_number null"; `server/test/ci-ingest-migration.it.test.ts` asserts the new column;
   `server/test/shared-evals-copies.test.ts` stays green (both files are already in `COPIES`).
8. Spec text edits (by `spec-creator`, SPEC-05; mirror the Shared agreements lines in SPEC-04):
   - AC-50: "... merged most recently before the run started, using the installation's stored merge time
     (`ci_installations.merged_at`, taken from the export PR's `merged_at` when a refresh sees it merged) ...".
   - AC-45 and AC-37: "the stored PR number is null when the run lists no PR and no accepted artifact gives one".
   - AC-49 / AC-51: "an expired artifact counts under `skipped` and is listed in `rejects[]` with reason
     'artifact expired'".
   - Module interactions → Contracts: `PullRequestState.mergedAt`; `CiRun.pr_number` nullable. Tables:
     `ci_installations.merged_at` (migration 0020, provisional number). Routes: the two comment fixes.
   - Shared agreements item 3: record this agreed follow-up PR (contents above) as the one allowed change after the
     foundations PR.
9. Checks on that PR: `server/` `pnpm typecheck`, unit run, `pnpm exec vitest run test/ci-ingest-migration.it.test.ts`,
   `pnpm verify:l06`; `client/` `pnpm typecheck`, `pnpm test`; `reviewer-core/` `npm test` (imports the server mocks);
   `agent-runner/` `pnpm typecheck`.

Groups that need the precondition: **G4, G5, G7, G8**. Groups that can start before it: **G1, G2, G3, G6**.

### Acceptance criteria (from the spec)
- AC-01: manifest file with snapshot fields, validated by `AgentManifest`
- AC-02: slug derivation
- AC-03: one skill file per linked skill, distinct names
- AC-04: empty `memory.jsonl` with Preview note
- AC-05: bundled runner build output under `.devdigest/runner/`
- AC-90: missing runner build → 409 `ci_runner_bundle_missing`
- AC-06: non-OpenRouter provider refused
- AC-07: workflow name, `pull_request` types, permissions
- AC-08: fork guard, forbidden triggers absent
- AC-09: actions pinned by full SHA
- AC-10: runner and config from the base commit
- AC-91: base without runner → notice, skip
- AC-11: secret and env wiring, `if: always()` upload
- AC-12: job id/name, timeout, concurrency
- AC-83: no event expression inside `run:`
- AC-13: "Export to CI" modal and stepper
- AC-14: one GitHub Actions card, repo picker
- AC-92: no repository → empty Target state
- AC-15: replacement notice and confirm gate
- AC-16: Preview file tree, editable workflow only
- AC-93: Preview error with Retry
- AC-17: workflow rules in UI and server (422 `ci_workflow_invalid`)
- AC-18: Configure triggers, post mode, note
- AC-19: warning before regenerating edited workflow
- AC-100: cancel keeps option and edits
- AC-20: one commit on `devdigest/ci`, PR to default branch
- AC-21: existing open PR → new commit, same PR
- AC-96: branch without PR → reset to base, new PR
- AC-22: installation row with all fields
- AC-23: success state text, no secret UI
- AC-24: zip download, no installation, no GitHub write
- AC-25: GitHub refusal → 400 `github_permission_missing`
- AC-26: token missing / unreachable → no installation, Retry
- AC-97: commit ok, PR failed → installation `failed`, retry
- AC-27: replacement removes the other manifest; other installation `replaced` on merge
- AC-28: succeeded artifact v2 fields
- AC-29: failure artifact, exit 1
- AC-81: never `APPROVE`
- AC-82: post failure → `post_error`, exit unchanged
- AC-85: CI always single-pass
- AC-89: missing key → no model call, failure
- AC-30: no secrets in artifact, log, post
- AC-31: deterministic gate and exit code
- AC-32: findings cap 100 and text caps
- AC-33: `.devdigest/` and workflow left out of the review, notice
- AC-34: zero or several manifests → failure naming the count
- AC-35: refresh scope, newest 30, dedupe, 20 downloads
- AC-36: acceptance rules
- AC-103: PR number must be in the run's PR list
- AC-37: rejected run stored failed, not downloaded again
- AC-38: digest compare
- AC-101: no digest → accepted, log line
- AC-39: zip and JSON size caps, no token on redirect
- AC-87: exactly one entry `devdigest-result.json`
- AC-40: stored CI agent run fields
- AC-88: job URL only from run metadata, github.com only
- AC-41: review and findings for imported PRs
- AC-94: non-imported PR → counts only
- AC-42: NUL and lone surrogates dropped
- AC-43: CI trace document
- AC-44: one row per (workspace, repo id, run id, attempt)
- AC-45: failure without artifact → failed row
- AC-86: seen records
- AC-84: runs listing 404 → no runs, no error
- AC-46: queued or in-progress runs ignored
- AC-47: export PR state sync
- AC-48: per-repo errors, others continue
- AC-49: expired artifact
- AC-50: link to the installation merged most recently before the run
- AC-51: refresh response shape
- AC-102: concurrent refresh joins the running one
- AC-52: sidebar AUTOMATION → CI Runs
- AC-53: CI Runs columns
- AC-54: derived status and labels
- AC-55: filters, `?agent=`
- AC-56: Refresh button state
- AC-95: auto-refresh every 60 s
- AC-57: per-repo refresh notices
- AC-58: loading skeleton
- AC-98: first-load error with Retry
- AC-99: empty state
- AC-59: run details
- AC-60: Job link target and rel
- AC-61: Trace action (drawer after A merged, details before)
- AC-62: hostile text rendered as text
- AC-63: PR cell link target
- AC-64: CI tab, `?tab=ci`
- AC-65: CI deployment rows and badge
- AC-66: CI tab empty state
- AC-67: Fail CI on
- AC-68: exported fail-on differs notice
- AC-104: fail-on change leaves installations unchanged
- AC-69: export history and last 10 CI runs
- AC-70: Update CI config prefill
- AC-71: CI tab loading state
- AC-105: CI tab error with Retry
- AC-72: demo: review posted on test PR
- AC-73: demo: red required check
- AC-74: demo: no secrets in log and artifact
- AC-75: demo: CI Runs row matches the Actions run
- AC-76: demo: ruleset disabled afterwards
- AC-77: workspace scoping, 404 for foreign ids
- AC-78: Back keeps state
- AC-106: closing the wizard writes nothing
- AC-79: diff over 100 000 input tokens → failure, no call
- AC-80: 50 rows, Load more
- AC-107: Load more appends next 50
- NFR-01 … NFR-10 (model calls, CI token budget, refresh call budget, size caps, refresh interval, latency, secrets,
  log lines, install write budget, job limits)

### Scope
In: the `ci` module wiring in `server/src/modules/ci/**` (validator, export, install, zip, ingest, read model, routes),
one `ci` entry in `server/src/composition.ts`, five error codes, a read-only repos facade method, GitHub mock
failure options, `agent-runner/**` (artifact v2, failure path, caps, redaction, notice), client Export Wizard, agent
CI tab, CI Runs route, `lib/hooks/ci.ts`, messages, nav AUTOMATION group, one server doc with the demo checklist.
Out of scope: everything in the Precondition section (done on `main`); `server/src/modules/reviews/**`, the
multi-run service, the PR page and feed; `reviewer-core/**`; `e2e/**`; `scripts/**`; CircleCI/Jenkins/CLI targets;
live GitHub calls or paid LLM runs (stage G); re-verifying the pinned action SHAs against release tags (named as
not done, see Risks); `GET /runs/:id/trace` workspace scoping (owned by SPEC-04, see Risks).

### Context used
- `specs/2026-12-23-export-to-ci/spec.md` — every AC, NFR, edge case, owned-file lists, Shared agreements.
- Root `CLAUDE.md`, `server/CLAUDE.md`, `client/CLAUDE.md`, `agent-runner/CLAUDE.md`, `reviewer-core/CLAUDE.md` —
  commands, onion rules, contract-copy rule, runner invariants (grounding, `assemblePrompt`, deterministic gate).
- `docs/adr/0001` / `0002` via the `onion-architecture` and `frontend-architecture` skills — ring placement, client
  import direction.
- `server/src/modules/ci/domain/{constants,slug,helpers,manifest,workflow,types}.ts`, `infrastructure/manifest-yaml.ts`,
  `server/test/ci-*.test.ts` — the ported pure files; `ci-workflow.test.ts` already covers AC-07 … AC-12, AC-83, AC-91.
- `server/src/adapters/github/{octokit,commit-guard}.ts`, `server/src/adapters/mocks.ts`,
  `server/test/github-ci-adapter.test.ts` — adapter methods, reset guard (`devdigest/` prefix, ≠ base), two-hop
  download without token; the mock has no failure injection and no per-repo runs yet.
- `server/src/vendor/shared/contracts/eval-ci.ts`, `trace.ts`, `observability.ts` (`FindingAttribution`), `adapters.ts`.
- `server/src/db/schema/{ci,runs,reviews,agents}.ts`, `0019_ci_ingest.sql` — `ci_installations` has **no
  `workspace_id`** (scope through `agents.workspace_id`); `agent_runs_ci_run_uq`; `reviews.pr_id` not null.
- `server/src/composition.ts`, `server/src/app.ts` (`ModuleOverrides` via `buildApp({ overrides })`),
  `server/src/modules/{agents,skills,repos}/index.ts` (facades; `RepoRepository.findByFullName` exists, facade lacks it),
  `server/src/modules/evals/http/routes.ts:63` (workspace from `getContext`).
- `agent-runner/src/{index,run,artifact,context,manifest,diff,github}.ts` — runner hard-fails without artifact today;
  `github.ts` already turns `APPROVE` into `COMMENT`; `agent-runner/.gitignore` already ignores `dist/`.
- `reviewer-core/src/review/run.ts`, `llm/openrouter.ts` — no `maxTokens` passthrough; SDK `maxRetries` default 2.
- `client/src/lib/api.ts` (JSON only), `client/src/test/render.tsx`, `client/src/vendor/ui/nav.ts`,
  `client/src/app/agents/_components/AgentEditor/{AgentEditor.tsx,constants.ts}`, `client/messages/en/shell.json`
  (`nav.ci-runs` exists), `client/src/components/app-shell/helpers.ts:38` (maps `/ci-runs`), `vendor/ui`
  `ExportWizardSteps`, `LiveLogStream`, `AutoTriggerStatus`.
- `server/insights.md`: "server unit tests that call `buildApp` write to the dev database"; "`fflate` `unzipSync`
  trusts the size the zip declares"; "a zod response schema drops unknown fields and 500s on a type mismatch";
  "model text with NUL or a lone surrogate … `jsonb` rejects the insert"; "`OctokitGitHubClient` passes an injected
  `fetch` … artifact zip bypasses Octokit"; "the umbrella `octokit` retries and throttles …"; "`adapters/mocks.ts`
  must not import npm-dependent server files"; "parallel `PUT /agents/:id` lost a row of `agent_versions`";
  "Drizzle errors carry the statement parameters" (Gotcha); "`pnpm typecheck` does not type-check `server/test/**`";
  "a route plugin with a second parameter is not a `FastifyPluginAsync`"; "`import type` cycles still fail
  `pnpm arch:check`"; "an optional JSON body needs `.nullish()`"; "NFR-03 '500 documents' load flake is fixed"
  (fastest of 3 attempts); "OpenRouter `deepseek-v4-flash` spends a small output cap on reasoning".
- `client/insights.md`: "`src/test/render.tsx` lists message namespaces explicitly"; "`mockApi` routes match the URL
  path only"; "a value import from `@devdigest/shared` breaks Next"; "no `@testing-library/user-event`";
  "`Modal` listens for keys on `document`"; "a dialog rendered after an early `return` is lost when a refetch changes
  that branch"; "touched `vendor/shared` contract files are now synced and guarded byte for byte".
- `agent-runner/insights/INSIGHTS.md`: ncc inlines aliases into one file; `reviewer-core/node_modules` needed for
  typecheck; narrow `RunCiResult` on `artifact === null`; the post_as gap (closed by `DEVDIGEST_POST_AS`).
- Root `insights.md`: "test-writer and doc-writer cannot write into a new package" (agent-runner tests go to the
  implementer); "test-writer cannot link `node_modules` into a scratch copy".

### Constraints
- Rings: domain imports only `domain/` + `kernel/`; application gets named ports, never `Container`; Drizzle only in
  `infrastructure/`; handlers call one use case and declare `response` schemas — `onion-architecture`.
- Cross-module reads only through facades wired in `composition.ts` / module `index.ts` — `server/CLAUDE.md`.
- Every query scoped by `workspaceId`; `ci_installations` scoped by joining `agents` — `server/CLAUDE.md`, AC-77.
- Errors carry a code only; new codes need `error-status.ts` entries — `server/CLAUDE.md`.
- No change to `vendor/shared` (both), `db/schema/**`, migrations, `reviewer-core/**`, `reviews/**`, `e2e/**`,
  `scripts/**` — spec "Feature B must not change", Shared agreements item 3.
- No new dependencies (no `package.json` or lock change): zip via `fflate` (server has it), YAML via `yaml`
  (server, runner) — caller constraint.
- Workflow validation runs only on the server; the client has no YAML library — derived from the no-dependency rule.
- Tests never touch the dev DB: server vitest with `DATABASE_URL=postgres://devdigest:devdigest@127.0.0.1:1/devdigest`;
  DB tests are `*.it.test.ts` (Testcontainers); no e2e — `server/insights.md`, `server/CLAUDE.md`, spec Non-goals.
- Client talks to the API only through `lib/hooks/*` on `apiFetch`; strings in `messages/en`; `import type` only from
  `@devdigest/shared` — `client/CLAUDE.md`, `client/insights.md`.
- Runner: keep `reviewPullRequest` (grounding, `assemblePrompt`), deterministic gate, env-only secrets, never log
  secrets — `agent-runner/CLAUDE.md`.
- The implementer does not commit, push, switch branches or merge; `/run-plan` commits per group.
- Paid LLM runs only in stage G with `deepseek/deepseek-v4-flash`, budget $2 total; none planned here — caller.

### Affected modules and contracts
- `server/src/modules/ci/` — new rings: `domain/` (workflow rules, installation rules, ingest rules, text cleaning,
  run status), `application/` (ports, GenerateCiFiles, ExportCi, ListInstallations, RefreshCiRuns, ListCiRuns,
  GetCiRun), `infrastructure/` (YAML parse, runner bundle reader, zip writer, artifact zip reader, GitHub export
  gateway, Drizzle installation repository, CI run store, trace mapper, CI runs read model), `http/`, `index.ts`.
- Routes (all new, workspace-scoped): `POST /agents/:id/ci-files`, `POST /agents/:id/export-ci` (JSON or zip),
  `GET /agents/:id/ci-installations`, `GET /ci/installations?repo=owner/name` (plan addition, existing
  `CiInstallation[]` contract, needed by AC-15), `POST /ci/refresh`, `GET /ci/runs`, `GET /ci/runs/:id`.
- `server/src/kernel/errors.ts`, `server/src/http/error-status.ts` — `ci_runner_bundle_missing` 409,
  `ci_provider_unsupported` 400, `ci_workflow_invalid` 422, `ci_target_unsupported` 400, `github_permission_missing` 400.
- `server/src/modules/repos/index.ts` — read-only facade method `findByFullName`.
- `server/src/adapters/mocks.ts` — failure injection, open PRs per branch, per-repo runs and repository info, write log.
- `server/src/composition.ts` — one `ci` entry plus `ModuleOverrides.ci` (`runnerDir`, `clock`, `logger`).
- Tables written (frozen schema): `ci_installations` (incl. `merged_at` after the precondition), `agent_runs`
  (`source='ci'`), `run_traces`, `reviews`, `findings`, `ci_seen_runs`. Read: `agents`, `pull_requests`, `repos`.
- `agent-runner/src/` — artifact v2, CI identity, redaction, LLM guard, failure path, notice.
- `client/src/lib/api.ts` — one additive function `apiFetchBlob` (zip download; see Risks: not in the owned list).
- `client/src/lib/hooks/ci.ts`, `client/src/app/ci-runs/**`, `.../AgentEditor/_components/{CiTab,ExportWizard}/**`,
  `.../AgentEditor/{AgentEditor.tsx,constants.ts}`, `client/messages/en/{ci,agents,shell}.json`,
  `client/src/vendor/ui/nav.ts`, `client/src/test/render.tsx`.

### Steps

#### G1 — server groundwork (before the precondition)
1. Add the five error codes to `ErrorCode` and `ERROR_STATUS` with the statuses of the spec's owned-files list.
   covers: AC-90, AC-06, AC-17, AC-25, AC-14
   files: `server/src/kernel/errors.ts` (existing), `server/src/http/error-status.ts` (existing),
   `server/test/ci-error-codes.test.ts` (new)
   skills: onion-architecture
   insights: server/insights.md — "an invalid `:id` answers 422 `validation_error`, not 400"
   verify: `DATABASE_URL=postgres://devdigest:devdigest@127.0.0.1:1/devdigest pnpm exec vitest run test/ci-error-codes.test.ts` → each code maps to 409/400/422/400/400
   depends on: none
2. Workflow validator. `domain/workflow-rules.ts` (pure): takes the parsed document (plain object) and the raw text and
   returns every broken rule as `{ id, message }`. There is one rule per item of AC-17: `yaml_parse`, `forbidden_trigger`
   (AC-08 list), `permissions` (only `contents: read`, `pull-requests: write`, `actions: read`; no `write-all`/`read-all`
   string), `fork_guard` (job `if` keeps `FORK_GATE_CONDITION`), `pinned_actions` (every `uses:` is
   `owner/repo@<40 hex>`; local `./` actions also refused), `secrets` (no `secrets.*` other than
   `OPENROUTER_API_KEY`, no `secrets: inherit` at any level), `base_config_restore` (a step with id `trusted-config`
   whose script runs `git checkout "$BASE_SHA" -- .devdigest` and comes before the step that runs `RUNNER_RUN_COMMAND`),
   `upload_always` (the `actions/upload-artifact` step has `if: always()`), `timeout` (`timeout-minutes` ≤ 10 on the
   job), `concurrency` (group per PR number plus `cancel-in-progress: true`), `self_hosted` (no `self-hosted` in any
   `runs-on`), `run_expressions` (no `${{ … }}` with `github.event.*`, `github.head_ref`, `inputs.*` inside any `run:`).
   `infrastructure/workflow-yaml.ts` parses with `yaml` (`parseDocument`, `uniqueKeys` on, aliases limited), maps
   parse errors to `yaml_parse`, and calls the domain rules. A failing check throws
   `AppError('ci_workflow_invalid', <rules joined>, { rules: [{ id, message }] })`.
   covers: AC-07, AC-17, AC-83, AC-08, AC-09, AC-10, AC-11, AC-12, NFR-10
   files: `server/src/modules/ci/domain/workflow-rules.ts` (new), `server/src/modules/ci/infrastructure/workflow-yaml.ts`
   (new), `server/test/ci-workflow-rules.test.ts` (new)
   skills: onion-architecture, zod, typescript-expert
   insights: none
   verify: `DATABASE_URL=… pnpm exec vitest run test/ci-workflow-rules.test.ts` → one failing case per rule (EC-10
   list: `pull_request_target`, `write-all`, tag pin, other secret, `secrets: inherit`, `self-hosted`,
   `${{ github.event.pull_request.title }}` in `run:`, missing guard/restore/`always()`/timeout/concurrency, bad YAML);
   generated workflow for all 7 trigger subsets × 3 post modes passes
   depends on: 1
3. Extend `MockGitHubClient` for B's calls only, staying dependency-free:
   - `failures?: Partial<Record<'getRepository' | 'commitFiles' | 'openPullRequest' | 'findOpenPr' | 'listCompletedWorkflowRuns' | 'listRunArtifacts' | 'downloadArtifactZip' | 'getPullRequestState', (repo: string) => Error | undefined>>`;
   - `openPrs?: Record<string /* branch */, { url: string; number: number }>` (pre-existing open PR, AC-21);
   - `repositories?: Record<string /* owner/name */, RepoInfo>`;
   - `workflowRunsByRepo?: Record<string /* owner/name */, Record<string /* file */, WorkflowRun[]>>`, falling back to
     `workflowRuns`;
   - `writes: { method; repo }[]`, recording every write method.
   Existing behaviour stays the default.
   covers: AC-21, AC-25, AC-26, AC-97, AC-48, AC-84, NFR-03, NFR-09
   files: `server/src/adapters/mocks.ts` (existing), `server/test/github-mock-ci.test.ts` (new)
   skills: typescript-expert
   insights: server/insights.md — "`adapters/mocks.ts` must not import npm-dependent server files"
   verify: `DATABASE_URL=… pnpm exec vitest run test/github-mock-ci.test.ts` → failure injection, open PR, per-repo
   runs; then in `reviewer-core/` `npx vitest run test/run.test.ts` → green (it imports the mocks)
   depends on: none
4. Add `findByFullName(workspaceId, fullName): Promise<(RepoCheckout & { id: string }) | null>` to `ReposFacade`, backed by
   the existing `RepoRepository.findByFullName`.
   covers: AC-14, AC-20, AC-77
   files: `server/src/modules/repos/index.ts` (existing)
   skills: onion-architecture
   insights: none
   verify: `pnpm typecheck` → 0 errors (behaviour proven in step 11's integration test)
   depends on: none

#### G2 — export and install (before the precondition)
5. Application ports and installation rules.
   - `application/ports.ts`:
     - `AgentSource.get(workspaceId, agentId)` returns `{ id, name, version, provider, model, system_prompt, strategy, ci_fail_on }`, or null.
     - `SkillSource.promptSkills(workspaceId, agentId)`.
     - `RepoLookup.byFullName`.
     - `RunnerBundle.list()` returns `{ path, sizeBytes, contents }[]`.
     - `ArchiveWriter.zip(files)`.
     - `GitHubExport`: `repoInfo`, `findOpenPr`, `commit`, `openPr`.
     - `InstallationRepository`: every method takes `workspaceId` first.
     - `Clock`, `Logger` (from `kernel/ports.ts` where they exist).
   - `domain/installation.ts` (pure):
     - `nextWorkflowVersion(existingVersions)`.
     - `conflictingInstallations(installs, agentId)`: other agents, status `pr_open | merged` (AC-15).
     - `manifestPathsToDelete(installs, newSlug)`: every other stored slug's `.devdigest/agents/<slug>.yaml` (AC-27).
     - `installationsToReplace(installs, mergedAgentId)`: other agents' `merged` rows, used later by G4.
     - The domain status type `pr_open | merged | closed | failed | replaced`.
   covers: AC-15, AC-22, AC-27
   files: `server/src/modules/ci/application/ports.ts` (new), `server/src/modules/ci/domain/installation.ts` (new),
   `server/test/ci-installation-rules.test.ts` (new)
   skills: onion-architecture, typescript-expert
   insights: server/insights.md — "`import type` cycles still fail `pnpm arch:check`"
   verify: `DATABASE_URL=… pnpm exec vitest run test/ci-installation-rules.test.ts` → version 1 then max+1; other
   agent detected; one manifest left after deletes
   depends on: 1
6. Runner bundle reader. `infrastructure/fs-runner-bundle.ts`: walks the given directory with `node:fs` (regular files
   only, no symlink follow, paths relative and POSIX-joined under `.devdigest/runner/`), reads UTF-8 contents. A
   missing directory or missing `index.js` throws `AppError('ci_runner_bundle_missing', 'Runner bundle not built: run
   \`pnpm build\` in agent-runner')`. The directory comes from the module factory (step 11).
   covers: AC-05, AC-90
   files: `server/src/modules/ci/infrastructure/fs-runner-bundle.ts` (new), `server/test/ci-runner-bundle.test.ts` (new)
   skills: onion-architecture
   insights: none
   verify: `DATABASE_URL=… pnpm exec vitest run test/ci-runner-bundle.test.ts` → tmp dir with `index.js` listed with
   sizes; empty or missing dir → the exact code and message
   depends on: 5
7. `GenerateCiFiles` use case (Preview):
   - Load the agent (`NotFoundError` when absent or in another workspace). Refuse a non-`openrouter` provider with
     `ci_provider_unsupported`.
   - Slug via `slugify`. Skills come from `SkillSource` (linked and enabled, in prompt order, see Risks), with
     `disambiguateSlug` per skill and file `.devdigest/skills/<slug>.md` holding the skill body.
   - Manifest via `buildAgentManifestFields` and `serializeAgentManifestYaml` (version = the agent version, strategy
     `single-pass`). Add an empty `.devdigest/memory.jsonl`.
   - The workflow is `buildGhaWorkflowFile({ triggers, postAs })`, or `workflow_override` once it has passed step 2's
     validator, before anything is returned (security item 2).
   - Runner files come from `RunnerBundle`.
   - Returns `{ files, runnerFiles }`, where `files` are non-runner and editable only for the workflow.
   covers: AC-01, AC-02, AC-03, AC-04, AC-05, AC-06, AC-17, AC-18, AC-85, NFR-01
   files: `server/src/modules/ci/application/generate-files.ts` (new), `server/test/ci-generate-files.test.ts` (new)
   skills: onion-architecture, zod
   insights: server/insights.md — "`agents.version` does not identify what the agent sends to the model"
   verify: `DATABASE_URL=… pnpm exec vitest run test/ci-generate-files.test.ts` → AC-02 examples; "Auth"/"auth!" give two
   files and two manifest slugs; manifest YAML parsed with `yaml` passes `AgentManifest` with the same values; missing
   `version`/`slug` fails; `openai` agent refused; override with a broken rule throws `ci_workflow_invalid`
   depends on: 2, 5, 6
8. Zip writer and GitHub export gateway.
   - `infrastructure/fflate-zip.writer.ts` uses `zipSync` from `fflate`, with fixed entry order and fixed mtime so
     output is deterministic.
   - `infrastructure/github-export.gateway.ts` implements `GitHubExport` over the container's `GitHubClient`:
     - `repoInfo` is `getRepository`.
     - `commit` calls `commitFiles` with `branch` always the constant `CI_BRANCH` and `base` always the default branch
       from `repoInfo`, never from input. `resetToBase` is set only when the caller says no open PR exists (the
       adapter guard still applies; security item 1).
     - `openPr`: title "Add DevDigest CI review", base the default branch.
     - Error mapping: an error with `status` 403/404/422 becomes
       `AppError('github_permission_missing', 'GitHub refused the export. The fine-grained PAT needs: Contents read and write, Pull requests read and write, Workflows read and write, Metadata read')`.
       A missing token or network error keeps its current code (`github_unavailable` or `external_service_error`).
   covers: AC-20, AC-21, AC-24, AC-25, AC-26, AC-96, NFR-09
   files: `server/src/modules/ci/infrastructure/fflate-zip.writer.ts` (new),
   `server/src/modules/ci/infrastructure/github-export.gateway.ts` (new), `server/test/ci-export-gateway.test.ts` (new),
   `server/test/github-ci-adapter.test.ts` (existing: add "NFR-09: one commit of N files makes at most N+4
   content-writing requests" with the counting fetch)
   skills: onion-architecture
   insights: server/insights.md — "`OctokitGitHubClient` passes an injected `fetch` to both Octokit instances…"
   verify: `DATABASE_URL=… pnpm exec vitest run test/ci-export-gateway.test.ts test/github-ci-adapter.test.ts` → 403/404/422
   mapped with the PAT message; branch is `devdigest/ci` even if a caller passes something else; zip round-trips with
   `unzipSync`; write count ≤ N+4
   depends on: 3, 5
9. Drizzle installation repository and mapper:
   - `create` and `nextVersion` run in one transaction under `pg_advisory_xact_lock(hashtext(workspaceId || repoGithubId))`,
     so parallel exports cannot reuse a version.
   - Reads: `listByAgent` (newest first), `listByRepo` (workspace via `agents` join), `getById`.
   - Writes: `markFailed`.
   - Every query joins `agents` on `agents.workspace_id = workspaceId`.
   - Rows map to the domain type. `triggers` jsonb is read through a guard.
   covers: AC-22, AC-77, AC-97, AC-104, AC-65, AC-69
   files: `server/src/modules/ci/infrastructure/drizzle-installation.repository.ts` (new),
   `server/src/modules/ci/infrastructure/installation.mapper.ts` (new), `server/test/ci-installations.it.test.ts` (new)
   skills: onion-architecture, drizzle-orm-patterns
   insights: server/insights.md — "parallel `PUT /agents/:id` lost a row of `agent_versions`"; "overlap two writers that
   meet on a unique index with a table lock"
   verify: `DATABASE_URL=… pnpm exec vitest run test/ci-installations.it.test.ts` (Docker; repository only provable on
   Postgres) → versions 1, 2; two overlapping creates give 1 and 2; other workspace sees nothing
   depends on: 5
10. `ExportCi` use case. For `action: 'zip'`: `GenerateCiFiles` → `ArchiveWriter` → bytes, no repository or GitHub write
    (AC-24). For `open_pr`:
    - Refuse a `base` that differs from the default branch (`validation_error`).
    - If another agent has a `pr_open` or `merged` installation and `confirm_replace !== true`, throw
      `validation_error` "confirm_replace required" (server side of AC-15).
    - `findOpenPr(CI_BRANCH)`, then `commit` with `deletePaths` from step 5 and `resetToBase` set exactly when no open
      PR exists.
    - Then `openPr` unless one exists.
    - Insert the installation: status `pr_open`, all AC-22 fields, slug snapshot, `repo_github_id` from `repoInfo`.
    - If `openPr` throws after a successful commit, insert the installation `failed` with the error text (no token in
      it) and rethrow (AC-97). Any error before the commit stores nothing (AC-26).
    - One log line `ci export` with agent id, repo, PR URL, workflow version, and no token or file text (NFR-08).
    covers: AC-15, AC-17, AC-20, AC-21, AC-22, AC-24, AC-25, AC-26, AC-27, AC-96, AC-97, AC-106, NFR-08, NFR-09
    files: `server/src/modules/ci/application/export-ci.ts` (new),
    `server/src/modules/ci/application/list-installations.ts` (new), `server/test/ci-export.test.ts` (new)
    skills: onion-architecture
    insights: none
    verify: `DATABASE_URL=… pnpm exec vitest run test/ci-export.test.ts` → in-memory fakes: one commit and one PR; existing
    PR → no reset, same PR; no PR → `resetToBase: true`; PR failure → `failed` row; commit failure → no row; zip → no
    write, no row; missing confirm → refused; log line has no token
    depends on: 7, 8, 9
11. HTTP routes, module factory and composition entry for export:
    - `http/schemas.ts`: the export body is `CiExportInput.extend({ target: z.string().default('gha') })`; the handler
      throws `ci_target_unsupported` for anything but `gha`. `ci-files` uses `CiFilesRequest` the same way. Params use
      `IdParams`.
    - `http/dto.ts`: `toInstallationDto`, `toFilesDto`.
    - `http/routes.ts`: `POST /agents/:id/ci-files` → `CiFilesResponse`; `POST /agents/:id/export-ci` → `CiExport`
      JSON for `open_pr`, or `reply.type('application/zip').header('content-disposition', 'attachment; filename="devdigest-ci-<repo>.zip"').send(Buffer)`
      for `zip` (a Buffer payload skips the zod serializer; the test asserts it);
      `GET /agents/:id/ci-installations` → `CiInstallation[]`; `GET /ci/installations?repo=` → `CiInstallation[]`.
    - `index.ts`: `createCiModule(deps)` → `{ routes }`. It adapts the agents facade `getById` (`AgentRow` → port
      shape), `promptSkillsFor`, the repos facade and `() => container.github()`.
    - `composition.ts`: one `ci` entry after `evals`. `runnerDir` defaults to
      `resolve(process.cwd(), '../agent-runner/dist')`, overridable with `ModuleOverrides.ci.runnerDir`.
    covers: AC-05, AC-06, AC-14, AC-17, AC-20, AC-22, AC-24, AC-25, AC-77, AC-90, AC-104, NFR-01
    files: `server/src/modules/ci/http/{routes,schemas,dto}.ts` (new), `server/src/modules/ci/index.ts` (new),
    `server/src/composition.ts` (existing), `server/test/ci-routes-smoke.test.ts` (new),
    `server/test/ci-export.it.test.ts` (new)
    skills: onion-architecture, fastify-best-practices, zod
    insights: server/insights.md — "a route plugin with a second parameter is not a `FastifyPluginAsync`"; "a zod response
    schema drops unknown fields…"; "server unit tests that call `buildApp` write to the dev database"; "a new LLM step …
    makes integration suites use the developer's real keys" (pass `MockSecretsProvider`, `MockGitHubClient`,
    `MockLLMProvider` and assert 0 LLM calls)
    verify: `DATABASE_URL=… pnpm exec vitest run test/ci-routes-smoke.test.ts` → `target: 'circle'` 400
    `ci_target_unsupported`, bad body 422; group end runs `test/ci-export.it.test.ts` (Docker) → the spec's
    integration checks of AC-05, AC-06, AC-20 … AC-27, AC-90, AC-97, AC-104 (change fail-on via `PUT /agents/:id`:
    installation row unchanged, no commit), NFR-01, NFR-08 (captured logger), NFR-09
    depends on: 4, 10

#### G3 — agent-runner (before the precondition; may run beside G1 or G2)
12. CI identity, version info and redaction.
    - `src/context.ts` reads `GITHUB_REPOSITORY_ID`, `GITHUB_RUN_ID` and `GITHUB_RUN_ATTEMPT` (default Actions env),
      plus `pull_request.head.sha` from the event file (PR head, AC-28).
    - New `src/version.ts`: `RUNNER_VERSION` from `agent-runner/package.json`, the reviewer-core version from
      `../reviewer-core/package.json` (JSON import, inlined by ncc), and `process.versions.node`, exposed as
      `dependencies()`.
    - New `src/redact.ts`: `redact(text, env)` replaces every non-empty value of `OPENROUTER_API_KEY` and
      `GITHUB_TOKEN` with `***`, then cuts the result to 500 characters.
    covers: AC-28, AC-30, AC-74, US-11 via AC-43 input
    files: `agent-runner/src/context.ts` (existing), `agent-runner/src/version.ts` (new), `agent-runner/src/redact.ts` (new),
    `agent-runner/src/context.test.ts` (new), `agent-runner/src/redact.test.ts` (new)
    skills: typescript-expert, unit-testing
    insights: agent-runner/insights/INSIGHTS.md — "`reviewer-core/node_modules` needed for typecheck"
    verify: in `agent-runner/` `pnpm exec vitest run src/context.test.ts src/redact.test.ts` → ids parsed; key in text
    becomes `***`; long text cut to 500
    depends on: none
13. Artifact v2 builders in `src/artifact.ts`:
    - `buildSucceededArtifact` fills every AC-28 field: repo id, PR, head SHA, run id and attempt, agent name and slug,
      manifest version, provider, model, runner version, dependencies, verdict/score/blockers/gate from the
      deterministic gate, counts, tokens, cost, duration, `post_error: null`.
    - `buildFailedArtifact` writes the resolved identity fields, `findings: []`, a redacted `error` and
      `status: 'failed'`.
    - Both parse with `CiResultArtifact`.
    - Findings: sort by severity (CRITICAL > WARNING > SUGGESTION), keep 100, set `findings_truncated`, keep full
      severity counts, cut title to 300 and rationale and suggestion to 4 000 characters (AC-32).
    covers: AC-28, AC-29, AC-31, AC-32
    files: `agent-runner/src/artifact.ts` (existing), `agent-runner/src/artifact.test.ts` (new)
    skills: zod, unit-testing
    insights: none
    verify: `pnpm exec vitest run src/artifact.test.ts` → 120 findings → 100, flag true, counts 120-based; long texts cut;
    failed artifact passes the schema
    depends on: 12
14. LLM guard. New `src/llm-guard.ts` wraps an `LLMProvider`:
    - Every `completeStructured` gets `maxTokens: 16000` and `maxRetries: 2`, so at most 3 attempts.
    - Before the first call it estimates input tokens as `ceil(chars / 3)` over all messages (conservative, no
      tokenizer dependency, see Risks). Over 100 000 it throws `RunnerError('diff too large: <n> tokens, limit 100 000')`
      without calling the provider.
    - `src/index.ts` builds `OpenRouterProvider(key, { maxRetries: 2 })`, so each attempt makes at most 3 HTTP tries.
    covers: AC-79, NFR-02
    files: `agent-runner/src/llm-guard.ts` (new), `agent-runner/src/llm-guard.test.ts` (new), `agent-runner/src/index.ts`
    (existing)
    skills: unit-testing
    insights: server/insights.md — "`StructuredResult.attempts` counts re-asks, not HTTP requests"; "OpenRouter
    `deepseek-v4-flash` spends a small output cap on reasoning"
    verify: `pnpm exec vitest run src/llm-guard.test.ts` → counting stub sees `maxTokens 16000`, `maxRetries 2`;
    oversized prompt → 0 calls and the exact message
    depends on: none
15. Rewrite `runCi` for the CI contract:
    - **Stage order:** manifest (AC-34: zero or several files fail with the count, kept from `findManifestPath`),
      skills, context, then an empty or missing `OPENROUTER_API_KEY`, which fails with "OPENROUTER_API_KEY is not set
      in this job's secrets" before any model call (AC-89). Then diff, then `reviewPullRequest` with
      `strategy: 'single-pass'` whatever the manifest says (AC-85), through the step 14 guard.
    - **Ignored files:** the diff is filtered by `stripIgnoredFiles`. When that dropped any section, the posted body
      gets the notice "Files under .devdigest/ and .github/workflows/ were not reviewed; the base branch's DevDigest
      configuration was used." (AC-33).
    - **Failures:** any failure before the result is ready writes `buildFailedArtifact`, posts nothing and exits 1
      (AC-29).
    - **On success:** write the succeeded artifact, then post. `APPROVE` is never sent; `COMMENT` instead (AC-81, kept
      in `github.ts`). A post failure rewrites the artifact with redacted `post_error` and keeps `status: succeeded`
      (AC-82).
    - **Exit code:** 1 only when the gate triggered or the run failed (AC-31).
    - **Logs:** `index.ts` passes every log line through `redact` (AC-30).
    - **Manifest fixture:** `manifest.test.ts` gains a `version`/`slug` fixture in the exact format of step 7's
      serializer (AC-01 read-back).
    covers: AC-01, AC-28, AC-29, AC-30, AC-31, AC-33, AC-34, AC-72, AC-73, AC-79, AC-81, AC-82, AC-85, AC-89, NFR-02
    files: `agent-runner/src/run.ts` (existing), `agent-runner/src/index.ts` (existing), `agent-runner/src/github.ts`
    (existing, only if the notice needs it), `agent-runner/src/run.test.ts` (existing), `agent-runner/src/manifest.test.ts`
    (existing)
    skills: unit-testing, typescript-expert
    insights: agent-runner/insights/INSIGHTS.md — "narrow on `result.artifact === null`"; "post_as gap"
    verify: `pnpm exec vitest run src/run.test.ts src/manifest.test.ts` → the spec's unit checks: stub LLM success artifact
    with CI env values; failing manifest / diff / LLM → failed artifact, exit 1; empty key → 0 calls; 0 and 2 yaml
    files; map-reduce manifest → one call per attempt; zero findings → payload event `COMMENT`, artifact verdict
    approve; GitHub 403 on post → `post_error`, exit 0 / 1 by blockers; CRITICAL with `critical` → 1, `never` → 0;
    LLM error containing the key → `***` in artifact and captured log; `.devdigest/agents/x.yaml` diff → notice
    depends on: 12, 13, 14
16. Build and ship check: `pnpm build` produces `dist/index.js` with no runtime `import`/`require` of `@devdigest/*`.
    `git ls-files agent-runner/dist` stays empty (already ignored by `agent-runner/.gitignore`). `node dist/index.js`
    with an empty env writes a failed artifact and exits 1.
    covers: AC-05, AC-29, AC-72
    files: none changed (build output is git-ignored)
    skills: none
    insights: agent-runner/insights/INSIGHTS.md — "ncc fully inlines both aliases"
    verify: in `agent-runner/` `pnpm build && grep -c "require(\"@devdigest\|from \"@devdigest" dist/index.js` → 0; from the
    repo root `git ls-files agent-runner/dist` → empty; `DEVDIGEST_RESULT_PATH=<scratch>/r.json node dist/index.js; echo $?` → 1 and
    `r.json` has `status: failed`
    depends on: 15

#### Precondition gate (not a step)
The precondition PR is merged into `main` and `feat/export-to-ci` is updated from `main` (user or main session).
Then `server/` `pnpm typecheck` must still pass on the branch. G4, G5, G7 and G8 start only after this.

#### G4 — ingest (after the precondition)
17. Pick up `merged_at`.
    - Domain installation type, mapper and repository gain `mergedAt`.
    - New repository methods: `listPolled(workspaceId)` (status `pr_open | merged`), `markMerged(id, mergedAt)`,
      `markClosed(id)`, `markReplaced(ids)`, `listLinkable(workspaceId, repoGithubId)` (rows with `merged_at`, any
      status), `touchSynced(id)`.
    covers: AC-27, AC-35, AC-47, AC-50
    files: `server/src/modules/ci/domain/installation.ts`, `server/src/modules/ci/infrastructure/installation.mapper.ts`,
    `server/src/modules/ci/infrastructure/drizzle-installation.repository.ts`, `server/test/ci-installations.it.test.ts`
    (all existing from G2)
    skills: drizzle-orm-patterns, onion-architecture
    insights: none
    verify: `DATABASE_URL=… pnpm exec vitest run test/ci-installations.it.test.ts` (Docker) → status and `merged_at`
    transitions; `failed`, `closed` and `replaced` excluded from `listPolled`
    depends on: precondition, 9
18. Ingest domain rules, all pure, in `domain/ingest-rules.ts`:
    - `selectNewRuns(runs, knownKeys, budget)`: completed only (AC-46), newest first, skip known
      `(repoGithubId, runId, attempt)`; listing and download budgets of 30/20 across repositories (AC-35, NFR-03).
    - `classifyConclusion`: `success | skipped | cancelled` → seen when there is no result, never list artifacts for
      `skipped`; `failure | timed_out` without artifact → failed row; other conclusions → seen (AC-45, AC-86).
    - `checkRunMetadata(run, installation)` returns the first broken rule name: repo id, head repo id, event, path.
    - `linkInstallation(run, linkable)`: max `mergedAt` ≤ `run.startedAt`, else rule "no matching installation"
      (AC-50).
    - `checkArtifact(artifact, run, installation)`: SHA, repo id, run id, attempt, slug, and AC-103 PR in the list when
      the list is non-empty.
    - `jobUrlFrom(run)`: kept only when it starts with `https://github.com/` (AC-88).
    - `prNumberFor(run, artifact?)`: the artifact's number when accepted, else `run.pullNumbers[0] ?? null`.
    In `domain/text-clean.ts`, `cleanText` drops NUL and replaces lone surrogates (cast `toWellFormed`) (AC-42).
    covers: AC-35, AC-36, AC-37, AC-42, AC-44, AC-45, AC-46, AC-50, AC-86, AC-88, AC-103, NFR-03
    files: `server/src/modules/ci/domain/ingest-rules.ts` (new), `server/src/modules/ci/domain/text-clean.ts` (new),
    `server/test/ci-ingest-rules.test.ts` (new)
    skills: onion-architecture, typescript-expert
    insights: server/insights.md — "model text with NUL or a lone surrogate passes Zod and JSON, then `jsonb` rejects the
    insert"
    verify: `DATABASE_URL=… pnpm exec vitest run test/ci-ingest-rules.test.ts` → one fixture per broken rule; run after the
    v2 merge links to v2; run before any merge rejected; budgets hold over 3×30 runs
    depends on: 17
19. Artifact zip reader. `infrastructure/artifact-zip.reader.ts`:
    - Read the central directory with fflate's streaming `Unzip` / `Inflate` in small chunks.
    - Reject when there is more than one entry, an entry name other than exactly `devdigest-result.json` (no
      directories, no nested paths), or no entry (AC-87).
    - Count inflated bytes and stop past 2 MB (AC-39, NFR-04).
    - `JSON.parse`, then `CiResultArtifact.safeParse`.
    - Digest: `sha256` of the downloaded bytes (`node:crypto`), compared with GitHub's digest after stripping a
      `sha256:` prefix. A mismatch is rejected (AC-38); null gives `digest unavailable` (AC-101).
    The 1 MB zip cap is the `maxBytes` passed to `downloadArtifactZip`.
    covers: AC-38, AC-39, AC-87, AC-101, NFR-04
    files: `server/src/modules/ci/infrastructure/artifact-zip.reader.ts` (new), `server/test/ci-artifact-zip.test.ts` (new)
    skills: onion-architecture, zod
    insights: server/insights.md — "`fflate` `unzipSync` trusts the size the zip declares"
    verify: `DATABASE_URL=… pnpm exec vitest run test/ci-artifact-zip.test.ts` → extra file, two entries, nested path,
    renamed entry rejected; small-declared bomb stops at 2 MB; digest match/mismatch/null
    depends on: 18
20. CI run store and trace mapper:
    - `infrastructure/drizzle-ci-run.store.ts`:
      - `knownKeys(workspaceId, repoGithubId, keys)` reads `agent_runs` and `ci_seen_runs`.
      - `saveAccepted` runs in one transaction. It writes `agent_runs` with `source 'ci'`, status `done`, all AC-40
        fields, `multi_run_id` null, `agent_name` and `agent_version` from the artifact, and `ran_at` = run start. When
        `pull_requests` has the PR (workspace, repo full name, number), it also writes `reviews` (`kind 'review'`,
        `run_id`, verdict, score, model) and one `findings` row per artifact finding (AC-41). Then `run_traces`.
      - `saveFailed`: status `failed`, error text, no review.
      - `saveSeen`: `onConflictDoNothing`.
      - All inserts use `onConflictDoNothing` on `agent_runs_ci_run_uq` (AC-44).
      - Every artifact string goes through `cleanText`.
      - Drizzle errors are wrapped so parameters never reach a log.
    - `infrastructure/ci-trace.mapper.ts` builds the `RunTrace` document: source `ci`; config with agent, manifest
      version, model, provider, PR number, `commit_sha`, `dependencies`; stats with duration, tokens, cost, findings;
      empty prompt assembly, tool calls, raw output and memory; log lines for each verification result, including
      `digest unavailable`. It is checked with the shared `RunTrace` schema.
    covers: AC-37, AC-40, AC-41, AC-42, AC-43, AC-44, AC-45, AC-86, AC-88, AC-94
    files: `server/src/modules/ci/infrastructure/drizzle-ci-run.store.ts` (new),
    `server/src/modules/ci/infrastructure/ci-trace.mapper.ts` (new), `server/src/modules/ci/infrastructure/ci-store.error.ts`
    (new), `server/test/ci-ingest-store.it.test.ts` (new)
    skills: onion-architecture, drizzle-orm-patterns, zod
    insights: server Gotcha "Drizzle errors carry the statement parameters"; server/insights.md — "a run is `done`
    before its trace row is saved" (write the trace in the same transaction)
    verify: `DATABASE_URL=… pnpm exec vitest run test/ci-ingest-store.it.test.ts` (Docker; store only provable on
    Postgres) → AC-40 fields, `multi_run_id` null; imported PR gets review and findings; non-imported none (also after
    importing later); `\u0000`/`\ud83d` stored cleaned; duplicate insert adds no row
    depends on: 18
21. `RefreshCiRuns` use case:
    - **Single flight:** an in-memory `Map<workspaceId, Promise<CiRefreshResult>>`; a second caller gets the same
      promise (AC-102).
    - **Per repository**, from `listPolled`, deduplicated by repo id:
      - For each `pr_open` installation, read the PR state once. Merged → `markMerged` with GitHub's `mergedAt` and mark
        other agents' merged rows `replaced` (AC-27, AC-47). Closed without merge → `markClosed`.
      - One `listCompletedWorkflowRuns(GHA_WORKFLOW_PATH, { perPage: 30 })`; `{found:false}` → no runs, no error
        (AC-84).
      - Skip known keys. List artifacts within the budget; never for `skipped`.
      - Download up to 20 in total with `maxBytes: 1 MB`, read via step 19, check via step 18, store via step 20.
      - `GitHubArtifactError('expired')`, the `expired` flag or a 410 → seen record, counted under `skipped` and listed
        in `rejects[]` with "artifact expired" (AC-49, user answer 3).
    - **Errors:** caught per repository (AC-48). The message names the PAT's Actions read permission; stored data is
      kept.
    - **Logs:** one per repository with repo, listed, stored, skipped, rejected with reasons, and duration (NFR-08).
    - **Result:** `CiRefreshResult` (AC-51).
    covers: AC-27, AC-35, AC-36, AC-37, AC-44, AC-45, AC-46, AC-47, AC-48, AC-49, AC-50, AC-51, AC-84, AC-86, AC-102, AC-103, NFR-01, NFR-03, NFR-07, NFR-08
    files: `server/src/modules/ci/application/refresh-ci-runs.ts` (new), `server/test/ci-refresh.test.ts` (new)
    skills: onion-architecture
    insights: server/insights.md — "the umbrella `octokit` retries and throttles…" (the adapter's once-instance already
    handles it; count calls on the fake)
    verify: `DATABASE_URL=… pnpm exec vitest run test/ci-refresh.test.ts` → fakes: 25 new runs → 20 then 5; two concurrent
    calls → one set of calls, equal results; one repo throws → other stored, error named; 404 → no error; expired →
    skipped + reject reason
    depends on: 17, 19, 20
22. `POST /ci/refresh` route (body `.nullish()`, `onRequest` drops an empty JSON content type) → `CiRefreshResult`,
    wired in `index.ts` with the GitHub client and clock. Integration suite covering the spec's ingest checks.
    covers: AC-35, AC-36, AC-37, AC-38, AC-39, AC-40, AC-41, AC-43, AC-44, AC-45, AC-46, AC-47, AC-48, AC-49, AC-50, AC-51, AC-77, AC-84, AC-86, AC-87, AC-88, AC-94, AC-101, AC-102, AC-103, AC-75, NFR-01, NFR-03, NFR-04, NFR-07, NFR-08
    files: `server/src/modules/ci/http/routes.ts`, `server/src/modules/ci/index.ts` (existing from G2),
    `server/test/ci-ingest.it.test.ts` (new), `server/test/helpers/ci-fixtures.ts` (new: artifact, run and zip builders)
    skills: fastify-best-practices, onion-architecture
    insights: server/insights.md — "an optional JSON body needs `.nullish()`…"; "a new LLM step … real keys"
    verify: `DATABASE_URL=… pnpm exec vitest run test/ci-ingest.it.test.ts` (Docker; route + DB) → each spec verify
    of AC-35 … AC-51, AC-84 … AC-88, AC-94, AC-101 … AC-103, NFR-03 (3 repos × 30 runs, second refresh only listings
    and PR reads), NFR-07 (captured logs hold no token; no `authorization` on the redirect via the step 8 adapter
    test), MockLLM 0 calls
    depends on: 21

#### G5 — CI Runs read side and docs (after G4)
23. Read model and derived status.
    - `domain/ci-run-status.ts`: `deriveCiRunStatus(status, findingsCount)` gives `done` with ≥ 1 finding →
      `succeeded`, `done` with 0 → `no_findings`, `failed` → `failed`.
    - `infrastructure/drizzle-ci-runs.read-model.ts`:
      - `list(workspaceId, { since?, agentId?, repo?, status?, cursor? })` filters `source = 'ci'` and pages by keyset
        on `(ran_at desc, id desc)`, 50 rows plus one look-ahead for `next_cursor`. It uses
        `agent_runs_workspace_ran_at_idx`.
      - The PR title joins `pull_requests` when imported. Severity counts come from findings when a review exists,
        else from the trace stats (AC-94).
      - `detail(workspaceId, id)` adds dependencies and digest status (from the trace config and log), the error, and
        findings with `FindingAttribution` (`source 'ci'`, `multi_run_id` null, stored agent name or "Deleted agent").
    covers: AC-41, AC-53, AC-54, AC-55, AC-59, AC-63, AC-80, AC-94, AC-107, NFR-06
    files: `server/src/modules/ci/domain/ci-run-status.ts` (new), `server/src/modules/ci/infrastructure/drizzle-ci-runs.read-model.ts`
    (new), `server/test/ci-run-status.test.ts` (new), `server/test/ci-runs-read.it.test.ts` (new)
    skills: onion-architecture, drizzle-orm-patterns
    insights: server/insights.md — "the NFR-03 '500 documents' load flake is fixed" (fastest of 3 attempts, unique repo per
    attempt)
    verify: `DATABASE_URL=… pnpm exec vitest run test/ci-run-status.test.ts` → three statuses; group end
    `test/ci-runs-read.it.test.ts` (Docker) → filters, 120 rows → 50/50/20 with cursors, NFR-06 5 000 seeded rows
    (`generate_series`) answer within 300 ms
    depends on: 22
24. Use cases `ListCiRuns`, `GetCiRun`, routes `GET /ci/runs` (query: `since`, `agent`, `repo`, `status`, `cursor`) →
    `CiRunsPage`, `GET /ci/runs/:id` → `CiRunDetail` (404 for a foreign id). Workspace-scope suite over every CI route
    with another workspace's agent, installation and run ids (AC-77). Trace parse: `GET /runs/:id/trace` of a stored CI
    run parses with `RunTrace` and has empty prompt sections (AC-43; route unchanged).
    covers: AC-43, AC-53, AC-54, AC-59, AC-77, AC-80, AC-107
    files: `server/src/modules/ci/application/{list-ci-runs,get-ci-run}.ts` (new), `server/src/modules/ci/http/{routes,schemas,dto}.ts`
    (existing), `server/test/ci-scope.it.test.ts` (new), `server/test/ci-runs-read.it.test.ts` (existing from 23)
    skills: onion-architecture, fastify-best-practices, zod
    insights: server/insights.md — "a zod response schema drops unknown fields and 500s on a type mismatch"
    verify: `DATABASE_URL=… pnpm exec vitest run test/ci-scope.it.test.ts test/ci-runs-read.it.test.ts` (Docker) → every
    foreign id 404; derived status in `GET /ci/runs`; trace parses
    depends on: 23
25. Server doc of the `ci` module: export flow, pull ingest and its rules, budgets, and the error code table. It also holds
    the **demo checklist** for stage G:
    - the runbook steps 1–7 with AC-72 … AC-76;
    - the manual parts of AC-12 and AC-91;
    - the five unverified GitHub behaviours: runs listing before the first run (AC-84), the refused-approval status
      code, the check context name, Workflows write for the commit path, artifact `digest` presence and the redirect
      host;
    - the not-done check of the pinned action SHAs against their release tags
      (`gh api repos/<owner>/<repo>/git/ref/tags/<version>` compared with `constants.ts`).
    covers: AC-72, AC-73, AC-74, AC-75, AC-76, AC-12, AC-91
    owner: doc-writer
    files: `server/docs/ci-export.md` (new)
    skills: none
    insights: root insights.md — "test-writer and doc-writer cannot write into a new package" (server/docs is an existing
    package path)
    verify: file exists and names AC-72 … AC-76, the five behaviours and the SHA check → manual read
    depends on: 22

#### G6 — client: hooks, wizard, CI tab (before the precondition; may run beside G2)
26. Data layer and strings.
    - `lib/api.ts` gains `apiFetchBlob(path, init): Promise<{ blob: Blob; filename: string | null }>` with the same error
      normalization (zip download, AC-24).
    - `lib/hooks/ci.ts` gets a `ciKeys` factory plus `useCiFiles` (mutation, also used for debounced validation),
      `useExportCi`, `useDownloadCiZip` (blob → object URL → anchor click → revoke), `useAgentCiInstallations`,
      `useRepoCiInstallations`.
    - `messages/en/ci.json`: replace contradicting strings ("Requires a GitHub App", "Publish to CI") and add every
      wizard/CI tab string of AC-13 … AC-26 and AC-64 … AC-71.
    - `messages/en/agents.json`: `editor.tabs.ci`.
    - `test/render.tsx` gains the `ci` namespace.
    covers: AC-13, AC-16, AC-18, AC-22, AC-23, AC-24, AC-25, AC-64
    files: `client/src/lib/api.ts` (existing), `client/src/lib/api.test.ts` (new or existing), `client/src/lib/hooks/ci.ts` (new),
    `client/messages/en/ci.json` (existing), `client/messages/en/agents.json` (existing), `client/src/test/render.tsx` (existing)
    skills: frontend-architecture, react-testing-library
    insights: client/insights.md — "`src/test/render.tsx` lists message namespaces explicitly"; "a value import from
    `@devdigest/shared` breaks Next" (`import type` only)
    verify: in `client/` `pnpm exec vitest run src/lib/api.test.ts` → blob path returns the blob and filename, error
    envelope becomes `ApiError`
    depends on: none
27. Wizard state. `ExportWizard/hooks/useExportWizard.ts` (reducer) and `ExportWizard/helpers.ts` (pure):
    - step, chosen repo, `confirmReplace`, triggers (default opened+synchronize, at least one), `post_as` (default
      `github_review`);
    - generated files, edited workflow and an `edited` flag;
    - a pending Configure change waiting for confirmation (AC-19) and cancel restoring it (AC-100);
    - Back keeping all state (AC-78);
    - prefill from an installation for "Update CI config", next version = max workflow version of that repo + 1
      (AC-70);
    - `ruleErrorsFrom(apiError)` reads `details.rules` of a 422 `ci_workflow_invalid`.
    covers: AC-17, AC-18, AC-19, AC-70, AC-78, AC-100, AC-106
    files: `client/src/app/agents/_components/AgentEditor/_components/ExportWizard/hooks/useExportWizard.ts` (new),
    `.../ExportWizard/helpers.ts` (new), `.../ExportWizard/helpers.test.ts` (new)
    skills: frontend-architecture, react-best-practices, unit-testing
    insights: none
    verify: `pnpm exec vitest run src/app/agents/_components/AgentEditor/_components/ExportWizard/helpers.test.ts` →
    reducer transitions incl. confirm/cancel and prefill
    depends on: 26
28. Wizard shell, Target and Preview.
    - `ExportWizard.tsx`: `Modal` titled "Export to CI" with the subtitle, `ExportWizardSteps`, Back hidden on step 1,
      Continue on 1–3, Install on 4. Closing sends nothing (AC-106).
    - `Target`: one GitHub Actions card ("recommended", preselected); a repo picker from `useRepos` with the active repo
      preselected (AC-14); empty state "Connect a repository first" with a link (AC-92); provider gate message with
      Continue disabled (AC-06); replacement notice from `useRepoCiInstallations` plus `useAgents` names, with Continue
      gated by the confirm checkbox (AC-15).
    - `Preview`: "Generating…" while loading, then a file tree. Read-only contents; the workflow is editable and marked
      "editable"; runner files show sizes and "bundled runner, read-only" (AC-16). The memory note (AC-04). Error with
      Retry (AC-93). The rule list under the editor from a 400 ms debounced `useCiFiles` with `workflow_override`, which
      disables Continue and Install (AC-17). All texts render as React text (AC-62).
    covers: AC-04, AC-06, AC-13, AC-14, AC-15, AC-16, AC-17, AC-62, AC-92, AC-93, AC-106
    files: `.../ExportWizard/ExportWizard.tsx` (new), `.../ExportWizard/index.ts` (new), `.../ExportWizard/styles.ts` (new),
    `.../ExportWizard/_components/{TargetStep,PreviewStep}/{TargetStep,PreviewStep}.tsx` + `.test.tsx` (new),
    `.../ExportWizard/ExportWizard.test.tsx` (new)
    skills: frontend-architecture, react-best-practices, react-testing-library, next-best-practices
    insights: client/insights.md — "`Modal` listens for keys on `document`"; "a dialog rendered after an early `return` is
    lost…"; "no `@testing-library/user-event`"; "`mockApi` routes match the URL path only"
    verify: `pnpm exec vitest run src/app/agents/_components/AgentEditor/_components/ExportWizard` → Back hidden on step 1;
    one card; picker options; empty-repo state; replacement gate; loading state; mocked 500 → Retry requests again; each
    AC-17 rule from a mocked 422 is listed and disables Continue; close sends no request
    depends on: 27
29. Configure and Install.
    - `Configure`: triggers opened/synchronize on and reopened off, at least one required; post-as options with
      "recommended"; the exact AC-18 note; warning "Your workflow edits will be replaced" with confirm and cancel
      (AC-19, AC-100).
    - `Install`: "Open a PR with these files" or "Download as zip".
      - Success shows the PR link, the AC-23 reminder with the repo name and the required-check hint. There is no secret
        input or badge.
      - `github_permission_missing` shows the PAT message and keeps all state (AC-25).
      - Other errors show Retry (AC-26). A `failed` result explains that Update CI config retries (AC-97).
      - Zip calls `useDownloadCiZip` (AC-24).
    covers: AC-18, AC-19, AC-20, AC-23, AC-24, AC-25, AC-26, AC-97, AC-100
    files: `.../ExportWizard/_components/{ConfigureStep,InstallStep}/{ConfigureStep,InstallStep}.tsx` + `.test.tsx` (new)
    skills: frontend-architecture, react-best-practices, react-testing-library
    insights: client/insights.md — "a focused button that becomes `disabled` … drops focus" (use `PendingButton` pattern
    if available, else `aria-disabled`)
    verify: `pnpm exec vitest run src/app/agents/_components/AgentEditor/_components/ExportWizard/_components` → defaults,
    at-least-one rule, note text, warning confirm regenerates (new `ci-files` request) and cancel keeps both; success
    text; no secret UI; 403 envelope keeps state; Retry
    depends on: 28
30. CI tab (installations part) and the editor entry:
    - `TABS` gains `{ key: "ci", labelKey: "editor.tabs.ci" }`, so `?tab=ci` works through the existing `tab` prop (AC-64).
    - `AgentEditor.tsx` renders `<CiTab key={agent.id} agent={agent} />`.
    - `CiTab` shows a loading state (AC-71) and an error state with Retry (AC-105), and the empty state with its texts
      (AC-66).
    - "CI deployment", "Active in <N> repos" (N = repos where this agent's latest installation is `merged`), "Update CI
      config" and "Add to CI" (AC-65).
    - Rows show repo, "GitHub Actions" badge, status label, "v<n>", install time and the PR link opened in a new tab with
      `rel="noopener noreferrer"`.
    - Fail-on drift notice per row (AC-68).
    - "Fail CI on" with four options bound to `agent.ci_fail_on`, saved through `useUpdateAgent` with the hint (AC-67);
      changing it sends only the agent update (AC-104).
    - Export history, newest first (AC-69 first half).
    - "Add to CI" and "Update CI config" open the wizard, the latter prefilled (AC-70).
    - Helpers in `CiTab/helpers.ts` (`activeRepoCount`, `latestPerRepo`, `failOnDrift`).
    covers: AC-62, AC-64, AC-65, AC-66, AC-67, AC-68, AC-69, AC-70, AC-71, AC-104, AC-105, AC-13
    files: `client/src/app/agents/_components/AgentEditor/constants.ts` (existing), `.../AgentEditor/AgentEditor.tsx` (existing),
    `.../AgentEditor/AgentEditor.test.tsx` (existing), `.../AgentEditor/_components/CiTab/{CiTab.tsx,CiTab.test.tsx,helpers.ts,helpers.test.ts,styles.ts,index.ts}`
    (new)
    skills: frontend-architecture, react-best-practices, react-testing-library
    insights: client/insights.md — "showing `list[0]` by default lets a refetch swap a keyed editor"
    verify: `pnpm exec vitest run src/app/agents/_components/AgentEditor` → tab list and deep link; rows and badge over
    mixed statuses; empty, loading, error + Retry; four options send `PUT /agents/:id`; drift notice; prefilled wizard;
    `<img src=x onerror=…>` repo or agent name rendered as text
    depends on: 29

#### G7 — client: CI Runs (after the precondition; may run beside G4 or G5)
31. Runs data hooks in `lib/hooks/ci.ts`:
    - `useCiRuns(filters)`: `useInfiniteQuery` over `next_cursor`.
    - `useCiRun(id)`.
    - `useRefreshCiRuns`: mutation; on success invalidates `ciKeys.runs` and the installations keys.
    covers: AC-53, AC-56, AC-80, AC-107
    files: `client/src/lib/hooks/ci.ts` (existing from 26)
    skills: frontend-architecture
    insights: client/insights.md — "`mockApi` routes match the URL path only" (assert query params from the request URL)
    verify: `pnpm typecheck` → 0 errors (behaviour proven by step 32 tests)
    depends on: precondition, 26
32. CI Runs page.
    - `app/ci-runs/page.tsx` is thin. `_components/CiRunsView/` holds the title and subtitle, and the filters: time
      (Last 7 days default, Last 30 days, All time → `since`), agent (read from `?agent=`, written back to the URL),
      repo, status (AC-55).
    - Refresh button with "Refreshing…" (AC-56). Auto-refresh every 60 s through `hooks/useAutoRefresh.ts`
      (`setInterval` cleared on unmount), showing "auto-refresh on" and the last refresh time (AC-95, NFR-05).
    - Per-repo error notices that keep the rows (AC-57). Skeleton on first load (AC-58). Error with Retry (AC-98). Empty
      state with the link to `/agents` (AC-99).
    - `CiRunsTable`: the AC-53 columns. The PR cell links to the studio PR page when `pr_id` is set, else to GitHub,
      and shows "—" when `pr_number` is null (AC-63). Status and verdict labels and "—" placeholders (AC-54). Job link
      opens in a new tab with `rel="noopener noreferrer"` and is absent without a URL (AC-60). "Load more" (AC-80,
      AC-107).
    - `CiRunDetails` (drawer or `Modal`): short SHA with copy of the full value, attempt, manifest version, model, runner
      version, dependencies, digest status, error, findings (severity, title, `file:line`), or "Findings are on GitHub"
      with the job link (AC-59, AC-94).
    - Trace action opens the details until the shared drawer exists (AC-61, before A).
    - Every text is rendered as React text (AC-62). Pure helpers live in `helpers.ts`.
    covers: AC-53, AC-54, AC-55, AC-56, AC-57, AC-58, AC-59, AC-60, AC-61, AC-62, AC-63, AC-80, AC-94, AC-95, AC-98, AC-99, AC-107, NFR-05
    files: `client/src/app/ci-runs/page.tsx` (new), `client/src/app/ci-runs/_components/{CiRunsView,CiRunsTable,CiRunFilters,CiRunDetails}/*`
    (new, each with `.test.tsx`), `client/src/app/ci-runs/_components/CiRunsView/hooks/useAutoRefresh.ts` (new),
    `client/src/app/ci-runs/_components/CiRunsView/helpers.ts` + `helpers.test.ts` (new)
    skills: frontend-architecture, react-best-practices, react-testing-library, next-best-practices
    insights: client/insights.md — "absolute-positioned popovers inside the PR list get clipped"; "a visually hidden
    `position: absolute` label …"; "`Sparkline` with one point draws NaN" (no sparkline planned)
    verify: `pnpm exec vitest run src/app/ci-runs` → row rendering; each status and verdict label; filter combinations
    and `?agent=` preselect; refresh button state; fake timers: one refresh per 60 s while mounted, none after unmount;
    partial-failure notices; skeleton; 500 + Retry; empty state; link target/rel; both PR links; hostile PR title as text;
    120 rows → 50, 100, 120, button hidden; 30 rows → hidden
    depends on: 31
33. Navigation: `NAV` gains an `AUTOMATION` group with `{ key: "ci-runs", label: "CI Runs", icon: <existing IconName>,
    href: "/ci-runs" }`. `shell.json` gets only the B keys the sidebar needs (`nav.ci-runs` exists; add the section key
    if the sidebar translates sections).
    covers: AC-52
    files: `client/src/vendor/ui/nav.ts` (existing, shared file), `client/messages/en/shell.json` (existing, shared file),
    sidebar test next to the app shell if one exists, else `client/src/vendor/ui/nav.test.ts` (new)
    skills: frontend-architecture
    insights: none
    verify: `pnpm exec vitest run src/vendor/ui/nav.test.ts src/components/app-shell` → AUTOMATION group with `/ci-runs`,
    active state from `helpers.ts:38`
    depends on: 32
34. CI tab runs section: the agent's last 10 CI runs from `useCiRuns({ agent })`, a link to `/ci-runs?agent=<id>`
    (AC-69), and the last CI run time per installation row, taken from the newest run of that repo in the first page
    (AC-65).
    covers: AC-65, AC-69
    files: `.../AgentEditor/_components/CiTab/CiTab.tsx`, `CiTab.test.tsx`, `helpers.ts`, `helpers.test.ts` (existing from 30)
    skills: react-testing-library
    insights: none
    verify: `pnpm exec vitest run src/app/agents/_components/AgentEditor/_components/CiTab` → 10 runs listed, link holds
    `agent=<id>`, last-run time per repo
    depends on: 31, 30

#### G8 — after feature A is merged and this branch is updated from `main` (conditional)
35. When `client/src/components/run-trace-drawer/**` exists on the branch, the CI Runs Trace action opens the CI run's
    trace in that drawer (read-only import, A's file unchanged); otherwise this step is skipped and AC-61 stays on the
    details fallback.
    covers: AC-61, AC-43
    files: `client/src/app/ci-runs/_components/CiRunsTable/CiRunsTable.tsx`, its test (existing from 32)
    skills: frontend-architecture, react-testing-library
    insights: client/insights.md — "`RunTraceDrawer` live-log path is unreachable" (pass no `running` for CI runs)
    verify: `pnpm exec vitest run src/app/ci-runs` → Trace opens the drawer with a mocked `GET /runs/:id/trace`; browser
    check after rebase
    depends on: 32, feature A merged

### Traceability
| AC-ID | Steps | Test or check |
|---|---|---|
| AC-01 | 7, 15 | `ci-generate-files.test.ts`; `agent-runner/src/manifest.test.ts` |
| AC-02 | 7 | `ci-generate-files.test.ts`; existing `ci-slug.test.ts` |
| AC-03 | 7 | `ci-generate-files.test.ts` |
| AC-04 | 7, 28 | `ci-generate-files.test.ts`; `PreviewStep.test.tsx`; browser |
| AC-05 | 6, 7, 11, 16 | `ci-runner-bundle.test.ts`; `ci-export.it.test.ts`; `git ls-files agent-runner/dist` empty |
| AC-90 | 1, 6, 11 | `ci-runner-bundle.test.ts`; `ci-export.it.test.ts` |
| AC-06 | 1, 7, 11, 28 | `ci-generate-files.test.ts`; `ci-export.it.test.ts`; `TargetStep.test.tsx` |
| AC-07 | 2 | existing `ci-workflow.test.ts`; `ci-workflow-rules.test.ts` |
| AC-08 | 2 | existing `ci-workflow.test.ts`; `ci-workflow-rules.test.ts` |
| AC-09 | 2 | existing `ci-workflow.test.ts`; `ci-workflow-rules.test.ts`; SHA vs tag check not done (25) |
| AC-10 | 2 | existing `ci-workflow.test.ts`; `ci-workflow-rules.test.ts`; manual (25) |
| AC-91 | 25 | existing `ci-workflow.test.ts`; manual demo (25) |
| AC-11 | 2 | existing `ci-workflow.test.ts`; `ci-workflow-rules.test.ts` |
| AC-12 | 2, 25 | existing `ci-workflow.test.ts`; manual check name (25) |
| AC-83 | 2 | existing `ci-workflow.test.ts`; `ci-workflow-rules.test.ts` |
| AC-13 | 26, 28, 30 | `ExportWizard.test.tsx`; browser |
| AC-14 | 1, 4, 11, 28 | `TargetStep.test.tsx`; `ci-routes-smoke.test.ts` (target 400) |
| AC-92 | 28 | `TargetStep.test.tsx` |
| AC-15 | 5, 10, 28 | `ci-installation-rules.test.ts`; `ci-export.test.ts`; `TargetStep.test.tsx` |
| AC-16 | 26, 28 | `PreviewStep.test.tsx`; browser |
| AC-93 | 28 | `PreviewStep.test.tsx` |
| AC-17 | 1, 2, 7, 10, 11, 27, 28 | `ci-workflow-rules.test.ts`; `ci-export.it.test.ts` (bypassed UI); `PreviewStep.test.tsx` |
| AC-18 | 7, 26, 27, 29 | `ci-generate-files.test.ts`; `ConfigureStep.test.tsx` |
| AC-19 | 27, 29 | `helpers.test.ts` (wizard); `ConfigureStep.test.tsx` |
| AC-100 | 27, 29 | `helpers.test.ts` (wizard); `ConfigureStep.test.tsx` |
| AC-20 | 4, 8, 10, 11, 29 | `ci-export.test.ts`; `ci-export.it.test.ts` |
| AC-21 | 3, 8, 10 | `ci-export.test.ts`; `ci-export.it.test.ts` |
| AC-96 | 8, 10 | `ci-export.test.ts`; `ci-export.it.test.ts`; existing adapter SR-2 tests |
| AC-22 | 5, 9, 10, 11, 26 | `ci-installations.it.test.ts`; `ci-export.it.test.ts` |
| AC-23 | 26, 29 | `InstallStep.test.tsx` |
| AC-24 | 8, 10, 11, 26, 29 | `ci-export.it.test.ts` (zip entries = preview files, no write, no row); `InstallStep.test.tsx` |
| AC-25 | 1, 3, 8, 10, 11, 26, 29 | `ci-export-gateway.test.ts`; `ci-export.it.test.ts`; `InstallStep.test.tsx` |
| AC-26 | 3, 8, 10, 29 | `ci-export.test.ts`; `ci-export.it.test.ts`; `InstallStep.test.tsx` |
| AC-97 | 3, 9, 10, 29 | `ci-export.test.ts`; `ci-export.it.test.ts` |
| AC-27 | 5, 10, 17, 21 | `ci-installation-rules.test.ts`; `ci-export.it.test.ts`; `ci-ingest.it.test.ts` |
| AC-28 | 12, 13, 15 | `context.test.ts`, `artifact.test.ts`, `run.test.ts` (agent-runner) |
| AC-29 | 13, 15, 16 | `run.test.ts`; built bundle with empty env |
| AC-81 | 15 | `run.test.ts` |
| AC-82 | 15 | `run.test.ts` |
| AC-85 | 7, 14, 15 | `ci-generate-files.test.ts`; `run.test.ts` |
| AC-89 | 15 | `run.test.ts` |
| AC-30 | 12, 15 | `redact.test.ts`; `run.test.ts` |
| AC-31 | 13, 15 | `run.test.ts` |
| AC-32 | 13 | `artifact.test.ts` |
| AC-33 | 15 | `run.test.ts` |
| AC-34 | 15 | `run.test.ts` |
| AC-35 | 17, 18, 21, 22 | `ci-ingest-rules.test.ts`; `ci-refresh.test.ts`; `ci-ingest.it.test.ts` |
| AC-36 | 18, 21, 22 | `ci-ingest-rules.test.ts`; `ci-ingest.it.test.ts` |
| AC-103 | 18, 21, 22 | `ci-ingest-rules.test.ts`; `ci-ingest.it.test.ts` |
| AC-37 | 18, 20, 21, 22 | `ci-ingest.it.test.ts` |
| AC-38 | 19, 22 | `ci-artifact-zip.test.ts`; `ci-ingest.it.test.ts` |
| AC-101 | 19, 22 | `ci-artifact-zip.test.ts`; `ci-ingest.it.test.ts` |
| AC-39 | 19, 22 | `ci-artifact-zip.test.ts`; existing adapter NFR-07 redirect test |
| AC-87 | 19, 22 | `ci-artifact-zip.test.ts`; `ci-ingest.it.test.ts` |
| AC-40 | 20, 22 | `ci-ingest-store.it.test.ts`; `ci-ingest.it.test.ts` |
| AC-88 | 18, 20, 22 | `ci-ingest-rules.test.ts`; `ci-ingest.it.test.ts` |
| AC-41 | 20, 22, 23 | `ci-ingest-store.it.test.ts`; `ci-runs-read.it.test.ts` (attribution parse) |
| AC-94 | 20, 22, 23, 32 | `ci-ingest-store.it.test.ts`; `CiRunDetails.test.tsx`; browser |
| AC-42 | 18, 20 | `ci-ingest-rules.test.ts`; `ci-ingest-store.it.test.ts` |
| AC-43 | 20, 22, 24, 35 | `ci-scope.it.test.ts` / `ci-runs-read.it.test.ts` (trace parse) |
| AC-44 | 18, 20, 21, 22 | `ci-ingest-store.it.test.ts`; `ci-ingest.it.test.ts` |
| AC-45 | 18, 20, 21, 22 | `ci-ingest.it.test.ts` |
| AC-86 | 18, 20, 21, 22 | `ci-ingest.it.test.ts` |
| AC-84 | 3, 21, 22 | `ci-refresh.test.ts`; `ci-ingest.it.test.ts` |
| AC-46 | 18, 21, 22 | `ci-ingest-rules.test.ts`; `ci-ingest.it.test.ts` |
| AC-47 | 17, 21, 22 | `ci-ingest.it.test.ts` |
| AC-48 | 3, 21, 22 | `ci-refresh.test.ts`; `ci-ingest.it.test.ts` |
| AC-49 | 21, 22 | `ci-refresh.test.ts`; `ci-ingest.it.test.ts` |
| AC-50 | 17, 18, 21, 22 | `ci-ingest-rules.test.ts`; `ci-ingest.it.test.ts` |
| AC-51 | 21, 22 | `ci-ingest.it.test.ts` (response shape) |
| AC-102 | 21, 22 | `ci-refresh.test.ts`; `ci-ingest.it.test.ts` |
| AC-52 | 33 | `nav.test.ts`; browser (no `MISSING_MESSAGE`) |
| AC-53 | 23, 24, 31, 32 | `CiRunsTable.test.tsx`; `ci-runs-read.it.test.ts`; browser |
| AC-54 | 23, 24, 32 | `ci-run-status.test.ts`; `ci-runs-read.it.test.ts`; `CiRunsTable.test.tsx` |
| AC-55 | 23, 32 | `ci-runs-read.it.test.ts`; `CiRunFilters.test.tsx` |
| AC-56 | 31, 32 | `CiRunsView.test.tsx` |
| AC-95 | 32 | `CiRunsView.test.tsx` (fake timers) |
| AC-57 | 32 | `CiRunsView.test.tsx` |
| AC-58 | 32 | `CiRunsView.test.tsx` |
| AC-98 | 32 | `CiRunsView.test.tsx` |
| AC-99 | 32 | `CiRunsView.test.tsx` |
| AC-59 | 23, 24, 32 | `ci-runs-read.it.test.ts`; `CiRunDetails.test.tsx`; browser |
| AC-60 | 32 | `CiRunsTable.test.tsx` |
| AC-61 | 32, 35 | `CiRunsTable.test.tsx`; browser after rebase |
| AC-62 | 28, 30, 32 | `PreviewStep.test.tsx`; `CiTab.test.tsx`; `CiRunsTable.test.tsx` |
| AC-63 | 23, 32 | `CiRunsTable.test.tsx` |
| AC-64 | 26, 30 | `AgentEditor.test.tsx` |
| AC-65 | 9, 30, 34 | `CiTab.test.tsx`; `helpers.test.ts` (CI tab) |
| AC-66 | 30 | `CiTab.test.tsx` |
| AC-67 | 30 | `CiTab.test.tsx`; browser (persists after reload) |
| AC-68 | 30 | `CiTab.test.tsx` |
| AC-104 | 9, 11, 30 | `ci-export.it.test.ts`; `CiTab.test.tsx` |
| AC-69 | 9, 30, 34 | `CiTab.test.tsx` |
| AC-70 | 27, 30 | `helpers.test.ts` (wizard); `CiTab.test.tsx` |
| AC-71 | 30 | `CiTab.test.tsx` |
| AC-105 | 30 | `CiTab.test.tsx` |
| AC-72 | 15, 16, 25 | manual demo (stage G, checklist in `server/docs/ci-export.md`) |
| AC-73 | 15, 25 | manual demo |
| AC-74 | 12, 25 | `redact.test.ts`; manual demo |
| AC-75 | 22, 25 | `ci-ingest.it.test.ts`; manual demo |
| AC-76 | 25 | manual demo (ruleset state in evidence) |
| AC-77 | 4, 9, 11, 22, 24 | `ci-scope.it.test.ts`; `ci-installations.it.test.ts` |
| AC-78 | 27 | `helpers.test.ts` (wizard); `ExportWizard.test.tsx` |
| AC-106 | 10, 27, 28 | `ExportWizard.test.tsx`; `ci-export.test.ts` |
| AC-79 | 14, 15 | `llm-guard.test.ts`; `run.test.ts` |
| AC-80 | 23, 24, 31, 32 | `ci-runs-read.it.test.ts`; `CiRunsTable.test.tsx` |
| AC-107 | 23, 24, 31, 32 | `ci-runs-read.it.test.ts`; `CiRunsTable.test.tsx` |
| NFR-01 | 7, 11, 21, 22 | `ci-export.it.test.ts`, `ci-ingest.it.test.ts` (MockLLM 0 calls) |
| NFR-02 | 14, 15 | `llm-guard.test.ts`; `run.test.ts`; manual demo tokens |
| NFR-03 | 3, 18, 21, 22 | `ci-ingest-rules.test.ts`; `ci-ingest.it.test.ts` (3 × 30 runs) |
| NFR-04 | 19, 22 | `ci-artifact-zip.test.ts`; existing adapter tests |
| NFR-05 | 32 | `CiRunsView.test.tsx` (fake timers) |
| NFR-06 | 23 | `ci-runs-read.it.test.ts` (5 000 rows, 300 ms) |
| NFR-07 | 21, 22 | `ci-ingest.it.test.ts` (captured logs); existing adapter NFR-07 test |
| NFR-08 | 10, 11, 21, 22 | `ci-export.it.test.ts`, `ci-ingest.it.test.ts` (captured log lines) |
| NFR-09 | 3, 8, 10 | `github-ci-adapter.test.ts` (counting fetch); `ci-export.it.test.ts` |
| NFR-10 | 2 | existing `ci-workflow.test.ts`; `ci-workflow-rules.test.ts` |

### Execution mode (ask the user before implementation)
Recommended: multi-agent — there are four pairs of real, independent work in different packages that share no file
and touch no `vendor/shared`, schema, migration, `package.json`/lock or e2e: server vs agent-runner, and server vs
client. A single agent would also work, but the run would be roughly twice as long.
Parallel groups:
- G1 ∥ G3, then G2 ∥ G6 (G3 may also continue beside G2). All four run before the precondition.
- Then the precondition PR is merged and the branch is updated from `main` (user / main session).
- G4 ∥ G7, then G5 ∥ G7 if G7 is still running (G4 → G5 stay sequential in `server/`).
- G8 alone, after feature A is merged and the branch is updated from `main`.
At most two groups run at once. Question for the user: single agent, or multi-agent with these pairs?

### Commit plan
| group | steps | package | commit message (with AC-IDs) | may run beside |
|---|---|---|---|---|
| G1 | 1, 2, 3, 4 | server | feat(ci): error codes, workflow validator, GitHub mock options, repos lookup (AC-17, AC-83, AC-90, AC-06, AC-25, AC-14) | G3 |
| G2 | 5, 6, 7, 8, 9, 10, 11 | server | feat(ci): preview, install PR and zip export routes (AC-01–AC-06, AC-15, AC-17, AC-20–AC-27, AC-90, AC-96, AC-97, AC-104, NFR-09) | G3, G6 |
| G3 | 12, 13, 14, 15, 16 | agent-runner | feat(agent-runner): artifact v2, failure artifact, caps and redaction (AC-28–AC-34, AC-79, AC-81, AC-82, AC-85, AC-89, NFR-02) | G1, G2 |
| G4 | 17, 18, 19, 20, 21, 22 | server | feat(ci): pull ingest of GitHub Actions results (AC-35–AC-51, AC-84, AC-86–AC-88, AC-94, AC-101–AC-103, NFR-03, NFR-04, NFR-07) | G7 |
| G5 | 23, 24, 25 | server | feat(ci): CI runs read routes and module doc (AC-41, AC-43, AC-53–AC-55, AC-59, AC-77, AC-80, AC-107, NFR-06, AC-72–AC-76) | G7 |
| G6 | 26, 27, 28, 29, 30 | client | feat(ci): export wizard and agent CI tab (AC-04, AC-06, AC-13–AC-26, AC-62, AC-64–AC-71, AC-78, AC-92, AC-93, AC-97, AC-100, AC-104–AC-106) | G2 |
| G7 | 31, 32, 33, 34 | client | feat(ci): CI Runs page, nav entry, CI tab run history (AC-52–AC-63, AC-65, AC-69, AC-80, AC-94, AC-95, AC-98, AC-99, AC-107, NFR-05) | G4, G5 |
| G8 | 35 | client | feat(ci): open CI traces in the shared run trace drawer (AC-61, AC-43) | none |

Group-end checks:
- **server groups:** `pnpm typecheck`; `DATABASE_URL=postgres://devdigest:devdigest@127.0.0.1:1/devdigest pnpm exec vitest run --exclude '**/*.it.test.ts'`;
  `pnpm arch:check`; `node .claude/skills/onion-architecture/scripts/check-layers.mjs` (repo root); plus the group's own
  `*.it.test.ts` files when a step could only be proven that way (G2: `ci-installations`, `ci-export`; G4:
  `ci-installations`, `ci-ingest-store`, `ci-ingest`; G5: `ci-runs-read`, `ci-scope`).
- **agent-runner:** `pnpm typecheck`; `pnpm test`; `pnpm build`.
- **client:** `pnpm typecheck`; `pnpm test` (includes `src/lib/architecture.test.ts` and `shared-imports.test.ts`).

### Test plan
- Per step: the files in each step's `verify`.
- Per group: the package suites above.
- End of run (`/run-plan`):
  - `server/` `DATABASE_URL=… pnpm exec vitest run .it.test` (Docker), `pnpm verify:l06`;
  - `client/` `pnpm test`; `agent-runner/` `pnpm test && pnpm build`; `reviewer-core/` `npm test` (it imports the
    changed mocks);
  - the overlap check `git -C ../devdigest-ci diff --name-only main...`, which must list no A-owned path. This session
    must not read the sibling worktree, so the main session compares the two lists.
  - No e2e flows (spec Non-goal).
- Manual browser checks on the worktree's own stack (PG 5435, API 3301, web 3300; never `dev.sh`; for an isolated DB
  `E2E_PG_CONTAINER=devdigest-ci-e2e-pg E2E_PG_PORT=5445 E2E_API_PORT=3311 E2E_WEB_PORT=3310 ./scripts/e2e.sh`):
  AC-04, AC-13, AC-16, AC-52, AC-53, AC-59, AC-61 (after A), AC-67, AC-94. Stage G runs the Demo runbook (AC-72 …
  AC-76) with `deepseek/deepseek-v4-flash` within the $2 budget.
- New tests are named `AC-NN: …` / `NFR-NN: …` after the criterion they prove. Docker is needed for every
  `*.it.test.ts`.
- Test files (server):
  - unit: `ci-error-codes`, `ci-workflow-rules`, `github-mock-ci`, `ci-installation-rules`, `ci-runner-bundle`,
    `ci-generate-files`, `ci-export-gateway`, `ci-export`, `ci-routes-smoke`, `ci-ingest-rules`, `ci-artifact-zip`,
    `ci-refresh`, `ci-run-status`;
  - integration: `ci-installations.it`, `ci-export.it`, `ci-ingest-store.it`, `ci-ingest.it`, `ci-runs-read.it`,
    `ci-scope.it`.
- Test files (agent-runner): `context`, `redact`, `artifact`, `llm-guard` (new), `run`, `manifest` (extended).
- Test files (client): wizard, CI tab and CI Runs component tests, helpers tests, `api.test.ts`, `nav.test.ts`.
- Owners: agent-runner tests stay with the implementer (root insight: test-writer cannot write into that package).
- Server `test/**` is not type-checked by `pnpm typecheck` (server insight). Type-check the new test files once with
  a temporary `tsconfig` that includes `test`, and read only the errors in the files you touched.

### Recommendations
- Delete stale `.devdigest/skills/*.md` of a replaced or re-exported agent in the same commit (only the manifest
  deletion is required by AC-27). A spec line would make this explicit.
- Store a prompt hash next to `agent_version` in the manifest and installation, so you can tell whether a re-export is
  needed. Today linking or reordering skills does not raise the version (server insight 2026-12-17).
- Proposal P-1 (`persist-credentials: false` on checkout) costs one line in `workflow.ts` and the validator. It is
  worth adding to the spec.
- Give `CiInstallation` a `last_run_at` field. The CI tab can then stop deriving it from the newest 50 runs (step 34).

### Risks, assumptions, open questions
- **Precondition dependency:** G4, G5, G7 and G8 cannot start until the follow-up PR is merged and the branch is
  updated. Migration number 0020 is provisional (coordinate with SPEC-04).
- **Ownership deviations:** `client/src/lib/api.ts` (additive `apiFetchBlob`) and `server/docs/ci-export.md` are not in
  the spec's B-owned list. Neither is in A's list. Confirm with the user. Without `apiFetchBlob`, the zip button needs
  another channel (for example a client-built store-only zip).
- **Assumptions:**
  - **Skills:** "linked skill" (AC-03) means linked and enabled skills in prompt order (`promptSkillsFor`), so CI
    sends what the studio sends.
  - **AC-01 read-back:** the server test validates the YAML with the same `AgentManifest` schema. The runner test
    loads a fixture in the same format. No cross-package import is used.
  - **Token estimate:** AC-79 counts `ceil(chars / 3)` input tokens, because the runner has no tokenizer and no new
    dependency is allowed. This is conservative: it may refuse a diff slightly under 100 000 real tokens.
  - **Runner bundle:** files are read as UTF-8 text. ncc emits only JS (and possibly a `.map`).
  - **Runner directory:** defaults to `../agent-runner/dist` relative to the API's working directory (`server/`).
  - **Request validation:** `confirm_replace` missing, and a `base` different from the default branch, are refused
    with `validation_error` (422). The spec defines no code for these.
  - **Conclusions:** `neutral`, `action_required`, `stale` and `startup_failure` produce seen records.
  - **Replacement:** only other agents' `merged` installations become `replaced` when a new export merges. An older
    installation of the same agent stays `merged` and in the history.
  - **Zip response:** a Buffer reply bypasses the zod serializer of the `export-ci` route. If it does not, the zip goes
    out from a second route under the same module (test in step 11).
- **Not done:** the pinned action SHAs (`constants.ts`) are not re-verified against the release tags. Step 25 lists
  the manual check for stage G (foundations security item 3).
- **Not verifiable here (stage G):**
  - the runs listing answer before the first run (AC-84);
  - the refused `GITHUB_TOKEN` approval status code (avoided by AC-81);
  - the required-check context name (AC-12, AC-73);
  - whether Workflows write is needed for the git-data commit;
  - whether artifact metadata reports `digest` and the signed-URL redirect behaves as tested (AC-38, AC-101, AC-39).
- **Notes:**
  - **Route-name comments:** the `eval-ci.ts` comments (`/agents/:id/export-ci/files`, `/ci/runs/refresh`) differ
    from the spec routes. The plan follows the spec, and the follow-up PR fixes the comments.
  - **Out of scope, SPEC-04:** `GET /runs/:id/trace` (`server/src/modules/reviews/routes.ts:120`) loads a trace by id
    without the workspace id. CI traces are served through it.
- **Possible new lessons** for the insights files after the run:
  - whether a Buffer reply bypasses a zod response schema;
  - fflate streaming `Unzip` for a single-entry guard;
  - the `GITHUB_RUN_ATTEMPT` and `run_attempt` mapping;
  - the debounced server-side YAML validation pattern in the client.

### For reviewers
- architecture:
  - **Rings:** `ci/domain` imports only `kernel/`; use cases take named ports (no `Container`); the facade adapters
    live in `ci/index.ts`.
  - **Workspace scoping:** every installation query joins `agents.workspace_id`.
  - **Routes:** every route has a `response` schema (zip branch excepted, asserted by a test). The read model is the
    only cross-table reader.
  - **Ownership:** no file under `reviews/**`, `vendor/shared`, schema or migrations changed. Shared-file edits (`nav.ts`,
    `shell.json`, `render.tsx`) add only B entries.
- security:
  - **Install branch:** commits go only to `devdigest/ci`, with the base taken from GitHub, never from input.
    `resetToBase` is set only without an open PR, and the adapter guard stays.
  - **Workflow override:** it passes the validator before preview, commit and zip, including when the UI is bypassed.
  - **Artifacts:** single exact entry, size caps counted while inflating, digest check, no token on the redirect, job
    URL only from metadata and only `https://github.com/`, text cleaning.
  - **Logs:** no token and no PR or finding text, in the API and in the runner (redaction, `post_error`).
  - **Runner:** never `APPROVE`; key absence handled before any model call.
  - **Not covered here:** the pinned SHAs are not re-verified (stage G), and `GET /runs/:id/trace` is not scoped
    (SPEC-04).
