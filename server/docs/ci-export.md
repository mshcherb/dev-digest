# CI export and pull ingest

How the `ci` module (`server/src/modules/ci/`) works today: how an agent is exported into a repository as a
GitHub Actions review, how the studio pulls the results back, which rules decide whether a result is stored, the
budgets, the error codes, and the manual checklist for stage G (the demo on `mshcherb/dev-digest`). Spec:
`specs/2026-12-23-export-to-ci/spec.md`; plan: `specs/2026-12-23-export-to-ci/plan.md`.

State of the code: the export, the pull ingest and the read routes (`GET /ci/runs`, `GET /ci/runs/:id`, derived status,
cursor) are all in the branch `feat/export-to-ci`. Nothing here says the branch is merged or released.

The module has the onion rings `domain/`, `application/`, `infrastructure/`, `http/`. Its factory is
`server/src/modules/ci/index.ts:54` (`createCiModule`); `server/src/composition.ts:143` fills it with the agents and
repos facades and `() => container.github()`. The bundled runner that runs in the target repository is a separate
package, `agent-runner/` (see `agent-runner/CLAUDE.md`).

## Routes

All routes take the workspace from `getContext` and pass it to every query (`server/src/modules/ci/http/routes.ts:34`).

| Route | Use case | What it does |
|---|---|---|
| `POST /agents/:id/ci-files` | `GenerateCiFiles` | files for the preview, nothing is written (`routes.ts:36`) |
| `POST /agents/:id/export-ci` | `ExportCi` | `action: 'open_pr'` commits and opens a PR, `action: 'zip'` returns a zip (`routes.ts:54`) |
| `GET /agents/:id/ci-installations` | `ListAgentInstallations` | installations of one agent (`routes.ts:80`) |
| `GET /ci/installations?repo=owner/name` | `ListRepoInstallations` | installations of one repository (`routes.ts:86`) |
| `POST /ci/refresh` | `RefreshCiRuns` | one pull ingest for the workspace (`routes.ts:95`) |
| `GET /ci/runs` | `ListCiRuns` | one page of stored CI runs (`routes.ts:106`) |
| `GET /ci/runs/:id` | `GetCiRun` | one run with findings, dependencies, digest status (`routes.ts:122`) |

`target` is any string in the body and defaults to `gha`; anything else answers `ci_target_unsupported`
(`server/src/modules/ci/http/schemas.ts:8`, `routes.ts:28`).

## Export flow

```mermaid
sequenceDiagram
  participant UI as Wizard
  participant R as export-ci route
  participant G as GenerateCiFiles
  participant DB as ci_installations
  participant GH as GitHub (PAT)
  UI->>R: POST export-ci (repo, action, post_as, triggers, confirm_replace)
  R->>G: generate files (same code as preview)
  G-->>R: manifest, skills, memory, workflow, runner files
  alt action = zip
    R-->>UI: application/zip, no GitHub call, nothing stored
  else action = open_pr
    R->>DB: list installations of the repository
    Note over R: other agent live and no confirm_replace: 422
    R->>GH: repo info, find open PR on devdigest/ci
    R->>GH: commit to devdigest/ci
    R->>GH: open PR (only when none is open)
    R->>DB: create installation (pr_open)
    R-->>UI: installation, files, pr_url
  end
```

Legend: solid arrows are calls, dashed arrows are replies. Not rendered, checked by reading.

Steps, in code order (`server/src/modules/ci/application/export-ci.ts:60`):

1. **Generate.** The same `GenerateCiFiles.execute` serves preview, zip and PR, so the three cannot differ
   (`export-ci.ts:62-69`). It refuses a non-`openrouter` agent with `ci_provider_unsupported`, refuses a repository
   that is not imported with `not_found`, and runs an edited `workflow_override` through the workflow validator
   (`generate-files.ts:60-67`). Skills are the agent's linked and enabled skills in prompt order, written as
   `.devdigest/skills/<slug>.md`; the manifest is `.devdigest/agents/<slug>.yaml`; `.devdigest/memory.jsonl` is empty
   (`generate-files.ts:69-91`, paths in `domain/constants.ts:11-27`). The runner files come from
   `agent-runner/dist` (`index.ts:52`, `infrastructure/fs-runner-bundle.ts:19`).
2. **Zip.** No repository call and no stored row. The reply is a `Buffer` with `content-disposition`
   `devdigest-ci-<repo name>.zip`; the zod `response` schema only covers the JSON branch
   (`routes.ts:53-75`, `export-ci.ts:44-47`).
3. **Replace check.** Pending or merged installations of other agents in the same repository need
   `confirm_replace: true`, else `validation_error` ("confirm_replace required"), before any GitHub call
   (`export-ci.ts:77-81`, `domain/installation.ts:44-49`).
4. **Base check.** `base`, when given, must equal the default branch that GitHub reports, else `validation_error`
   (`export-ci.ts:84-87`). The server never takes a branch name from the caller: the install branch is the constant
   `devdigest/ci` (`domain/helpers.ts:7`, `infrastructure/github-export.gateway.ts:45`).
5. **Commit.** One git-data commit with the files and the deletion of other live agents' manifests, so
   `.devdigest/agents/` holds one manifest (`export-ci.ts:89-97`, `installation.ts:55-64`). When no PR is open the
   branch restarts from the base (`resetToBase`, force update); when one is open it only gets a new commit on top
   (`server/src/adapters/github/octokit.ts:304-320`, `353-360`). The reset is allowed only for a branch that starts
   with the reset prefix and is not the base (`server/src/adapters/github/commit-guard.ts:15-24`).
6. **Open PR.** The open PR on `devdigest/ci` is reused, else one is opened (`export-ci.ts:111-120`). If opening
   fails, the commit is already on GitHub: a `failed` installation with the error text is stored (tokens replaced by
   `***`, 500 characters) and the error is rethrown (`export-ci.ts:121-135`, `storableError` at `38-41`).
7. **Store.** A `pr_open` installation with PR URL and number. The workflow version is the highest stored for that
   repository plus 1, under an advisory lock per workspace and repository
   (`export-ci.ts:137-143`, `infrastructure/drizzle-installation.repository.ts:23-55`). One `ci export` log line
   carries ids and the PR URL only (`export-ci.ts:145-148`).

Errors up to and including the commit store nothing (`export-ci.ts:83`).

### What the generated workflow guarantees

`server/src/modules/ci/domain/workflow.ts:97-155` builds `.github/workflows/devdigest-review.yml`:

- event `pull_request` with types from the whitelist `opened`, `synchronize`, `reopened`, default
  `opened` + `synchronize` (`domain/constants.ts:35-39`);
- `permissions` exactly `contents: read` and `pull-requests: write` (`constants.ts:53-56`);
- job id `review`, name `DevDigest Review`, `timeout-minutes: 10`, `concurrency` per PR number with
  `cancel-in-progress` (`workflow.ts:106-115`);
- fork guard `github.event.pull_request.head.repo.full_name == github.repository` (`constants.ts:69`): a same-repo
  check, because `head.repo.fork` is true for every PR of a repository that is itself a fork;
- action SHAs pinned with the release in a comment (`constants.ts:76-92`);
- the step `trusted-config` restores `.devdigest/` from the base commit; when the base has no `.devdigest/runner`
  it prints the notice "DevDigest is not installed on the base branch yet: merge the setup PR first", sets
  `trusted=false`, and the review step is skipped (`workflow.ts:66-79`, `139-147`);
- the only secret is `secrets.OPENROUTER_API_KEY`; the job token is `github.token`
  (`constants.ts:59-61`);
- the upload step runs with `if: always()` and uploads `devdigest-result.json` as artifact `devdigest-result`
  (`workflow.ts:149-154`).

The validator that checks an edited workflow has one rule per item above (ids `permissions`, `concurrency`,
`base_config_restore`, `pinned_actions`, `upload_always`, `run_expressions`, `fork_guard`, `timeout`,
`self_hosted`, `secrets`, `forbidden_trigger`, `yaml_parse`); a violation is `ci_workflow_invalid` with the list in
`details.rules` (`domain/workflow-rules.ts`, `infrastructure/workflow-yaml.ts:30`). Every broken rule is reported,
none stops the others (`workflow-rules.ts:253-268`). The rules are deny by default:

- **Fork guard.** Every job needs an `if` that is a string equal to
  `github.event.pull_request.head.repo.full_name == github.repository` after whitespace is collapsed, optionally
  inside one `${{ }}` wrapper that spans the whole string. Anything else fails, including `GATE && other`, the
  reversed comparison, the old `head.repo.fork == false` and a missing `if` (`workflow-rules.ts:186-191`, `220-222`).
- **No expressions where a shell reads them (`run_expressions`).** No `${{` in a step `run:`, in a step `shell:`,
  nor in `defaults.run.shell` or `defaults.run.working-directory` at workflow or job level; values go through `env`
  (`workflow-rules.ts:158-168`, `197-208`, `211-213`).
- **No reusable workflows.** A job with `uses` is refused under the rule id `pinned_actions` (`workflow-rules.ts:214-219`).
  A step `uses` must be `owner/repo@<40 hex>`, and a step that uses `actions/upload-artifact@` needs `if: always()`
  (`workflow-rules.ts:38`, `144-156`).
- **Permissions.** A top-level block is required; only `contents: read`, `pull-requests: read|write` and
  `actions: read` are allowed, and a string such as `write-all` is refused (`workflow-rules.ts:31-35`, `83-108`).
  This is wider than what the generator writes (above).
- **Other.** `timeout-minutes` at most 10, no `self-hosted` in `runs-on`, only `secrets.OPENROUTER_API_KEY` and no
  `secrets: inherit`, concurrency grouped by `pull_request.number` with `cancel-in-progress: true`, and the events in
  `FORBIDDEN_TRIGGER_EVENTS` refused (`workflow-rules.ts:223-247`, `110-125`, `258-262`; `constants.ts:45`, `95`).

### What the runner does in CI

- No `OPENROUTER_API_KEY`: no model call, a `failed` artifact (`agent-runner/src/run.ts:123-126`).
- A diff over 100 000 estimated tokens (`ceil(chars / 3)`) fails before the model call; each structured call has
  `maxTokens` 16 000 and at most 2 re-asks (`agent-runner/src/llm-guard.ts:5-36`).
- It never posts `APPROVE`: an approve event becomes `COMMENT` (`run.ts:161-166`).
- The artifact is written before posting; a failed post keeps `status: succeeded` and records `post_error`
  (`run.ts:188-203`). The exit code is 1 when the deterministic gate triggered (`run.ts:205-208`) and also after any
  hard failure (manifest, missing key or token, diff fetch, model error), where a `failed` artifact is written
  first (`run.ts:214-227`); both make the check red.
- Artifact limits: at most 100 findings, most severe first, titles 300 and long texts 4 000 characters, error text
  500 (`agent-runner/src/artifact.ts:7-14`, `65-81`). Counts (`critical`, `warning`, `suggestion`,
  `findings_count`) cover all findings, not only the kept ones (`artifact.ts:107-136`).
- Log lines, errors and `post_error` pass through `redact`, which replaces the values of `OPENROUTER_API_KEY` and
  `GITHUB_TOKEN` with `***` (`agent-runner/src/redact.ts:5-19`, `index.ts:43`).

## Pull ingest

`POST /ci/refresh` has no body. GitHub does not call the server; the studio asks GitHub. The result is
`{ repos_checked, stored, skipped, rejected, rejects[], errors[] }` (`refresh-ci-runs.ts:69`).

One refresh at a time per workspace, kept in memory: a second request gets the promise of the running one
(`application/refresh-ci-runs.ts:46-65`). Across API instances this does not hold (one API per DB is assumed).

```mermaid
flowchart TD
  A["installations pr_open or merged, grouped by repository"] --> B["sync export PR state: merged, closed"]
  B --> C["list newest 30 completed runs of the workflow"]
  C -->|"404"| Z["no runs yet, no error"]
  C --> D["drop known runs: stored or seen"]
  D --> E{"conclusion"}
  E -->|"skipped or unknown"| S["seen record, no artifact call"]
  E -->|"success, cancelled, failure, timed_out"| F{"run metadata rules and linked installation"}
  F -->|"broken"| X["failed row: Rejected by ingest"]
  F -->|"ok"| G{"budget left"}
  G -->|"no"| W["stop this refresh, rest waits"]
  G -->|"yes"| H["list artifacts of the run"]
  H -->|"none: success or cancelled"| S
  H -->|"none: failure or timed_out"| N["failed row: No result artifact"]
  H -->|"expired"| P["seen record, counted skipped, in rejects"]
  H --> I["download, read zip, check digest and schema"]
  I -->|"rule broken"| X
  I -->|"runner status failed"| R["failed row with the runner error"]
  I -->|"ok"| T["run, review, findings, trace in one transaction"]
```

Legend: rectangles are outcomes or steps, diamonds are decisions, "seen record" means a row in `ci_seen_runs` and no
CI run. Not rendered, checked by reading.

Per repository (`refresh-ci-runs.ts:110-245`):

1. **Which repositories.** Only `pr_open` and `merged` installations are polled (`refresh-ci-runs.ts:72`,
   `drizzle-installation.repository.ts:85-89`).
2. **PR state.** Each `pr_open` installation follows its export PR by number: merged becomes `merged` with GitHub's
   `merged_at`, closed without merge becomes `closed`. Merges are applied oldest first; a merge marks other agents'
   `merged` installations `replaced` (`refresh-ci-runs.ts:247-272`, `domain/installation.ts:67-72`).
3. **List.** The newest 30 completed runs of `.github/workflows/devdigest-review.yml`. A 404 is "no runs yet" and is
   not an error (`octokit.ts:481-500`, `refresh-ci-runs.ts:124-126`). Queued and in-progress runs are not listed
   (`status: 'completed'`, `octokit.ts:493`; `selectNewRuns` also drops a null conclusion,
   `domain/ingest-rules.ts:105-112`).
4. **Known runs.** The key is `(workspace, repository GitHub id, run id, attempt)`, looked up in `agent_runs` and in
   `ci_seen_runs` (`drizzle-ci-run.store.ts:18-52`). Every insert is `onConflictDoNothing`, so a second refresh adds
   nothing (`drizzle-ci-run.store.ts:89`, `171`, `191`).
5. **Conclusion.** `skipped` and any unknown conclusion get a seen record and no artifact call; `success` and
   `cancelled` without a result become seen; `failure` and `timed_out` without a result become a failed row
   (`domain/ingest-rules.ts:146-158`, `refresh-ci-runs.ts:155-190`).
6. **Link.** A run is linked to the installation of its repository whose export PR merged most recently at or before
   the run started; none means the rule `no matching installation` (`ingest-rules.ts:173-190`,
   `refresh-ci-runs.ts:162-163`).
7. **Run metadata rules**, before any artifact call (`ingest-rules.ts:161-170`): run repository id equals the
   installation's, head repository id equals the repository id, event is `pull_request`, workflow path is the
   DevDigest workflow.
8. **Artifact rules** after the download (`ingest-rules.ts:196-214`): commit SHA, repository id, run id, attempt,
   agent slug equal the run's and installation's; with a PR list on the run, the artifact's PR number must be one of
   them (an empty list is not cross-checked). A `failed` artifact may leave a field null; a `succeeded` one may not.
9. **Zip rules** (`infrastructure/artifact-zip.reader.ts:41-146`): the zip must be at most 1 MB; the digest, when
   GitHub reports one, must equal the SHA-256 of the downloaded bytes (none reported is accepted and noted); the
   central directory must list exactly one entry named `devdigest-result.json`; encrypted, multi-disk and
   unknown-method entries are corrupt; the entry is inflated in 1 KB steps and stops at 2 MB of real output; the
   text must be JSON and pass `CiResultArtifact`.
10. **Store** (`drizzle-ci-run.store.ts:54-137`): one transaction writes the run (status `done`, source `ci`), a
    review with its findings only when the PR is imported in this workspace right now, and the trace. A PR imported
    later gets no review. Every artifact string passes `cleanText` (NUL and lone surrogates dropped).
    The job link is taken from the run's `html_url` and kept only when it starts with `https://github.com/`
    (`ingest-rules.ts:217-219`).
11. **Sync time.** `last_synced_at` is set on every installation of the repository after the pass, also when the pass
    stopped at a budget (`refresh-ci-runs.ts:243-244`).

A repository that fails (GitHub unreachable, token without Actions read, store error) adds an entry to `errors[]`
with a hint about the Actions (read) permission; the other repositories go on and nothing stored is touched
(`refresh-ci-runs.ts:82-88`). One `ci refresh: repository checked` log line per repository carries counts, rule
names and duration, never run content (`refresh-ci-runs.ts:94-104`).

### Rejection rules

A rejected run is stored as a failed run with the text `Rejected by ingest: <rule>`
(`ingest-rules.ts:235`) and counted under `rejected` and in `rejects[]` (`refresh-ci-runs.ts:140-152`).

| Rule text | Check |
|---|---|
| `no matching installation` | no linked installation (`ingest-rules.ts:81`) |
| `repository id does not match the installation` | run metadata |
| `head repository differs from the repository` | run metadata (also a null head repository) |
| `event is not pull_request` | run metadata |
| `workflow path is not the DevDigest workflow` | run metadata |
| `commit SHA does not match the run` | artifact |
| `artifact repository id does not match the run` | artifact |
| `artifact run id does not match the run` | artifact |
| `artifact attempt does not match the run` | artifact |
| `agent slug does not match the installation` | artifact |
| `pull request is not one of the run` | artifact |
| `result does not match the schema` | zip content |
| `result is not valid JSON` | zip content |
| `zip must hold only devdigest-result.json` | zip layout |
| `zip cannot be read` | corrupt, encrypted, ZIP64 or multi-disk |
| `zip is larger than 1 MB` | download or declared size |
| `result is larger than 2 MB` | inflated size |
| `digest does not match the download` | digest |
| `artifact not found` | download answered 404, or the redirect target is not an https URL |

The last rule is not in the spec's list. The adapter raises it for a 404 and also for a missing, unparsable or
non-https `Location` on the redirect (`octokit.ts:576`, `583-584`; mapped at `refresh-ci-runs.ts:205`).

Other outcomes are not rejections:

- **Expired artifact** (`expired` flag or download 410): no CI run; a seen record; counted under `skipped` and
  listed in `rejects[]` with reason `artifact expired` (`refresh-ci-runs.ts:191-206`). `rejected` does not
  include it.
- **No artifact** after `failure` or `timed_out`: a failed run `No result artifact (conclusion: <conclusion>)`,
  counted under `stored` (`refresh-ci-runs.ts:177-188`, `ingest-rules.ts:237`).
- **Runner reported failure** (`status: failed`): a failed run with the runner's error text, counted under `stored`
  (`refresh-ci-runs.ts:219-231`).

### Budgets

Shared by all repositories of one refresh (`ingest-rules.ts:5-11`, `114-136`):

| Budget | Value |
|---|---|
| runs listed per repository | 30 |
| artifact listings per refresh | 30 |
| artifact downloads per refresh | 20 |
| zip size | 1 MB (`1024 * 1024` bytes) |
| inflated result | 2 MB |
| GitHub call timeout (adapter) | 30 s (`octokit.ts:26`) |
| `GET /ci/runs` page | 50 rows plus one look-ahead (`drizzle-ci-runs.read-model.ts:13`) |

A run that finds no budget left ends the loop of that repository; the rest waits for the next refresh. The check is
`!budget.canDownload() || !budget.takeListing()`, done before the artifact listing
(`refresh-ci-runs.ts:169-170`). The zip is read as a stream and stops past the cap; a declared `content-length` over
the cap is refused before reading (`octokit.ts:586-603`). The artifact download takes two hops by hand: the token goes
on the first request only, the redirect target is fetched without it and with `redirect: 'error'`
(`octokit.ts:540-582`). There is no host allowlist for the redirect, only the `https:` check.

## Reading the stored runs

- **Status** is derived, never stored: `failed` stays `failed`; `done` with at least one finding is `succeeded`,
  with none `no_findings` (`domain/ci-run-status.ts:5-8`). Only `done` and `failed` rows of source `ci` are listed
  (`drizzle-ci-runs.read-model.ts:28-35`).
- **Paging.** Newest first by `(ran_at, id)`, keyset cursor, opaque and URL-safe; a cursor this module did not
  produce is `validation_error` "Invalid cursor" (`list-ci-runs.ts:19-20`, `domain/ci-run-cursor.ts:11-25`).
  Filters: `since` (ISO time with offset), `agent` (uuid), `repo`, `status`, `cursor` (`http/schemas.ts:15-21`).
  An `agent` of another workspace is `not_found` (`list-ci-runs.ts:22`).
- **Detail.** `GET /ci/runs/:id` answers `not_found` for an unknown or foreign id
  (`get-ci-run.ts:8-12`, `drizzle-ci-runs.read-model.ts:50-56`). It returns findings (CRITICAL first), the
  dependencies from the trace, and `digestStatus`.
- **Severity counts.** When the run has a review, counts come from its stored findings. When the PR was not imported
  (no review) they exist only in the trace log line `Severity counts: critical=N warning=N suggestion=N`, which
  `GET /ci/runs` parses back; a trace without that line gives zeros
  (`read-model.ts:124-153`, `domain/ci-trace-log.ts:14-27`, written at `infrastructure/ci-trace.mapper.ts:15`).
  Do not change that text without changing the reader: they share `domain/ci-trace-log.ts`. The line holds the
  runner's counts over all findings, while a stored review holds at most the 100 findings of the artifact.
- **Digest status.** `matched` when the trace has the line "Artifact digest matches the downloaded zip (sha256)",
  else `unavailable` (`ci-trace-log.ts:11-12`, `29-30`).
- **Trace.** A CI trace has source `ci`, empty prompt sections and `grounding: 'n/a (CI)'`
  (`ci-trace.mapper.ts:17-44`). It is served by `GET /runs/:id/trace` of the reviews module, which calls
  `getContext` but passes no workspace id to `getRunTrace` (`server/src/modules/reviews/routes.ts:120-125`), so that
  route is not workspace-scoped. This is outside this feature (SPEC-04); a run id alone opens a trace.

## Error codes

Mapping lives in `server/src/http/error-status.ts`; the envelope is `{ error: { code, message, details } }`
(`server/src/app.ts:191-196`).

| Code | HTTP | Raised for |
|---|---|---|
| `validation_error` | 422 | body or query fails the schema (`app.ts:156-165`); `owner/name` malformed (`domain/helpers.ts:14`); `confirm_replace required` (`export-ci.ts:80`); `base` is not the default branch (`export-ci.ts:86`); `Invalid cursor` (`list-ci-runs.ts:20`) |
| `not_found` | 404 | agent, repository (not imported) or CI run unknown or in another workspace (`generate-files.ts:58`, `64`; `get-ci-run.ts:10`; `list-ci-runs.ts:22`) |
| `ci_target_unsupported` | 400 | `target` other than `gha` (`routes.ts:29`) |
| `ci_provider_unsupported` | 400 | agent provider is not `openrouter` (`generate-files.ts:61`) |
| `ci_workflow_invalid` | 422 | edited workflow breaks a validator rule; rules in `details.rules` (`workflow-yaml.ts:30`) |
| `ci_runner_bundle_missing` | 409 | `agent-runner/dist` missing or has no `index.js`; message says to run `pnpm build` in `agent-runner` (`fs-runner-bundle.ts:8-10`, `29`) |
| `github_permission_missing` | 400 | export only: GitHub answered 403, 404 or 422 to a repo, commit or PR call; the message lists the PAT permissions Contents, Pull requests, Workflows (read and write) and Metadata (read) (`github-export.gateway.ts:8-19`) |
| `config_error` | 500 | no `GITHUB_TOKEN` configured (`server/src/platform/container.ts:132`) |
| `internal_error` | 500 | any other failure that reaches the handler, such as an unexpected GitHub status on export or a store error outside a refresh (`app.ts:197-207`) |

`POST /ci/refresh` does not raise GitHub errors: they go into `errors[]` per repository
(`refresh-ci-runs.ts:84-88`). The CI codes are declared in `server/src/kernel/errors.ts:48-52` and mapped at
`error-status.ts:48-52`.

## Demo checklist (stage G, manual)

Repository `mshcherb/dev-digest`. These steps belong to the stage-G session and the user; nothing here was run when
this file was written. Tick each item and keep the screenshots or links as evidence. Spec: "Demo runbook"
(`specs/2026-12-23-export-to-ci/spec.md:868-893`).

Before the steps: `pnpm build` in `agent-runner` (else `ci_runner_bundle_missing`), a fine-grained PAT with the
permissions of `GITHUB_PERMISSION_MESSAGE`, and the agent on provider `openrouter`.

| # | Step | Criterion | Evidence |
|---|---|---|---|
| 1 | Configure the exported agent: provider `openrouter`, model `deepseek/deepseek-v4-flash` (spec cites `server/src/db/seed.ts:16`), fail-on `critical`, post as GitHub review | - | agent screen |
| 2 | Export through the wizard. Read the export PR by hand: permissions, triggers, fork guard, base-config step, secret use. The PR's own run must end green with the "merge the setup PR first" notice | AC-91 (manual part) | PR link, run log with the notice |
| 3 | In the repository's Settings, Secrets and variables, Actions: add `OPENROUTER_API_KEY`. Leave "Allow GitHub Actions to create and approve pull requests" off: the runner never approves (`run.ts:162-166`) | - | secret listed (name only) |
| 4 | Merge the export PR into `main`. This puts the workflow and runner into `main`; reverting after the demo is allowed | - | merge commit |
| 5 | Open a new same-repo test PR with a planted CRITICAL bug (not from a fork). Older open PRs get the check only after a new push or reopen | AC-72 | bot review on the PR, event `COMMENT` or `REQUEST_CHANGES`, the DevDigest Review check ran |
| 6 | Enable a ruleset on `main` that requires the DevDigest check, only for the demo. The required name is the one shown in the PR status box after the first run, and must differ from `devdigest/self-review` | AC-73, AC-12 (manual part) | red check, merge button blocked, ruleset screenshot |
| 7 | Refresh CI Runs; compare the row with the Actions run page; search the run log and `devdigest-result.json` for the key prefix, `ghs_` and `github_pat_` | AC-75, AC-74 | row against run page; search result |
| end | Disable the ruleset and record its state | AC-76 | ruleset state screenshot or settings export |

Criteria in full:

- **AC-72.** After the export PR is merged and the key is set, a new same-repo test PR gets the agent's GitHub review,
  never `APPROVE`.
- **AC-73.** With the ruleset active, a PR with a CRITICAL finding and exported fail-on `critical` ends the check as
  failed and GitHub blocks the merge. The failure comes from the runner exit code 1 when the gate triggers
  (`run.ts:205-208`).
- **AC-74.** The run log and the downloaded artifact hold no value of `OPENROUTER_API_KEY` or a GitHub token.
- **AC-75.** CI Runs shows repository `mshcherb/dev-digest`, the test PR, a commit SHA equal to that run's PR head
  SHA, and a working job link (kept only for `https://github.com/` URLs, `ingest-rules.ts:217-219`).
- **AC-76.** The ruleset is disabled afterwards and its state is in the evidence.
- **AC-12, manual part.** The job id is `review` and the name `DevDigest Review` (`workflow.ts:112-113`); write down
  the check context GitHub actually shows on the demo PR and confirm it differs from `devdigest/self-review`.
- **AC-91, manual part.** The export PR's own run ends successfully with the notice and uploads no artifact
  (`workflow.ts:66-79`). Whether the upload step then adds no artifact depends on the action's missing-file
  behaviour, which this file did not verify: check the run page.

What the code does with the export PR's own run: it completes before the merge, so no installation is linkable
(a link needs `merged_at` at or before the run start). A refresh that lists it stores a failed run
`Rejected by ingest: no matching installation` for it (`ingest-rules.ts:173-190`, `refresh-ci-runs.ts:162-167`), which
is the "before any merge is rejected" case of AC-50. Expect that row in CI Runs and in `rejects[]`; it is not a bug of
the demo. Not checked end to end.

### Unverified GitHub behaviours

Confirm each one in stage G and write the observed value here or in the evidence. The code's assumption is stated so
the observation can be compared.

| # | Behaviour | What the code assumes | Where | How to confirm |
|---|---|---|---|---|
| 1 | Runs listing for a workflow file that has not run yet (AC-84) | A 404 means "no runs yet"; any other error is a repository error in `errors[]` | `octokit.ts:500`, `refresh-ci-runs.ts:126` | Refresh after the export PR is opened but before the workflow exists on the default branch; note the status code and that `errors[]` is empty |
| 2 | Status code of a refused `GITHUB_TOKEN` approval | None: the runner never sends `APPROVE`, so the code does not depend on it (AC-81) | `run.ts:162-166` | Only for the record; not needed for the demo |
| 3 | Name of the required-check context | "DevDigest Review" (job name; the workflow name is the same) | `workflow.ts:97`, `113` | Read the PR status box after the first run |
| 4 | Whether Workflows write is needed for the git-data commit path | The PAT needs it; a 403, 404 or 422 becomes `github_permission_missing` with that permission in the message | `github-export.gateway.ts:8-19`, `octokit.ts:324-343` | Export once with a PAT without Workflows write and note the outcome of the commit that writes `.github/workflows/devdigest-review.yml` |
| 5 | Artifact `digest` is present, and the signed-URL redirect host | A missing digest is accepted and shown as `digest unavailable`; a present one must match; the redirect target may be any `https:` host | `octokit.ts:535`, `artifact-zip.reader.ts:62-69`, `octokit.ts:566-582` | Open the run in CI Runs: digest status `matched` or `unavailable`; note the host of the artifact `Location` |

### Not done: pinned action SHAs

The SHAs in `server/src/modules/ci/domain/constants.ts:76-92` were not re-verified against the release tags. This is
the check to run (the file's "Not done" item in the plan's risk list):

```
gh api repos/actions/checkout/git/ref/tags/v7.0.1
gh api repos/actions/setup-node/git/ref/tags/v7.2.0
gh api repos/actions/upload-artifact/git/ref/tags/v7.0.2
```

Compare each `object.sha` with the pin below. For an annotated tag, `object.type` is `tag` and the SHA is the tag
object, not the commit: resolve it with `gh api repos/<owner>/<repo>/git/tags/<sha>` and compare the commit SHA it
returns. If any pin differs, change `constants.ts` and the tag in the comment together.

| Action | Pinned SHA | Release in the comment | Result |
|---|---|---|---|
| `actions/checkout` | `3d3c42e5aac5ba805825da76410c181273ba90b1` | `v7.0.1` | not checked |
| `actions/setup-node` | `8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce` | `v7.2.0` | not checked |
| `actions/upload-artifact` | `cf430e030ddbb5b0abf93d22962f4752f3646cd9` | `v7.0.2` | not checked |

## Known limits

- The refresh lock is in memory, per API process (`refresh-ci-runs.ts:46`).
- A run listed after the newest 30 completed runs of a repository is never seen; budgets only delay, the window does not.
- `GET /runs/:id/trace` is not workspace-scoped (see "Reading the stored runs").
- The token estimate of the runner is conservative and may refuse a diff slightly under 100 000 real tokens
  (`agent-runner/src/llm-guard.ts:11-18`).
