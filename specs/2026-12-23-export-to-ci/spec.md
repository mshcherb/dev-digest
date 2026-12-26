# Spec: Export to CI
Spec ID: SPEC-05
Status: approved
Supersedes: none (`ci_installations`, `ci_runs`, `agent_runs.source`, the `eval-ci.ts` CI contracts, `agent-runner/` and the
`ExportWizardSteps` / `LiveLogStream` / `AutoTriggerStatus` UI pieces exist without a `ci` module; this spec gives them behaviour)
Date: 2026-12-24 (folder date 2026-12-23 fixed by the HW7 dispatcher so that it pairs with SPEC-04)
Package(s): server, client, agent-runner

Path deviation: the lab (`docs/homework/hw7/page-1.txt:79`) names `specs/export-to-ci.md`; this repository's convention puts
every new spec at `specs/<YYYY-MM-DD>-<feature>/spec.md` (`specs/README.md`), so this file is the lab's
`specs/export-to-ci.md`, in the same folder date as SPEC-04.

Companion spec: SPEC-04 Multi-Agent Review (`specs/2026-12-23-multi-agent-review/spec.md`). Feature B is built in worktree
`../devdigest-ci` on branch `feat/export-to-ci`; feature A in `../devdigest-review` on `feat/multi-agent-review`. The section
"Shared agreements" below is the SPEC-04 section with five agreed changes (item 2: the dependencies of the ported
files, B's `trace.ts` fields, byte-identical contract copies with an extended copy test, every package green after the
foundations PR; item 4: B's `reviews` / `findings` rows), which the SPEC-04 author applies to SPEC-04 with identical
text.

Deviation from the lab, accepted by the user (2026-12-24): page-1 line 152 and brief B12 / B16 ask for "an authenticated
endpoint". This spec uses a **pull channel** instead: the studio reads GitHub Actions runs and artifacts with its own token
and verifies them against GitHub's run metadata. Page-1 line 152 allows "another verified channel", and the studio runs on
localhost, where GitHub Actions cannot reach an inbound endpoint without exposing the unauthenticated local API.

## Problem and user
A reviewer has tuned an agent in the local DevDigest studio. The agent only runs when that reviewer is at the machine, so a
team cannot rely on it for every PR (page-1 line 134). The user wants to put the agent's versioned configuration into the
repository and have it review every same-repo PR in GitHub Actions, with a red required check on a blocking finding, and
see every CI review back in the studio, linked to the right repository, PR and commit.

The CI channel also closes the lethal trifecta that the local studio did not have: the agent reads an untrusted diff and
may write to a PR (video-1, block B). The export therefore has to keep permissions minimal, keep fork PRs without secrets,
never run PR code with the secret, and go through a reviewed PR instead of a direct write to the default branch.

User: the single local user of the studio (single-user mode), with a GitHub fine-grained PAT stored in the studio and a
repository imported in the workspace. Demo repository: `mshcherb/dev-digest` itself (tracker D-R).

## Goals / Non-goals
Goals
- "Add to CI" on the agent's CI tab opens a four-step Export Wizard (Target → Preview → Configure → Install) for GitHub
  Actions.
- The export writes `.devdigest/agents/<slug>.yaml` (validated by the same `AgentManifest` schema as the runner), the
  agent's skills, an empty `.devdigest/memory.jsonl`, the bundled runner under `.devdigest/runner/` and an editable
  `.github/workflows/devdigest-review.yml`. Install opens a PR from branch `devdigest/ci` or downloads a zip.
- The generated workflow is secure by construction: `pull_request` only, minimal `GITHUB_TOKEN` permissions, a fork
  guard, actions pinned by full SHA, the runner and manifest taken from the base commit, the key only from Actions
  secrets.
- The runner writes a versioned, verifiable result artifact, also when it fails, with no secrets in it.
- The studio pulls and verifies results (repository id, workflow path, event, commit SHA, run attempt, schema, size,
  digest when present) and stores each CI review as an `agent_runs` row with `source = 'ci'`, plus its review, findings
  and trace.
- CI Runs page: repository, PR, agent, verdict, findings, cost, duration, status and job link, with filters, refresh and
  auto-refresh.
- The agent's CI tab: installations, workflow version, history, and "Fail CI on".
- A demo runbook that proves the flow on `mshcherb/dev-digest` (B14, B15, B16).

Non-goals
- CircleCI, Jenkins and Generic CLI targets. Their generators in `multiagents-finish` are not ported, and the wizard does
  not show them (D3, B4).
- A published `devdigest/review-action@v1`. It stays a placeholder that the export never uses (B8, D2).
- An inbound ingest endpoint, webhooks, a GitHub App or OIDC tokens.
- More than one exported agent per repository: a new export replaces the existing agent there.
- Memory content in `.devdigest/memory.jsonl` (later lesson), repo-intel or project-context inputs in CI reviews.
- Reading or checking the value or existence of `OPENROUTER_API_KEY` in the target repository.
- Any change in `server/src/modules/reviews/**`, the multi-run service, the PR page or the PR feed (B11, Shared
  agreements item 4).
- Fork PRs getting a review (they are skipped by the guard).
- `e2e/**` flows; browser checks are manual.

## User stories
Source: lab page-1 lines 134–173, brief B1–B16, G8–G10, V3, V7, V11, video-1 block B, video-5, tracker D-R.
- US-1: As a reviewer, I want "Add to CI" to open a wizard Target → Preview → Configure → Install, so that I can export a
  configured agent to a repository without writing CI files by hand. (AC-13 … AC-19, AC-78)
- US-2: As a reviewer, I want to preview every generated file (manifest, skills, memory, runner, workflow) and edit the
  workflow, so that I know exactly what lands in my repository. (AC-01 … AC-06, AC-16, AC-17)
- US-3: As a reviewer, I want Install to open a PR from `devdigest/ci` or give me a zip, never writing to the default
  branch, so that the export itself goes through review. (AC-20 … AC-27)
- US-4: As a repository owner, I want the generated workflow to have minimal permissions, no secrets for fork PRs, no
  `pull_request_target`, pinned actions and no PR code run with the secret, so that CI does not complete the lethal
  trifecta. (AC-07 … AC-12, AC-33)
- US-5: As a reviewer, I want every same-repo PR reviewed by the agent in GitHub Actions with the result posted the way
  I chose, so that the team gets the review without me. (AC-28 … AC-34, AC-72)
- US-6: As a repository owner, I want "Fail CI on" to make the check fail on a blocking finding, so that a required check
  can block merges. (AC-31, AC-67, AC-68, AC-73)
- US-7: As a reviewer, I want CI results to come back to the studio only through a verified channel tied to the right
  repository, PR and commit, so that a forged or foreign artifact cannot enter my history. (AC-35 … AC-51, AC-75)
- US-8: As a reviewer, I want a CI Runs page with repository, PR, agent, verdict, findings, cost, duration, status and job
  link, so that I can follow every CI review from the studio. (AC-52 … AC-63)
- US-9: As a reviewer, I want the agent's CI tab to show installations, workflow version, history and "Fail CI on", so
  that I know where the agent runs and with which settings. (AC-64 … AC-71)
- US-10: As the course student, I want a demo runbook on `mshcherb/dev-digest`, so that I can prove the flow (red required
  check, run in CI Runs, no secrets) without breaking homework PRs. (AC-72 … AC-76)
- US-11: As a reviewer, I want each CI run's trace to store the manifest version, model, dependencies and commit SHA, so
  that I can explain why a CI result differs from a local one (page-1 line 138). (AC-28, AC-43, AC-59)

## Acceptance criteria (EARS)
Priority tags: (P1) required by the lab or homework, (P2) from the design or videos. `Verify: browser` means a manual
check in the worktree's own stack; feature B adds no e2e flows. `Verify: manual` means a check on GitHub
(Demo runbook).

### Manifest and generated files
- AC-01: (P1) WHEN the export files are generated for an agent, the system shall produce `.devdigest/agents/<slug>.yaml`
  holding the agent's name, slug, version, provider, model, system prompt, skill slugs and fail-on value as they are at
  that moment and the strategy `single-pass` (AC-85), and the file shall pass the same shared `AgentManifest` schema
  that the runner validates with.
  Verify: unit — a generated manifest read back by the runner's manifest loader gives the same values; a manifest
  without `version` or `slug` fails the schema.
- AC-02: (P1) The system shall derive `<slug>` from the agent name: diacritics removed, lowercased, every run of
  characters other than letters and digits replaced by one `-`, leading and trailing `-` removed, and `agent` when
  nothing is left.
  Verify: unit — "Security Reviewer" → `security-reviewer`, "Ünïcode  ++ Bot" → `unicode-bot`, "+++" → `agent`.
- AC-03: (P1) WHEN the agent has linked skills, the system shall produce one `.devdigest/skills/<skill-slug>.md` per
  linked skill, in link order, list their slugs in the manifest, and give two skills whose slugs collide distinct file
  names.
  Verify: unit — two skills named "Auth" and "auth!" give two files and two distinct manifest entries.
- AC-04: (P1) The system shall include an empty `.devdigest/memory.jsonl`, and the Preview shall show the note "Memory
  arrives in a later lesson" for it.
  Verify: unit — file present with empty contents; browser — note shown.
- AC-05: (P1) The system shall include the runner build output of `agent-runner`, built locally on the studio host and
  never committed to this repository, under `.devdigest/runner/` with `.devdigest/runner/index.js` as entry.
  Verify: integration — with a build output directory; files listed; `git ls-files agent-runner/dist` is empty.
- AC-90: (P1) IF the local runner build output is missing, THEN preview, install and zip shall fail with status 409,
  error code `ci_runner_bundle_missing` and the message "Runner bundle not built: run `pnpm build` in agent-runner".
  Verify: integration — without a build output directory; error envelope.
- AC-06: (P1) IF the agent's provider is not `openrouter`, THEN the system shall refuse preview, install and zip with
  status 400 and error code `ci_provider_unsupported`, and the wizard shall show "The CI runner supports OpenRouter
  models only" on the Target step with Continue disabled.
  Verify: integration — an `openai` agent; unit — wizard message.

### Generated workflow
- AC-07: (P1) The generated workflow shall be named `DevDigest Review`, trigger only on `pull_request` with exactly the
  selected activity types, and declare `permissions` exactly `contents: read` and `pull-requests: write`.
  Verify: unit — parsed YAML of generated files for each trigger selection.
- AC-08: (P1) The generated workflow shall run its single job only WHEN
  `github.event.pull_request.head.repo.full_name == github.repository` (the PR head is in this repository), and shall
  contain no `pull_request_target`, `workflow_run`, `issue_comment` or `pull_request_review_comment`
  trigger. Not `head.repo.fork == false`: that flag is true for every PR of a repository that is itself a GitHub fork,
  same-repo PRs included, so the job would never run there (found in the stage G demo, 2026-12-26).
  Verify: unit — job condition present; the old `head.repo.fork` condition fails `fork_guard`; forbidden triggers
  absent.
- AC-09: (P1) The generated workflow shall reference every external action by a full 40-character commit SHA with the
  version as a comment: `actions/checkout` `3d3c42e5aac5ba805825da76410c181273ba90b1` (v7.0.1), `actions/setup-node`
  `8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce` (v7.2.0) with Node 22, and `actions/upload-artifact`
  `cf430e030ddbb5b0abf93d22962f4752f3646cd9` (v7.0.2) uploading a zip artifact (no direct-file upload mode).
  Verify: unit — every `uses:` matches `owner/repo@<40 hex>`; the three SHAs; no `archive: false`.
- AC-10: (P1) The generated workflow shall run the runner, the manifest and the skills from the PR's base commit, never
  from the PR head.
  Verify: unit — workflow steps restore `.devdigest` from the base SHA before the run step.
- AC-91: (P1) IF the base commit has no `.devdigest/runner/`, THEN the job shall end successfully with the notice
  "DevDigest is not installed on the base branch yet: merge the setup PR first", without running the runner and without
  an artifact.
  Verify: unit — the skip branch and its notice; manual — the export PR itself shows the notice (Demo runbook).
- AC-11: (P1) The generated workflow shall pass `OPENROUTER_API_KEY` only from `secrets.OPENROUTER_API_KEY`, the job's
  own token as `GITHUB_TOKEN`, the repository, PR number and post mode as environment values, and shall upload
  `devdigest-result.json` as artifact `devdigest-result` even when the run step fails.
  Verify: unit — env block and `if: always()` upload step; no literal key in any generated file.
- AC-12: (P1) The generated workflow's single job shall have the id `review` and the name `DevDigest Review`, a timeout
  of 10 minutes, and run at most once per PR at a time, cancelling an older in-progress run of the same PR.
  Verify: unit — job id and name, `timeout-minutes: 10`, `concurrency` per PR with cancel-in-progress; manual — the
  check context GitHub shows on the demo PR (expected "DevDigest Review", Unverified, confirmed in stage G) differs from
  `devdigest/self-review`.
- AC-83: (P1) The generated workflow shall pass event data (PR number, head and base SHA, repository) to its steps only
  as `env` values or through the event file, and shall contain no `${{ github.event.* }}` or `${{ github.head_ref }}`
  expression inside a `run:` script.
  Verify: unit — every `run:` block of the generated YAML has no `${{` expression of an event field.

### Export Wizard
- AC-13: (P1) WHEN the user presses "Add to CI" on the agent's CI tab, the UI shall open the "Export to CI" modal,
  subtitled "Run <agent name> automatically on pull requests", with the steps Target, Preview, Configure, Install, "Back"
  hidden on step 1, "Continue" on steps 1–3 and "Install" on step 4.
  Verify: browser — modal, stepper states; unit — Back hidden on step 1.
- AC-14: (P1) The Target step shall show exactly one target card, GitHub Actions (marked "recommended", preselected), and
  a repository picker listing the workspace's imported repositories with the active repository preselected.
  Verify: unit — one card; picker options.
- AC-92: (P1) IF the workspace has no repository, THEN the Target step shall show "Connect a repository first" with a
  link to add one and disable Continue.
  Verify: unit — empty-repository state.
- AC-15: (P1) IF the chosen repository has a pending or merged installation of another agent, THEN the Target step shall
  show "This replaces <other agent> in <repo>" and enable Continue only after the user confirms the replacement.
  Verify: unit — notice and confirm gating.
- AC-16: (P1) WHEN the Preview step opens, the UI shall show "Generating…" until the files arrive, then a file tree of
  every generated file; selecting a file shall show its contents read-only, except the workflow, which shall be
  editable and marked "editable"; runner files shall be listed with their sizes and the label "bundled runner,
  read-only" instead of their contents.
  Verify: browser — tree, selection, editable badge only on the workflow; unit — loading state.
- AC-93: (P1) IF generating the Preview files fails, THEN the UI shall show the error and "Retry".
  Verify: unit — mocked 500, Retry requests again.
- AC-17: (P1) IF the edited workflow breaks any of these rules, THEN the UI shall list each broken rule under the editor
  and disable Continue and Install, and the system shall reject the same workflow on install with status 422 and error
  code `ci_workflow_invalid` naming the broken rules. Rules: it parses as YAML; it uses no trigger named in AC-08; it
  grants no permission beyond `contents: read`, `pull-requests: write` and `actions: read` and no `write-all`; it keeps
  the fork guard; it references every external action by a full commit SHA; it uses no secret other than
  `secrets.OPENROUTER_API_KEY` and no `secrets: inherit`; it keeps the base-config restore step of AC-10; it keeps
  `if: always()` on the artifact upload; it keeps `timeout-minutes` and the per-PR `concurrency`; it does not run on
  `self-hosted` runners; it has no `${{ }}` expression of an event field inside a `run:` script (AC-83).
  Verify: unit — one case per rule in the UI; integration — server rejects each case even when the UI is bypassed.
- AC-18: (P1) The Configure step shall offer the triggers `opened` and `synchronize` (on) and `reopened` (off), require
  at least one, offer "Post results as" GitHub review (default, "recommended"), PR comment and "None (exit code only)",
  and show the note "To block merges: set Fail CI on (CI tab) so the run fails, then make the DevDigest Review check
  required in a ruleset or branch protection, using the check name shown on the PR after the first run. No GitHub App
  needed."
  Verify: unit — defaults, at least one trigger, post-as options, note text; generated workflow follows the choice.
- AC-19: (P2) IF the user has edited the workflow in Preview and then changes a Configure option,
  THEN the UI shall warn "Your workflow edits will be replaced", apply the change only after the user confirms, and then
  regenerate the workflow from the new options.
  Verify: unit — warning shown; confirm regenerates the workflow.
- AC-100: (P2) IF the user cancels the warning of AC-19, THEN the Configure option and the edited workflow shall stay as
  they were.
  Verify: unit — cancel keeps option and edits.

### Install
- AC-20: (P1) WHEN the user installs with "Open a PR with these files", the system shall commit all generated files in
  one commit to branch `devdigest/ci` and open a PR titled "Add DevDigest CI review" against the repository's default
  branch, and shall never write to the default branch.
  Verify: integration — fake GitHub client records one commit on `devdigest/ci`, one PR, no write to the base ref.
- AC-21: (P1) IF branch `devdigest/ci` already exists with an open PR, THEN the system shall add a new commit to it and
  return that PR.
  Verify: integration — fake client: one new commit on the branch, the existing PR returned.
- AC-96: (P1) IF branch `devdigest/ci` exists without an open PR, THEN the system shall reset the branch to the default
  branch's head with the new files in one commit and open a new PR.
  Verify: integration — fake client: branch reset to the base head, one commit, one new PR.
- AC-22: (P1) WHEN the PR is opened, the system shall record an installation with agent, agent slug (snapshot at
  export), repository, the repository's GitHub id, status `pr_open`, workflow version (1 for the first export to that
  repository, else the previous highest plus 1), PR URL and number, branch, post mode, triggers, fail-on value and agent
  version.
  Verify: integration — installation row and `GET /agents/:id/ci-installations` response.
- AC-23: (P1) WHEN the install succeeds, the wizard shall show the PR link, the reminder "Add OPENROUTER_API_KEY in
  Settings → Secrets and variables → Actions of <repo> before the workflow runs. DevDigest cannot read or check it.", and
  the required-check hint of AC-18, and shall neither ask for nor show the status of any secret.
  Verify: unit — success state text; no secret input or badge.
- AC-24: (P1) WHEN the user chooses "Download as zip", the system shall return a zip of exactly the files a PR would
  contain, record no installation and make no GitHub write.
  Verify: integration — zip entries equal the preview files; installation count unchanged; fake client saw no write.
- AC-25: (P1) IF GitHub refuses an export call as not available (for example 403, 404 or 422), THEN the system shall
  respond with status 400, error code `github_permission_missing` and a message naming the fine-grained PAT
  permissions the export needs (Contents read and write, Pull requests read and write, Workflows read and write,
  Metadata read), and the wizard shall show it and keep every step's state.
  Verify: integration — fake 403; unit — wizard keeps state.
- AC-26: (P1) IF the GitHub token is missing or GitHub is unreachable during install, THEN the system shall record no
  installation and the wizard shall show the error with "Retry".
  Verify: integration — fake failures before the commit; unit — Retry.
- AC-97: (P1) IF the commit succeeded but opening the PR failed, THEN the system shall record the installation with
  status `failed` and the error text, and "Update CI config" on that installation shall retry the export.
  Verify: integration — fake failure on the PR call; installation `failed`; retry opens the PR.
- AC-27: (P1) WHEN an install replaces another agent in the repository (AC-15), the commit shall remove that agent's
  manifest so `.devdigest/agents/` holds exactly one manifest, and the system shall mark the other agent's installation
  `replaced` WHEN the new export PR is merged.
  Verify: integration — committed tree has one yaml; the old installation turns `replaced` on the refresh after the
  merge.

### Runner and result artifact
- AC-28: (P1) WHEN a CI review succeeds, the runner shall write `devdigest-result.json` matching the widened
  `CiResultArtifact` with `schema_version` 2, `status: succeeded`, repository, repository id, PR number, commit SHA
  (PR head), Actions run id and attempt, agent name and slug, manifest version (the agent version of AC-01), provider,
  model, runner version, dependencies (runner version, Node version, reviewer-core version), verdict, score, blockers,
  gate result, severity counts, tokens in and out, cost, duration, findings and `post_error` (null when posting
  succeeded or was not asked for).
  Verify: unit — `runCi` with a stub LLM; artifact passes the schema and holds the CI env values.
- AC-29: (P1) IF any stage of the runner before the grounded result is ready fails (manifest, skills, CI context, key,
  diff, model call), THEN the runner shall post nothing, write an artifact with `status: failed`, the identity fields it
  could resolve, no findings and an error text of at most 500 characters, and exit 1.
  Verify: unit — failing manifest, diff fetch and LLM each give a failed artifact and exit 1.
- AC-81: (P1) The runner shall never post a review with the event `APPROVE`; WHEN the gate's verdict is approve, it shall
  post the review with the event `COMMENT`.
  Verify: unit — zero-finding review: posted payload event is `COMMENT`; the artifact verdict stays approve.
- AC-82: (P1) IF posting the review or comment fails after the result is ready, THEN the runner shall rewrite the
  artifact with `post_error` set to the error text (at most 500 characters, secrets replaced as in AC-30), keep
  `status: succeeded`, and exit with the gate's exit code of AC-31.
  Verify: unit — fake GitHub 403 on the post: artifact `post_error` set, status succeeded, exit 0 without blockers and
  1 with blockers.
- AC-85: (P1) The runner shall run every CI review as single-pass, whatever strategy the manifest names.
  Verify: unit — a manifest with `map-reduce`: one model call per attempt.
- AC-89: (P1) IF `OPENROUTER_API_KEY` is empty or not set in the job (key not added yet, or a PR whose runs get no
  Actions secrets such as Dependabot), THEN the runner shall make no model call and fail as in AC-29 with the error
  "OPENROUTER_API_KEY is not set in this job's secrets".
  Verify: unit — empty env value: 0 calls, failed artifact with that error, exit 1.
- AC-30: (P1) The runner shall never write the value of `OPENROUTER_API_KEY` or `GITHUB_TOKEN` to the artifact, its
  log or a posted review or comment, and shall replace any occurrence in an error text by `***`.
  Verify: unit — an LLM error message containing the key yields `***` in artifact and log.
- AC-31: (P1) The runner shall compute the verdict, blockers and exit code from the grounded findings and the manifest's
  fail-on value (`critical`, `warning`, `any`, `never`), never from the model's verdict, and exit 1 only WHEN the gate
  triggered or the run failed as in AC-29; a failed post (AC-82) shall not change the exit code.
  Verify: unit — one CRITICAL with `critical` → exit 1 and request changes; with `never` → exit 0.
- AC-32: (P1) IF a review has more than 100 findings, THEN the artifact shall carry the first 100 by severity with
  `findings_truncated: true` and the full severity counts, and every finding text shall be cut to title 300, rationale
  and suggestion 4 000 characters.
  Verify: unit — 120 findings; long texts.
- AC-33: (P2) WHEN the PR changes files under `.devdigest/` or the workflow file, the runner shall leave them out of the
  reviewed diff and the posted review shall state that those files were not reviewed and that the base branch's
  DevDigest configuration was used.
  Verify: unit — diff with `.devdigest/agents/x.yaml` change; notice in the posted body.
- AC-34: (P1) IF `.devdigest/agents/` in the checked-out configuration holds no manifest or more than one, THEN the runner
  shall fail as in AC-29 with an error naming the count.
  Verify: unit — zero and two yaml files.

### Ingest (pull channel)
- AC-35: (P1) WHEN a refresh runs, the system shall, for each repository of the request's workspace that has an
  installation in status `pr_open` or `merged` (installations `failed`, `closed` and `replaced` are not polled), list
  the newest 30 completed runs of `.github/workflows/devdigest-review.yml`, skip every run whose (workspace, repository
  GitHub id, Actions run id, attempt) is already stored as a CI run or as a seen record (AC-86), using run metadata only,
  and download at most 20 artifacts per refresh in total, newest first.
  Verify: integration — fake GitHub with 25 new runs: 20 downloaded, the other 5 on the next refresh; a known run makes
  no artifact call; a `failed` installation's repository makes no call.
- AC-36: (P1) The system shall accept a run's result only WHEN all hold: the run's repository id equals the
  installation's stored GitHub id; the run's head repository id equals its repository id; the run's event is
  `pull_request`; its workflow path is `.github/workflows/devdigest-review.yml`; the artifact's commit SHA equals the
  run's head SHA; the artifact's repository id, run id and attempt equal the run's; the artifact's agent slug equals the
  linked installation's stored agent slug (AC-50); and the artifact passes the `CiResultArtifact` schema.
  Verify: integration — one fixture per rule that breaks only that rule; all rejected; the all-good fixture accepted;
  an agent renamed after export still has its runs accepted.
- AC-103: (P1) IF the run lists PRs, THEN the system shall accept its result only WHEN the artifact's PR number is one
  of them.
  Verify: integration — PR number not in the list rejected; empty list accepted (residual risk, Untrusted inputs).
- AC-37: (P1) IF a run fails a rule of AC-36, AC-103, AC-38, AC-39 or AC-87, THEN the system shall store it as a failed
  CI run with the error "Rejected by ingest: <rule>" for the first broken rule, store no review and no findings for it,
  and not download its artifact again on later refreshes (AC-44); the stored PR number is null when the run lists no PR
  and no accepted artifact gives one (the UI shows "—").
  Verify: integration — failed row with the rule text; no review or findings rows; a second refresh makes no download;
  a rejected run with an empty PR list has a null PR number.
- AC-38: (P1) WHEN GitHub reports an artifact digest, the system shall compare it with the SHA-256 of the downloaded zip
  and reject a mismatch.
  Verify: integration — matching and mismatching digests.
- AC-101: (P1) IF GitHub reports no digest for the artifact, THEN the system shall accept the result if the other rules
  hold and record "digest unavailable" in the run's trace log.
  Verify: integration — null digest accepted with the log line.
- AC-39: (P1) The system shall reject an artifact whose zip is larger than 1 MB or whose inflated `devdigest-result.json`
  exceeds 2 MB, counting the bytes it actually reads and inflates, and shall follow the download redirect without
  sending the GitHub token to the redirect host.
  Verify: integration — oversized zip, a zip declaring a small size that inflates past 2 MB; fake transport asserts no
  `Authorization` header on the redirected request.
- AC-87: (P1) The system shall read only a zip entry named exactly `devdigest-result.json` and shall reject an artifact
  whose zip holds any other entry, more than one entry, or no such entry.
  Verify: integration — zips with an extra file, two entries, a nested path and a renamed entry are rejected.
- AC-40: (P1) WHEN a result is accepted, the system shall store one agent run with `source = 'ci'`, stored status
  `done`, the installation, the agent id of the installation, the agent name and version (the manifest version) from the
  artifact, the repository and its GitHub id, PR number, the workspace PR when that PR is imported, commit SHA, Actions
  run id and attempt, job URL, runner version, verdict, score, blockers, findings count, tokens, cost, duration and the
  run's start time, and no multi-agent run.
  Verify: integration — stored row fields; `status` `done`; `multi_run_id` null.
- AC-88: (P1) The system shall take a CI run's job URL only from the run's `html_url` in GitHub's run metadata, never
  from the artifact, and shall store it only WHEN it starts with `https://github.com/`.
  Verify: integration — an artifact carrying a `javascript:` URL does not change the stored link; a metadata URL on
  another host is not stored.
- AC-41: (P1) WHEN a result is accepted and its PR is imported in the workspace, the system shall store one review with
  its verdict, score and model, and one finding per artifact finding, each attributed through `FindingAttribution` with
  `source: 'ci'` and `multi_run_id: null`.
  Verify: integration — imported PR gets review and findings; attribution parse.
- AC-94: (P1) IF the PR of an accepted result is not imported in the workspace, THEN the system shall store the run
  with its severity counts only, no review and no findings, also when the PR is imported later, and the run's details
  shall show "Findings are on GitHub" with the job link (AC-59).
  Verify: integration — a non-imported PR gets the run row with counts and no review rows; importing it later adds none.
- AC-42: (P1) The system shall drop NUL characters and lone surrogates from every artifact text before storing it.
  Verify: integration — a finding title with `\u0000` and `\ud83d` is stored cleaned without a store error.
- AC-43: (P1) WHEN a result is stored, the system shall store its trace with source `ci`, agent, manifest version, model,
  provider, PR number, commit SHA and dependencies in the trace configuration, the duration, tokens, cost and findings in
  the stats, empty prompt assembly, tool calls, raw output and memory (CI ships no prompt data back), and log lines
  recording the verification result; the shared trace drawer (AC-61) shows those sections empty and the configuration,
  stats and log filled.
  Verify: integration — `GET /runs/:id/trace` for a CI run parses with the shared `RunTrace` schema, carries the fields
  and has empty prompt sections.
- AC-44: (P1) The system shall store a run attempt at most once per (workspace, repository GitHub id, Actions run id,
  attempt): a second refresh over the same run and attempt shall add no row, and a re-run with a new attempt shall add a
  new row.
  Verify: integration — two refreshes; attempt 2; a rejected run and a run without artifact are not duplicated either.
- AC-45: (P1) IF a completed run with conclusion `failure` or `timed_out` has no `devdigest-result` artifact and passes
  the run-metadata rules of AC-36, THEN the system shall store a failed CI run with "No result artifact (conclusion:
  <conclusion>)", linked to the installation of AC-50; the stored PR number is null when the run lists no PR and no
  accepted artifact gives one (the UI shows "—").
  Verify: integration — `failure` and `timed_out` without artifact; a run with an empty PR list has a null PR number.
- AC-86: (P1) WHEN a completed run has conclusion `success`, `skipped` or `cancelled` and no result to store, or its
  artifact has expired (AC-49), the system shall store a seen record (workspace, repository GitHub id, Actions run id,
  attempt, conclusion) and no CI run, and shall list no artifacts for a run with conclusion `skipped`.
  Verify: integration — each conclusion gives a seen record; a `skipped` run makes no artifact listing call; the next
  refresh makes no call for any of them.
- AC-84: (P1) IF listing runs of `.github/workflows/devdigest-review.yml` answers 404 for a repository, THEN the system
  shall treat it as "no runs yet" for that repository, report no error and show no notice.
  Verify: integration — fake 404 on the runs listing of a `pr_open` installation: refresh result has no error for it.
- AC-46: (P2) WHILE a run of the workflow is queued or in progress, the system shall not store or show it, and shall
  consider it on the first refresh after it completes.
  Verify: integration — an in-progress run is absent; after it completes, the next refresh stores it.
- AC-47: (P1) WHEN a refresh runs, the system shall update each `pr_open` installation's status from the state of its
  export PR, read by the stored PR number: `merged` when merged, `closed` when closed without merge.
  Verify: integration — fake PR states.
- AC-48: (P1) IF GitHub is unreachable or answers a call other than the case of AC-84 as not available (for example
  403, 404 or 422) for one repository during a refresh, THEN the system shall still refresh the other repositories,
  keep stored data, and return a per-repository error that names the PAT's Actions read permission as a possible cause.
  Verify: integration — two repositories, one failing.
- AC-49: (P1) IF an artifact has expired or its download answers 410, THEN the system shall store no CI run for it,
  count it under `skipped` in the refresh result and list it in `rejects[]` with the reason 'artifact expired'.
  Verify: integration — expired flag and 410: `skipped` count and a `rejects[]` entry 'artifact expired'.
- AC-50: (P1) The system shall link each considered run, with or without an artifact, to the installation of that
  repository whose export PR was merged most recently before the run started, using the installation's stored merge
  time (`ci_installations.merged_at`, taken from the export PR's `merged_at` when a refresh sees it merged), the
  repository GitHub id and the run's start time from run metadata; IF none exists, THEN the run fails AC-36 with the
  rule "no matching installation".
  Verify: integration — two exports with versions 1 and 2; a run after the second merge links to version 2; a run
  before any merge is rejected.
- AC-51: (P1) WHEN a refresh is requested, the system shall respond with the number of repositories checked, runs
  stored, runs skipped and rejected with their reasons, and per-repository errors; an expired artifact (AC-49) counts
  under `skipped` and is listed in `rejects[]` with the reason 'artifact expired'.
  Verify: integration — response shape; an expired artifact appears in `skipped` and in `rejects[]`.
- AC-102: (P1) IF a refresh is requested while one is running for the same workspace, THEN the system shall start no
  second refresh and shall answer both requests with the result of the running one.
  Verify: integration — two concurrent requests give one set of GitHub calls and equal responses.

### CI Runs page
- AC-52: (P1) The sidebar shall show an AUTOMATION group with "CI Runs" linking to `/ci-runs`, marked active on that
  route, with its label from the UI messages and no missing-message error.
  Verify: browser — entry, active state, no `MISSING_MESSAGE` in the console.
- AC-53: (P1) The CI Runs page shall list CI runs newest first with the columns Timestamp, Repository, Pull request
  (`#<n>` and the title when the PR is imported), Agent, Source ("GitHub Actions"), Verdict, Duration, Findings (count
  per severity), Cost, Status and Job, under the title "CI Runs" and subtitle "Agent reviews executed inside CI · not
  local runs".
  Verify: browser — columns over seeded CI runs; unit — row rendering.
- AC-54: (P1) The system shall report a CI run's status as `succeeded` for a stored `done` run with at least one
  finding, `no_findings` for a `done` run with none and `failed` for a `failed` run, and the UI shall show them as
  "Succeeded", "No findings" and "Failed" (with the error text and "—" for unknown duration, cost and findings), and the
  verdict as "Approve", "Comment" or "Request changes".
  Verify: integration — derived status in `GET /ci/runs`; unit — each status and verdict label.
- AC-55: (P2) The CI Runs page shall filter by time (Last 7 days by default, Last 30 days, All time), agent, repository
  and status, and shall read an agent filter from the URL query `agent=<agentId>`.
  Verify: unit — filter combinations; `?agent=` preselects the agent.
- AC-56: (P1) WHEN the user presses "Refresh", the UI shall start a refresh, show "Refreshing…" until it ends and then
  show the updated list.
  Verify: unit — button state during and after a mocked refresh.
- AC-95: (P1) WHILE the CI Runs page is open, the UI shall start a refresh every 60 s and show "auto-refresh on" and the
  time of the last refresh.
  Verify: unit — fake timers: one refresh per 60 s while mounted, none after unmount.
- AC-57: (P1) IF a refresh returns per-repository errors or fails, THEN the UI shall keep the shown rows and show a
  notice per failed repository with the error text.
  Verify: unit — partial failure response.
- AC-58: (P1) WHILE the CI Runs list loads for the first time, the UI shall show a loading skeleton.
  Verify: unit — pending request shows the skeleton.
- AC-98: (P1) IF the first load of the CI Runs list fails, THEN the UI shall show an error state with "Retry".
  Verify: unit — mocked 500; Retry requests again.
- AC-99: (P1) IF the workspace has no CI runs, THEN the CI Runs page shall show "No CI runs yet", "Once you export an
  agent to CI, every automated review shows up here." and "Set up CI for an agent" linking to `/agents`.
  Verify: unit — empty response.
- AC-59: (P1) WHEN the user opens a CI run's details, the UI shall show the commit SHA (short, with copy of the full
  value), run attempt, manifest version, model, runner version, dependencies, digest status, the error text when
  failed, and the stored findings (severity, title, `file:line`), or "Findings are on GitHub" with the job link when none
  are stored.
  Verify: browser — details of a succeeded and a failed run.
- AC-60: (P1) The Job action shall open the run's stored GitHub Actions URL (AC-88) in a new tab without passing the
  opener or the referrer, and shall be absent when no URL is stored.
  Verify: unit — link target and `rel`; no link without a URL.
- AC-61: (P2) WHERE the shared run trace drawer is present on the branch (after feature A merged and B was updated from
  `main`), the Trace action shall open the CI run's trace in it; before that, Trace shall open the details of AC-59.
  Verify: browser — after the rebase, the drawer opens with the CI trace.
- AC-62: (P1) The UI shall render PR titles, agent names, finding texts, error texts and repository names on CI Runs and
  the CI tab as text, never as executable HTML.
  Verify: unit — a PR title `<img src=x onerror=…>` renders as text.
- AC-63: (P2) WHEN the PR of a row is imported, the Pull request cell shall link to its studio PR page; otherwise it shall
  link to the PR on GitHub.
  Verify: unit — both links.

### Agent CI tab
- AC-64: (P1) The agent editor shall have a CI tab, reachable by `?tab=ci`.
  Verify: unit — tab list and deep link.
- AC-65: (P1) WHILE the agent has installations, the CI tab shall show "CI deployment", the badge "Active in <N> repos"
  (N = repositories where this agent's latest installation is `merged`), "Update CI config" and "Add to CI", and one row
  per repository with the repository, a "GitHub Actions" badge, the status (PR open, Merged, Closed, Failed, Replaced),
  the workflow version "v<n>", the install time, the export PR link and the time of the last CI run.
  Verify: unit — rows and badge count over mixed statuses.
- AC-66: (P1) IF the agent has no installation, THEN the CI tab shall show "Not in CI yet", "Deploy this agent to run
  automatically on every pull request in a repo's CI pipeline." and "Add to CI".
  Verify: unit — empty state.
- AC-67: (P1) The CI tab shall show "Fail CI on" with Critical, Warning+, Any finding and Never bound to the agent's
  fail-on value, saved through the existing agent update, with the hint "Exit non-zero when a finding at or above this
  severity lands. Pair with a required status check to block merges."
  Verify: unit — four options; change sends the agent update; browser — value persists after reload.
- AC-68: (P1) IF an installation's exported fail-on value differs from the agent's current one, THEN the CI tab shall
  show "<repo> uses <exported value>; update CI config to apply" on that row.
  Verify: unit — notice.
- AC-104: (P1) WHEN the agent's fail-on value changes, the system shall leave every installation and every exported file
  unchanged until a new export.
  Verify: integration — changing the agent does not change the installation row or open a PR.
- AC-69: (P1) The CI tab shall show the agent's history: every export of the agent, newest first, with repository,
  workflow version, status and time, and the agent's last 10 CI runs with a link to CI Runs filtered by this agent.
  Verify: unit — history lists; link URL holds `agent=<id>`.
- AC-70: (P1) WHEN the user presses "Update CI config" on a row, the UI shall open the wizard with that repository, its
  triggers and post mode preselected and show the next workflow version.
  Verify: unit — prefilled wizard.
- AC-71: (P1) WHILE the CI tab's data loads, it shall show a loading state.
  Verify: unit — pending request.
- AC-105: (P1) IF loading the CI tab's data fails, THEN the tab shall show an error state with "Retry".
  Verify: unit — mocked 500; Retry requests again.

### Demo runbook (manual, on `mshcherb/dev-digest`)
- AC-72: (P1) WHEN a new same-repo test PR is opened after the export PR is merged and `OPENROUTER_API_KEY` is set, the
  workflow shall post the agent's GitHub review (event `COMMENT` or `REQUEST_CHANGES`, never `APPROVE`) on the PR.
  Verify: manual — bot review on the test PR; the DevDigest Review check ran.
- AC-73: (P1) WHILE the ruleset that requires the DevDigest Review check (the context name shown on the PR, expected
  "DevDigest Review", Unverified) is active, IF a PR has a CRITICAL finding and the exported fail-on is `critical`, THEN
  the generated workflow shall end the check as failed, so that GitHub blocks the merge.
  Verify: manual — red check, merge button blocked, ruleset screenshot.
- AC-74: (P1) The run log and the downloaded artifact of a demo run shall contain no value of `OPENROUTER_API_KEY` or a
  GitHub token.
  Verify: manual — search the log and `devdigest-result.json` for the key prefix and `ghs_` / `github_pat_`.
- AC-75: (P1) WHEN the studio refreshes after a demo run, CI Runs shall show the run with repository
  `mshcherb/dev-digest`, the test PR, the commit SHA equal to the PR head SHA of that run, and a working job link.
  Verify: manual — CI Runs row against the Actions run page.
- AC-76: (P1) WHEN the demo is finished, the ruleset shall be disabled and its state recorded in the evidence.
  Verify: manual — ruleset state screenshot or settings export in the evidence.

### Other
- AC-77: (P1) The system shall respond to every CI route only for the workspace of the request, and with 404 for an agent,
  installation or CI run of another workspace.
  Verify: integration — another workspace's ids.
- AC-78: (P1) WHEN the user presses "Back", the wizard shall return to the previous step with every earlier choice and
  edit kept.
  Verify: unit — Back keeps state.
- AC-106: (P1) WHEN the user closes the wizard before Install, the system shall write no file to GitHub and record no
  installation.
  Verify: unit — close sends no install request.
- AC-79: (P1) IF the assembled prompt of a CI review would exceed 100 000 input tokens, THEN the runner shall make no
  model call, post nothing, write a failure artifact with the error "diff too large: <n> tokens, limit 100 000", and
  exit 1.
  Verify: unit — oversized diff fixture with a counting stub provider: 0 calls, failed artifact, exit 1.
- AC-80: (P2) The CI Runs list shall show the newest 50 matching rows first, with "Load more" while older rows exist.
  Verify: unit — 120 rows: 50 shown, button visible; 30 rows: button hidden.
- AC-107: (P2) WHEN the user presses "Load more", the CI Runs list shall append the next 50 older rows with the same
  filters.
  Verify: unit — 120 rows: 50, 100, 120, then button hidden.

## Edge cases
- EC-1: Agent provider is not OpenRouter → export refused (AC-06).
- EC-2: Runner build output missing (it is never committed) → 409 with the build hint (AC-05, AC-90).
- EC-3: Two skills slugify to the same name → distinct files (AC-03).
- EC-4: Agent name gives an empty slug → `agent` (AC-02).
- EC-5: Workspace has no repository → Target step empty state (AC-92).
- EC-6: Repository already has another agent installed → confirm replacement; one manifest left (AC-15, AC-27).
- EC-7: `devdigest/ci` exists with an open PR (AC-21) / without a PR (AC-96).
- EC-8: PAT lacks Workflows write or another permission → error names the permissions (AC-25).
- EC-9: Commit pushed but PR creation fails → installation `failed`, not polled, retry by Update CI config (AC-97,
  AC-35).
- EC-10: Hand-edited workflow adds `pull_request_target`, `write-all`, a tag-pinned action, another `secrets.*` value
  or `secrets: inherit`, `runs-on: self-hosted`, or `${{ github.event.pull_request.title }}` inside `run:`; or removes
  the fork guard, the base-config restore step, `if: always()` on the upload, the timeout or the concurrency → Install
  blocked in UI and server (AC-17).
- EC-11: Configure changed after a manual workflow edit → warning, confirm, regenerate (AC-19); cancel keeps the edits
  (AC-100).
- EC-12: Export PR itself runs before merge → job ends with the "merge the setup PR first" notice (AC-91).
- EC-13: A PR modifies `.devdigest/**` or the workflow → base config used, notice posted (AC-10, AC-33); the modified
  workflow file itself still runs (residual risk, Untrusted inputs).
- EC-14: PR from another fork → job skipped, no secret exposed, seen record only (AC-08, AC-86). A same-repo PR in a
  repository that is itself a fork runs normally.
- EC-15: Model call or diff fetch fails in CI → failed artifact, exit 1, failed row in CI Runs (AC-29, AC-40).
- EC-16: Run fails before the artifact is written (runner crash, timeout) → failed row from the conclusion (AC-45).
- EC-17: More than 100 findings → truncated with flag (AC-32).
- EC-18: Artifact from another repository, workflow, event or commit, a forged slug, or a zip with extra entries →
  rejected and stored as failed (AC-36, AC-37, AC-87).
- EC-19: Zip bomb or oversized artifact → rejected while reading (AC-39).
- EC-20: Digest null → accepted, "digest unavailable" (AC-101); digest mismatch → rejected (AC-38).
- EC-21: Artifact expired (90 days) → seen record, counted "artifact expired" (AC-49, AC-86).
- EC-22: Same run refreshed twice; re-run attempt (AC-44).
- EC-23: More than 20 unseen completed runs in one repository at a refresh → 20 downloaded, the rest on the next
  refreshes while they stay among the newest 30 of that repository; runs that fall out of the newest 30 before a
  refresh sees them are not ingested (accepted limit; refreshes run every 60 s while CI Runs is open) (AC-35).
- EC-24: One repository unreachable or forbidden during refresh → others continue (AC-48, AC-57).
- EC-25: PR of the run not imported in the workspace → run with counts only, "Findings are on GitHub" (AC-94, AC-59).
- EC-26: Run still in progress → not shown; stored on the first refresh after it completes (AC-46).
- EC-27: Two refreshes at once → the second joins the running one (AC-102).
- EC-28: Agent deleted after export → its installations go with it (existing cascade); its CI runs stay with the stored
  agent name and `agent_id` null, attributed as in SPEC-04 AC-65; ingest stops for those repositories (AC-35, AC-40).
- EC-29: Agent's fail-on changed after export → notice until re-export (AC-68, AC-104).
- EC-30: `pull_requests` array of the run is empty → PR number not cross-checked, other rules still apply (AC-103;
  residual risk, Untrusted inputs).
- EC-31: Hostile text in a PR title, finding or error → rendered as text (AC-62); NUL or lone surrogate → cleaned (AC-42).
- EC-32: Re-export of the same agent to the same repository → workflow version + 1; the older installation stays in
  history (AC-22, AC-50, AC-69).
- EC-33: Diff over 100 000 input tokens → no model call, failed run "diff too large" (AC-79).
- EC-34: More than 50 CI runs match the filters → "Load more" (AC-80, AC-107).
- EC-35: A rejected run on later refreshes → not downloaded again (AC-37, AC-44).
- EC-36: `OPENROUTER_API_KEY` not added yet, or a PR whose runs get no Actions secrets (Dependabot) → no model call,
  failed run "OPENROUTER_API_KEY is not set in this job's secrets" (AC-89).
- EC-37: Clean PR (no finding) → review posted as `COMMENT`, never `APPROVE`, check green (AC-81).
- EC-38: Posting the review fails (token refused, setting off, network) → artifact keeps the result with `post_error`;
  status and exit code unchanged (AC-82).
- EC-39: Workflow not registered yet (no run, not on the default branch) → runs listing 404 is "no runs yet" (AC-84).
- EC-40: Agent renamed after export → runs still accepted against the stored slug (AC-36, AC-22).
- EC-41: Agent uses map-reduce or auto → CI runs single-pass (AC-85, NFR-02).
- EC-42: Run with conclusion `success` but no artifact (skip branch of AC-91), `skipped` (fork guard) or `cancelled` →
  seen record; its artifacts listed at most once, never for `skipped` (AC-86).

## Module interactions
Packages: `server` (new `ci` module, GitHub adapter, composition), `client` (wizard, CI tab, CI Runs, hooks, messages),
`agent-runner` (artifact, failure path, config notice). No change to `reviewer-core`, `mcp-server` or
`server/src/modules/reviews/**`.

Export (studio → GitHub): the CI tab opens the wizard; the wizard asks the `ci` module for the generated files of an agent
and a repository; the module reads the agent and its skills through the agents and skills facades, the repository
through the repos facade, the runner build output from `agent-runner`'s build directory, and serialises the manifest and
workflow with the ported pure files. Install commits and opens the PR through the GitHub adapter and stores the
installation; zip returns an archive. If GitHub fails, nothing is stored except the `failed` case of AC-97.

Stored status vocabulary: CI rows in `agent_runs` store `status` `done` (a result was accepted) or `failed` (failed
artifact, no artifact, rejected by ingest); they are never `running`, so the boot reaper and A's active-runs route never
see them. The CI read model derives `succeeded` / `no_findings` from `done` plus the findings count (AC-54).

Dedupe and linking: every considered run is identified by (workspace, repository GitHub id, Actions run id, attempt),
all from run metadata, before any artifact call (AC-35, AC-44). Runs with nothing to store get a seen record (AC-86).
The installation is linked by repository and run start time (AC-50), also for runs without an artifact.

Ingest (GitHub → studio):

```mermaid
sequenceDiagram
  participant UI as CI Runs page
  participant CI as ci module
  participant GH as GitHub adapter
  participant API as api.github.com
  participant DB as Postgres
  UI->>CI: POST /ci/refresh (button or every 60 s)
  CI->>DB: installations (pr_open or merged) of the workspace
  loop each repository
    CI->>GH: export PR state, completed runs of the workflow
    GH->>API: REST with PAT
    CI->>DB: skip known (repo id, run id, attempt), runs and seen records
    CI->>GH: artifacts of new run, download zip
    GH->>API: 302 then signed URL without PAT
    CI->>CI: size caps, digest, schema, repo id, SHA, path, event
    CI->>DB: agent_runs (source ci), review, findings, run_traces, or seen record
  end
  CI-->>UI: counts, rejects, per-repo errors
  UI->>CI: GET /ci/runs
  CI-->>UI: rows
```

Routes (new, all in the `ci` module, scoped by workspace, AC-77):
- `POST /agents/:id/ci-files` — generated files for a repository and options (Preview).
- `POST /agents/:id/export-ci` — install: open PR (body `CiExportInput`), or zip download.
- `GET /agents/:id/ci-installations` — installations and export history of the agent.
- `POST /ci/refresh` — run the pull ingest.
- `GET /ci/runs` — CI runs with filters (time range, agent, repository, status); `GET /ci/runs/:id` — one run with its
  details and findings.
- Reused unchanged: `PUT /agents/:id` (Fail CI on), `GET /runs/:id/trace` (CI trace), the repos list.

Contracts (`@devdigest/shared`, both copies, all in the foundations PR; `eval-ci.ts` owner B):
- `AgentManifest`: adds `version` (integer ≥ 1, required) and `slug` (string, required); the client copy gains the
  whole schema.
- `CiExportInput`: `repo`; `target` (only `gha` accepted, others 400 `ci_target_unsupported`); `action` `open_pr | zip`;
  `post_as`; `triggers` (subset of `opened | synchronize | reopened`, at least one, default `opened`, `synchronize`);
  `workflow_override` (optional string); `confirm_replace` (optional boolean); `base` becomes optional (default: the
  repository's default branch).
- `CiFilesRequest` (new; body of `POST /agents/:id/ci-files`): the same fields without `action`; response `CiFile[]`
  plus runner file sizes.
- `CiInstallationStatus` (new): `pr_open | merged | closed | failed | replaced`.
- `CiInstallation`: adds `status`, `workflow_version` (integer), `repo_github_id` (integer), `agent_slug`, `pr_url`,
  `pr_number`, `branch`, `post_as`, `triggers`, `fail_on`, `agent_version`, `error` (nullable), `last_synced_at`
  (nullable).
- `CiExport`: `installation` becomes nullable (zip), `files`, `pr_url`.
- `CiResultArtifact`: widened per AC-28 / AC-29 with `schema_version` 2, `status`, `error`, `post_error`,
  `findings_truncated` and `findings[]` (severity, category, title, file, start line, end line, confidence, rationale,
  suggestion); fields that a failed run cannot resolve are nullable; it carries no job URL that the studio uses (AC-88).
- `CiRun` (reshaped list row): run id, installation id (nullable), agent id (nullable), agent name, agent version (the
  manifest version), repository, PR number (nullable: the run lists no PR and no accepted artifact gives one; follow-up
  PR, Shared agreements item 3), PR id (nullable), PR title (nullable), commit SHA, status (`succeeded |
  no_findings | failed`, derived), verdict (nullable), score, blockers, severity counts, findings count, tokens in and
  out, cost, duration, ran at, Actions run id, attempt, job URL (nullable), runner version, model.
- `CiRunsPage` (new; response of `GET /ci/runs`): rows (at most 50) and a cursor for the next older page (null when
  none).
- `CiRunDetail` (new): `CiRun` plus dependencies, digest status, error and findings, each with a `FindingAttribution`
  (read from A's `observability.ts`).
- `CiRefreshResult` (new; response of `POST /ci/refresh`): repositories checked, stored, skipped and rejected counts
  with reasons (`rejects[]` also lists runs skipped as 'artifact expired', AC-49), per-repository errors.
- `RunTrace.config` (`trace.ts`, owner A, added in the foundations PR by agreement): optional `commit_sha` (string) and
  `dependencies` (record of name → version string).
- GitHub adapter contract (`vendor/shared/adapters.ts`), all in the foundations PR: get repository (GitHub id, default
  branch); list completed runs of a workflow file (newest first, page size; each with id, attempt, event, path, head
  SHA, conclusion, start time, `html_url`, repository id, head repository id, PR numbers; a 404 reported as "not
  found"); list a run's artifacts (id, name, size, digest, expired); download an artifact zip with a byte limit,
  following the redirect without the token; read a PR's state by number (open or closed, merged or not, and
  `PullRequestState.mergedAt`: ISO time from GitHub's `merged_at`, null while unmerged; follow-up PR, Shared
  agreements item 3). The commit
  payload (`CommitFilesPayload`) gains an optional list of paths to delete (AC-27) and an optional flag to reset the
  branch to the base head before committing (AC-96). Existing `commitFiles`, `openPullRequest` and `findOpenPr` are
  reused with these additions.

Tables (migration `0019`, foundations PR; `ci_runs` stays empty):
- `agent_runs` adds nullable `ci_installation_id` (foreign key to `ci_installations`, on delete set null), `ci_repo`
  (owner/name), `ci_repo_github_id` (bigint), `external_pr_number`, `actions_run_id` (bigint), `actions_run_attempt`,
  `actions_job_url`, `commit_sha`, `runner_version`, `verdict`; unique index on (`workspace_id`, `ci_repo_github_id`,
  `actions_run_id`, `actions_run_attempt`). The manifest version is stored in `agent_runs.agent_version` (0018); there
  is no separate manifest-version column.
- `ci_installations` adds `repo_github_id` (bigint), `agent_slug` (text, snapshot at export), `status`,
  `workflow_version` (integer), `pr_url`, `pr_number` (integer), `branch`, `post_as`, `triggers` (jsonb), `fail_on`,
  `agent_version`, `error`, `last_synced_at`.
- Migration `0020_ci_merged_at` (follow-up PR, Shared agreements item 3): `ci_installations.merged_at` (timestamp with
  time zone, nullable, no default, no index, no backfill), the stored merge time of the export PR used by AC-50.
- New table `ci_seen_runs`: `workspace_id`, `repo_github_id` (bigint), `actions_run_id` (bigint),
  `actions_run_attempt` (integer), `conclusion` (text), `reason` (text), `seen_at`; unique on the first four (AC-86).
- Written by B from `ci/` only: `agent_runs` (`source = 'ci'`, `agent_name`, `agent_version` from 0018), `run_traces`,
  `reviews`, `findings`, `ci_seen_runs`, `ci_installations`. Read: `agents`, `agent_skills`, `skills`, `repos`,
  `pull_requests`.

Effects on feature A's screens (no A code changes; SPEC-04 carries a mirror sentence):
- CI runs of imported PRs appear in the PR page run history through the existing `GET /pulls/:id/runs`, which lists
  every agent run of the PR whatever its source.
- Their reviews and findings appear on the PR page through the existing `GET /pulls/:id/reviews`, which returns every
  review of the PR. They are normal findings: Accept, Dismiss and Turn into eval case work on them as on local findings,
  and this is intended.
- They are excluded from A's estimates (SPEC-04 AC-32, EC-15) and never take part in a multi-agent run
  (`multi_run_id` null).

## Owned directories and files
Feature B may change (worktree `../devdigest-ci`):
- `server/src/modules/ci/**` (after the foundations port: service, routes, repository, ingest, their tests),
  `server/src/composition.ts` (one `ci` entry), `server/test/**` files for these behaviours.
- `server/src/adapters/github/**` and `server/src/adapters/mocks.ts` beyond the foundations methods, only for B's calls.
- `server/src/kernel/errors.ts` and `server/src/http/error-status.ts`: only the new codes `ci_runner_bundle_missing`
  (409), `ci_provider_unsupported` (400), `ci_workflow_invalid` (422), `ci_target_unsupported` (400),
  `github_permission_missing` (400, like the existing `github_*` codes). Feature A adds no codes.
- Read-only additions to the agents, skills and repos facades in their module `index.ts` if the export needs a read they
  lack (feature A changes neither module).
- `agent-runner/**`, except its build output `agent-runner/dist/`, which is never committed (`.gitignore` un-ignores
  it today; B adds no file there to git). The export reads a local build (AC-05, AC-90).
- `client/src/app/ci-runs/**` (new route), `client/src/app/agents/_components/AgentEditor/_components/CiTab/**` and
  `.../ExportWizard/**` (new), `client/src/app/agents/_components/AgentEditor/{AgentEditor.tsx,constants.ts}` (CI tab
  entry).
- `client/src/lib/hooks/ci.ts` (new), `client/messages/en/ci.json` (the strings that contradict this spec, for example
  "Requires a GitHub App" and "Publish to CI", are replaced), `client/messages/en/agents.json` (CI tab strings only).
- Shared files (Shared agreements item 4): `client/src/vendor/ui/nav.ts` (AUTOMATION group with `ci-runs`),
  `client/messages/en/shell.json`, `client/src/test/render.tsx` (`ci` namespace).

Feature B must not change: `server/src/modules/reviews/**`, the PR page, `client/src/app/multi-agent-review/**`, the
components and hooks A owns, both `vendor/shared` copies, `server/src/db/schema/**`, `server/src/db/migrations/**`,
`reviewer-core/**`, `scripts/**`, `e2e/**`.

## Shared agreements (identical in SPEC-04 and SPEC-05)
This section is the same text in SPEC-04 (Multi-Agent Review, A) and SPEC-05 (Export to CI, B). A change needs both
specs updated together.

1. Order of work
   1. Both specs approved.
   2. Foundations PR (stage I1) merged into `main`.
   3. Worktrees created from that `main`: `git worktree add ../devdigest-review -b feat/multi-agent-review` and
      `git worktree add ../devdigest-ci -b feat/export-to-ci`, one Claude Code session per worktree.
   4. Feature A merged first (its own PR), because B's ingest and CI Runs read A's finding attribution.
   5. B updated from the new `main`, only expected conflicts resolved, B's checks re-run, then B merged (its own PR).
   6. Navigation checked in the browser after the first merge, and the full product check after the second.
2. Foundations PR content (one PR, before the worktrees; nothing else)
   - From `server/src/modules/ci/`, only the pure files the lab calls ready: manifest, workflow, slug, constants,
     helpers, with their tests, plus the dependencies the ported files need. Ported from
     `upstream/lesson-7-lab/multiagents-finish` (the PR text names that source), adapted to the server onion layout
     (onion-architecture skill). No wiring: no service, routes, repository, ingest or composition entry.
   - Every migration of both features: `0018` for A, `0019` for B, with the matching `server/src/db/schema/**` edits
     and drizzle meta. Main's last migration is `0017_eval_pipeline`; upstream migrations 0009–0013 collide and are
     never copied. No worktree runs `pnpm db:generate`.
     - `0018` (A): `agent_runs.multi_run_id` (uuid, foreign key to `multi_agent_runs.id`, on delete set null, indexed);
       `agent_runs.agent_name` (text snapshot, nullable; existing rows backfilled from `agents.name` where the agent
       still exists); `agent_runs.agent_version` (integer, nullable); `multi_agent_runs.finished_at` (timestamp with
       time zone, nullable).
     - `0019` (B): the CI columns defined in SPEC-05.
   - The GitHub adapter methods B's ingest needs, as defined in SPEC-05, in the adapter and in both `vendor/shared`
     copies of the adapter contract.
   - Every contract addition of both features in BOTH `server/src/vendor/shared` and `client/src/vendor/shared`,
     including the missing client copy of `AgentManifest` in `eval-ci.ts`. For A: `RunRequest.agentIds` (optional
     array of strings, permissive; `platform.ts`), `ReviewRunResponse.multi_run_id` (`review-api.ts`;
     `ReviewRunTarget.agent_id` stays non-null), and in `observability.ts`: `FindingAttribution`, `AgentColumn`
     (`agent_id` nullable, `queued` and `cancelled` statuses, `error`, tokens, `agent_version`, attribution, full
     finding fields), `Conflict` (`end_line`, `is_conflict`), `ConflictTake` (`agent_id` nullable; verdicts `failed`,
     `cancelled`, `pending`), `MultiAgentRun` (`pr_title`, `status`, `finished_at`, token totals, `groups`, nullable
     `total_duration_ms`), `FindingGroup`, `MultiAgentRunLatest`, `AgentRunEstimate`; and
     `RunTrace.grounding_dropped` (`trace.ts`). For B: `RunTrace.config.commit_sha` and `RunTrace.config.dependencies`
     (`trace.ts`, both optional; owner A agrees), and the rest as defined in SPEC-05.
   - Every contract file the foundations PR touches is byte-identical in both `vendor/shared` copies afterwards, and
     the copy-comparison test (`server/test/shared-evals-copies.test.ts`, run by `pnpm verify:l06`) is extended to
     those files.
   - The foundations PR leaves every package's checks green (item 6, including `agent-runner/`): new contract fields
     are compatible with the current runner, or the PR makes the minimal runner fixture and code changes that keep it
     green.
   - Feature work, never in the foundations PR: ingest, CI service and routes, screens, the parallel executor, grouping.
     `multiagents-finish` stays a reference only.
3. Contract owners after the foundations PR
   - `vendor/shared` (both copies), migrations and `server/src/db/schema/**` are frozen in both worktrees. A needed
     change goes through a follow-up PR to `main` agreed in both specs, never through a worktree.
   - Agreed follow-up PR (user, 2026-12-24, option (a) for three plan questions; branch
     `chore/hw7-contract-followup`, PR to `main`): the one allowed contract, schema and migration change after the
     foundations PR #16. Contents: `PullRequestState.mergedAt` (string or null, from GitHub's `merged_at`) in both
     `adapters.ts` copies, mapped by the adapter's PR-state read; migration `0020_ci_merged_at` adding
     `ci_installations.merged_at` (timestamp with time zone, nullable, no default, no index, no backfill); `CiRun.pr_number`
     nullable in both `eval-ci.ts` copies (the UI shows "—"); comment fixes in `eval-ci.ts` (`CiFilesRequest` is
     `POST /agents/:id/ci-files`; `CiRefreshResult` is `POST /ci/refresh`, and its `rejects[]` also lists runs skipped as
     'artifact expired'). The number `0020` is final: A needs no migration.
   - `observability.ts` (including `FindingAttribution`), `trace.ts`, `RunRequest` in `platform.ts` and
     `review-api.ts` (including `ReviewRunResponse`): owner A; B reads only.
   - `eval-ci.ts` (including `AgentManifest`, `CiResultArtifact`, `CiRun`): owner B; A reads only.
4. File owners
   - A only: `server/src/modules/reviews/**`, the PR page `client/src/app/repos/[repoId]/pulls/[number]/**`,
     `client/src/app/multi-agent-review/**`, the promoted `client/src/components/run-trace-drawer/**`,
     `client/src/components/run-log/**`, `client/src/components/finding-card/**`,
     `client/src/components/eval-case-action/**`, `client/src/lib/hooks/reviews.ts`, `client/src/lib/hooks/trace.ts`,
     `client/src/lib/hooks/multi-agent*.ts`, `client/messages/en/multiAgentReview.json`, `prReview.json`, `runs.json`.
   - B only: `server/src/modules/ci/**` (after the foundations port), `server/src/composition.ts`, `agent-runner/**`,
     the GitHub adapter beyond the foundations methods, the CI Runs route and the agent CI tab with their hooks and
     messages (exact paths in SPEC-05).
   - B writes `agent_runs` and `run_traces` rows only from `server/src/modules/ci/**`, through its own repository on the
     frozen schema; it never imports or edits `server/src/modules/reviews/**`. B fills `agent_runs.agent_name` and
     `agent_runs.agent_version` from the manifest and leaves `multi_run_id` empty.
   - B also writes `reviews` and `findings` rows of CI runs only from `server/src/modules/ci/**`, through its own
     repository, for runs with `agent_runs.source = 'ci'`; their attribution follows `FindingAttribution` with
     `source: 'ci'` and `multi_run_id: null`.
   - Neither feature changes `e2e/**`; browser checks are manual.
   - Shared (allowed in both `git diff --name-only` lists): `client/src/vendor/ui/nav.ts` (A adds only a GLOBAL group
     with `multi-agent`; B adds only an AUTOMATION group with `ci-runs`), `client/messages/en/shell.json` (each adds
     only its own keys; `nav.multi-agent` and `nav.ci-runs` already exist), `client/src/test/render.tsx` (each adds only
     its own message namespaces). `client/src/components/app-shell/helpers.ts` already maps both paths and is not
     changed.
   - Conflict rule at merge: only the shared files may conflict. B, rebasing on `main` after A, keeps both sides'
     entries in each shared file. Any other conflict is a boundary breach: stop and ask the user.
5. Database and ports per worktree (no two sessions share a DB or a port)
   - The main checkout keeps `./scripts/dev.sh` (container `devdigest-postgres`, 5432, API 3001, web 3000). Neither
     worktree runs `dev.sh`.
   - A (`../devdigest-review`): Postgres container `devdigest-review-pg` (image `pgvector/pgvector:pg16`) on host port
     5434 with its own named volume, API on 3201, web on 3200.
   - B (`../devdigest-ci`): Postgres container `devdigest-ci-pg` (image `pgvector/pgvector:pg16`) on host port 5435 with
     its own named volume, API on 3301, web on 3300.
   - Each worktree exports `DATABASE_URL` (its own port), `API_PORT`, `WEB_PORT` (used by the API for CORS) and
     `NEXT_PUBLIC_API_BASE` (its own API), starts the client with its explicit web port (the client dev script
     hard-codes 3000), installs its own dependencies in `server/`, `client/` and `reviewer-core/` (the server compiles
     reviewer-core from source; B also in `agent-runner/`), and runs `pnpm db:migrate` and `pnpm db:seed` in
     `server/`. No script is changed for this.
   - `./scripts/e2e.sh` is used only for the e2e flows; when run in a worktree, it gets these values
     (`E2E_PG_CONTAINER`, `E2E_PG_PORT`, `E2E_API_PORT`, `E2E_WEB_PORT`): A `devdigest-review-e2e-pg`, 5444, 3211,
     3210; B `devdigest-ci-e2e-pg`, 5445, 3311, 3310.
   - Provider keys come from `~/.devdigest/secrets.json` (read only, shared by all checkouts); never copied into a
     worktree.
6. Checks before each merge, run inside the worktree; failures are fixed in the same worktree.
   - `server/`: `pnpm typecheck`; `pnpm exec vitest run --exclude '**/*.it.test.ts'`; `pnpm exec vitest run .it.test`
     (Docker; the feature's integration tests); `pnpm arch:check`; `pnpm verify:l06` (the relevant L06 evals).
   - `client/`: `pnpm typecheck`; `pnpm test`.
   - `reviewer-core/` (only if touched, not planned for A): `npm run typecheck`; `npm test`.
   - `agent-runner/` (B only): as defined in SPEC-05.
   - Overlap: `git -C ../devdigest-review diff --name-only main...` and `git -C ../devdigest-ci diff --name-only main...`
     share no path outside the shared files of item 4.

## B's fills for the Shared agreements (SPEC-05 only, not part of the shared text)
- Item 2, `0019`: the columns listed under Module interactions → Tables.
- Item 2, `0019` also creates the table `ci_seen_runs` (Module interactions → Tables).
- Item 2, GitHub adapter methods: get repository, list completed workflow runs, list run artifacts, download artifact
  zip with a byte limit and no token on the redirect, read a PR's state by number, and the delete-paths and
  reset-to-base additions to the commit payload (Module interactions → Contracts), with doubles in
  `server/src/adapters/mocks.ts`.
- Item 2, B's contract additions: `AgentManifest` (`version`, `slug`, client copy), `CiExportInput`, `CiFilesRequest`,
  `CiInstallationStatus`, `CiInstallation`, `CiExport`, `CiResultArtifact` v2, `CiRun`, `CiRunsPage`, `CiRunDetail`,
  `CiRefreshResult` (`eval-ci.ts`), the two `RunTrace.config` fields (`trace.ts`), the adapter contract methods and the
  commit payload additions (`adapters.ts`).
- Item 2, files made byte-identical in both copies and added to the copy-comparison test: `eval-ci.ts`, `trace.ts`,
  `adapters.ts`, plus A's `observability.ts`, `platform.ts` and `review-api.ts`.
- Item 2, runner kept green: required `AgentManifest.version` and `slug` and the widened `CiResultArtifact` break the
  current runner's typecheck and tests (`manifest.test.ts`, `artifact.ts`); the foundations PR either makes the new
  fields optional for the current runner or adjusts its fixtures and artifact builder minimally, so that `agent-runner/`
  checks pass on `main` before B starts.
- Item 2, ported pure files: the workflow generator only for GitHub Actions (the CircleCI, Jenkins and Generic CLI
  generators are not ported), with actions pinned by the SHAs of AC-09 instead of finish's `@v4` tags, and the base-config
  step of AC-10. The dependency the ported files need is a YAML library in `server/package.json` and its lockfile
  (manifest serializer, workflow validator), added in the foundations PR (item 2, "plus the dependencies the ported
  files need").
- Item 6, `agent-runner/`: `pnpm install`; `pnpm typecheck`; `pnpm test`; `pnpm build` (the build output is what the
  export ships).

## Check commands
Feature B runs the checks of Shared agreements item 6 for `server/`, `client/` and `agent-runner/`, plus the overlap
check, before its PR and again after updating from `main` once A is merged. Today `pnpm verify:l06` compares only
`agent-evals.ts` between the two contract copies (`server/test/shared-evals-copies.test.ts`); after the foundations PR it
also compares every contract file that PR touched (Shared agreements item 2), so the same command covers B's contracts.
B changes no `CLAUDE.md`, skill or agent, so no harness eval is triggered.
Feature B's specific evidence: the manual browser checks of every `Verify: browser` criterion in the worktree's own stack,
and the Demo runbook below with its screenshots and links.

## Demo runbook
Repository `mshcherb/dev-digest` (tracker D-R). Steps belong to the stage-G session and the user; caveats are part of the
requirement.
1. Configure the exported agent with provider `openrouter` and model `deepseek/deepseek-v4-flash` (seed default,
   `server/src/db/seed.ts:16`), fail-on `critical`, post as GitHub review.
2. Export through the wizard; review the export PR by hand (permissions, triggers, fork guard, base-config step,
   secret use) before merging (lab flow step 2, V3). The export PR's own run shows the AC-91 notice.
3. The user adds `OPENROUTER_API_KEY` in Settings → Secrets and variables → Actions (the wizard never reads it). The
   repository setting "Allow GitHub Actions to create and approve pull requests" stays off: the runner never approves
   (AC-81), so the setting is not needed, and leaving it off keeps a bot approval from counting toward required reviews
   (whether it would count is Unverified, research B-3).
4. Merge the export PR into `main`. Caveat (a): this puts the workflow and bundled runner into `main`; reverting it
   after the demo is allowed.
5. Open a new same-repo test PR with a planted CRITICAL bug (not from a fork). Caveat (e): older open PRs get the
   check only after a new push or reopen. Caveat (c): the workflow runs on every PR, so the model stays the cheapest one.
6. Caveat (b): the user enables a ruleset on `main` requiring the DevDigest check only for the demo, and disables it
   afterwards, because it would also block homework PRs. The required check name is the one shown in the PR status box
   after the first run (expected "DevDigest Review", the job name; Unverified, research B-3). Caveat (d): that name must
   differ from `devdigest/self-review`.
7. Refresh CI Runs and compare the row with the Actions run (AC-75); inspect log and artifact for secrets (AC-74).
Criteria: AC-72 … AC-76.

Unverified GitHub behaviours, confirmed empirically in stage G (research B-3): the runs-listing answer for a workflow
file that has not run yet (likely 404; the spec only relies on AC-84); the status code of a refused `GITHUB_TOKEN`
approval (403 or 422; avoided by AC-81); the required-check context name (step 6); whether Workflows write is needed for
the git-data commit path (research B-2).

## Design review (gaps, UX proposals)
Decided (user answers, 2026-12-24):
- Pull channel instead of an authenticated endpoint (B12, B16, V11) — deviation stated at the top; AC-35 … AC-51.
- The CI Runs filter chip "All sources" (SCREENS 2.11) is dropped: GitHub Actions is the only source, so the chip would
  have one value; accepted design deviation (AC-55).
- The deterministic verdict approve would make the runner post `APPROVE` with `GITHUB_TOKEN`
  (`reviewer-core/src/output/to-review.ts`; pass-2 review #1) → never `APPROVE`, `COMMENT` instead; a failed post keeps
  the result (AC-81, AC-82).
- Script injection through event fields in `run:` (B13, page-1 line 159; pass-2 review #2) → AC-83 and the extended
  validator of AC-17.
- Installation slug, dedupe key, adapter gaps, stored status, 404 before the first run, seen records, single-pass CI
  (pass-2 review #3–#6, #8, #10, #11) → AC-22, AC-36, AC-50, AC-35, AC-44, AC-86, AC-84, AC-85, AC-54, Module
  interactions.
- Alternative targets drawn as equal cards (SCREENS 2.10, D3) → only GitHub Actions shown, generators not ported (AC-14).
- Mockup YAML `devdigest/review-action@v1` + `OPENAI_API_KEY` (D2) and prototype `runner.mjs` → bundled runner
  `.devdigest/runner/index.js` and `OPENROUTER_API_KEY` (AC-05, AC-11).
- Workflow preview lacks `permissions:` and the runner file (SCREENS 4.2, 4.7, G10) → AC-07, AC-16.
- Finish pins actions by `@v4` tags (research B-1) → full SHAs (AC-09).
- Finish checks out the PR head (video-5) → base config only (AC-10); finish's restore-from-base approach is acceptable.
- Prototype shows the workflow for every selected file and "editable" on all (SCREENS 2.10) → per-file content, editable
  only for the workflow (AC-16).
- No wizard loading, error or result state drawn (SCREENS 2.10) → AC-16, AC-23, AC-25, AC-26.
- Install target repository implicit, branch `devdigest/ci` not shown (SCREENS 2.10, 4.6) → repo picker, branch rule
  (AC-14, AC-20, AC-21).
- Video-5 "Secrets: Set" badge (SCREENS 4.11) → reminder only, no check (AC-23).
- Configure info box and `ci.json` "Requires a GitHub App" contradict the lab → corrected text (AC-18).
- CI Runs lacks repository, verdict and job link (SCREENS 4.4) → added (AC-53); design status vocabulary kept next to
  the verdict (AC-54).
- CI Runs filter chips static, no loading or failed-ingest state (SCREENS 2.11, 1) → AC-55, AC-57, AC-58.
- CI tab lacks workflow version, history and non-succeeded statuses (SCREENS 2.9, 4.5) → AC-65, AC-69.
- Fail CI on: design 3 values vs contract and Config tab 4 values (`agents.ts:25`) → four values, accepted design
  deviation (AC-67); applied only by re-export (AC-68).
- `CiResultArtifact` has no SHA, repository id or findings; the runner writes nothing on failure (code) → AC-28, AC-29.
- The runner rejects more than one manifest (code) → one agent per repository (AC-15, AC-27, AC-34).
- `reviews.pr_id` is required (`server/src/db/schema/reviews.ts:16`) → review rows only for imported PRs; other runs keep
  counts only (AC-41).
- Neither reviewer-core nor the runner caps model tokens (code) → 100 000 in / 16 000 out per attempt, over-cap diffs
  fail before any call (NFR-02, AC-79).

Corner cases the design and request do not cover: EC-3, EC-4, EC-7, EC-9, EC-11, EC-12, EC-13, EC-16 … EC-23, EC-25 …
EC-35.

Proposals (not requirements):
- P-1 (proposal): `persist-credentials: false` on the checkout step, so the job token is not left in the git config for
  later steps.
- P-2 (proposal): record `artifact-digest` from the upload step in the job summary as a second digest record
  (research B-2).
- P-3 (proposal): a "Run now" hint on the CI tab linking to the Actions page when no run has arrived 10 minutes after
  the export PR merged.
- P-4 (proposal): a Source badge (local / CI) in the agent's run history (G12, P3).

## Non-functional requirements
- NFR-01: (P1) The studio's export, ingest, CI Runs and CI tab shall make 0 model calls.
  Verify: integration — mocked LLM records no call during export and refresh.
- NFR-02: (P1) The CI review of one PR event shall use model `deepseek/deepseek-v4-flash` through OpenRouter, run
  single-pass for every agent (AC-85), and make at most 3 structured attempts with at most 3 HTTP tries each (at most 9
  provider requests);
  each attempt shall use at most 100 000 input tokens and at most 16 000 output tokens (reasoning tokens included,
  server insight 2026-12-09), so one attempt costs at most about $0.019 at $0.14 / $0.28 per 1M tokens; over-cap diffs
  are handled by AC-79.
  Verify: unit — runner with a counting stub provider: request count, the output cap sent with each request; manual —
  demo run tokens in the artifact.
- NFR-03: (P1) One refresh shall consider at most 30 runs per repository, list artifacts of at most 30
  unseen runs in total, never for a run already stored or seen and never for a `skipped` run, and download at most 20
  artifacts in total; per repository it shall make at most 1 run listing and 1 export-PR state read per `pr_open`
  installation.
  Verify: integration — counting fake GitHub client over 3 repositories with 30 unseen runs each; a second refresh over
  the same runs makes only the run listings and PR state reads.
- NFR-04: (P1) The system shall reject an artifact zip above 1 MB and stop inflating at 2 MB of output.
  Verify: integration — AC-39 fixtures.
- NFR-05: (P1) WHILE the CI Runs page is open, the UI shall request one refresh every 60 s, and none while it is closed.
  Verify: unit — fake timers.
- NFR-06: (P2) WHEN `GET /ci/runs` serves a workspace with 5 000 CI runs, the system shall respond with
  one page of 50 rows (AC-80) within 300 ms on a local machine.
  Verify: integration — timed request over seeded runs.
- NFR-07: (P1) The studio shall never store, log or return the value of `OPENROUTER_API_KEY`, and shall send the GitHub
  token only to the GitHub API host, never to an artifact redirect host.
  Verify: integration — fake transport and captured logs.
- NFR-08: (P1) The system shall write one API log line per export (agent id, repository, PR URL, workflow version) and
  one per repository per refresh (repository, runs listed, stored, skipped and rejected with reasons, duration), with no
  token, PR text or finding text.
  Verify: integration — captured log lines.
- NFR-09: (P1) One install shall make at most (number of generated files + 4) content-writing GitHub requests, below
  GitHub's secondary limit of 80 per minute.
  Verify: integration — counting fake client.
- NFR-10: (P1) The generated job shall stop after 10 minutes and run at most once at a time per PR (AC-12).
  Verify: unit — generated YAML.

## Inputs and provenance
| Input | Source | Trusted | Limits / freshness |
|---|---|---|---|
| Agent config (name, model, prompt, strategy, fail-on, version) | DB (`agents`), snapshot at export | Yes (local user) | Snapshot in the manifest; later changes need a re-export |
| Skills bodies | DB (`skills`, `agent_skills`) | Yes (local user; imported skills may hold third-party text) | Linked skills only |
| Target repository | Workspace repos (imported) | Yes (validated owner/name) | Picker only, no free text |
| Edited workflow YAML | User (wizard) | No: validated by rules (AC-17) on client and server | One file |
| Runner bundle | `agent-runner` build output on the studio host | Yes (built locally) | Missing → 409 |
| GitHub PAT | Studio secrets (`SecretsProvider`) | Yes | Needs the permissions of AC-25 / AC-48 |
| Workflow runs, artifacts metadata | GitHub Actions API | Yes for GitHub-attested fields | Newest 30 per repository per refresh |
| `devdigest-result.json` | Runner in the target repo's CI | No: produced by code a collaborator can change | 1 MB zip, 2 MB JSON, schema, AC-36 rules |
| PR diff, title, body | GitHub, inside CI | No (author content) | Wrapped as untrusted data by reviewer-core |
| Model output (findings) | OpenRouter, inside CI | No | Grounded; ≤ 100 findings, truncated texts |
| `OPENROUTER_API_KEY` | Target repo Actions secrets | Secret | Never seen by the studio |

Sources this spec was built from:
- `docs/homework/hw7/page-1.txt` (lines 26–57, 79–99, 132–196), `page-2.txt` (via brief), `docs/homework/hw7/brief.md`
  (L2–L5, B1–B16, M1–M3, G8–G12, V3, V5, V7, V8, V11, D2–D4), `docs/homework/hw7/tracker.md` (D-R, D-I, D-S).
- `docs/homework/hw7/design/SCREENS.md` §1, §2.9–2.11, §3, §4 (authoritative); prototype `screen_export.jsx`,
  `screen_cizruns.jsx`, `screen_agents.jsx:95-148`, `data2.jsx`, `chrome.jsx` (via SCREENS).
- `docs/homework/hw7/video-1.md` (block B, lethal trifecta), `video-2.md` (V11 pull ingest), `video-5.md` (export flow,
  workflow, PR #73 / #76).
- `docs/homework/hw7/evidence/I0/infra.md`, `evidence/I0/B-ci-tables-ui.md`; `evidence/S1/researcher-0.md`;
  researcher reports `evidence/S1/research-B-1-finish.md` (finish `ci/`, workflow, ingest gaps, runner diff) and
  `evidence/S1/research-B-2-github.md` (PAT permissions, run and artifact fields, 302 redirect, action SHAs, 2 December
  2026 change); `evidence/S1/research-A-2-finish.md` (via the dispatcher: ingest matched by agent name; 0013 columns).
- SPEC-04 `specs/2026-12-23-multi-agent-review/spec.md` (Shared agreements, `FindingAttribution`, AC-32, AC-62, AC-65).
- Code read: `agent-runner/src/{run,index,context,artifact}.ts`, `agent-runner/CLAUDE.md`, `agent-runner/package.json`;
  `server/src/vendor/shared/contracts/{eval-ci,trace}.ts`; `server/src/db/schema/{ci,runs,agents,reviews,repos}.ts`;
  `server/src/adapters/github/octokit.ts`; `server/src/http/error-status.ts`; `server/src/composition.ts`;
  `server/src/modules/agents/routes.ts`; `reviewer-core/src/review/run.ts`, `reviewer-core/src/llm/openrouter.ts`;
  `client/src/vendor/ui/nav.ts`, `client/src/components/app-shell/helpers.ts`, `client/messages/en/{ci,agents,shell}.json`,
  `client/src/app/agents/_components/AgentEditor/**` (tabs, ConfigTab fail-on values).
- Insights: root `insights.md` 2026-12-17 "`sdd.mjs coverage` does not see an AC whose id is followed by a priority tag"
  (AC id format); `server/insights.md` 2026-11-29 "`fflate` `unzipSync` trusts the size the zip declares" (AC-39),
  2026-12-08 "the umbrella `octokit` retries and throttles unless both plugins are disabled" (NFR-03 counts),
  2026-11-29 "a zod response schema drops unknown fields and 500s on a type mismatch" (CI route responses),
  2026-12-17 "model text with NUL or a lone surrogate … `jsonb` rejects the insert" (AC-42), 2026-12-09 "OpenRouter
  `deepseek-v4-flash` spends a small output cap on reasoning" (NFR-02), 2026-12-17 "`agents.version` does not identify
  what the agent sends to the model" (manifest version caveat), 2026-11-21 "`.gitignore` mentions a missing
  `agent-runner/`" (`!agent-runner/dist/`).
- User answers to round 1 (relayed 2026-12-24): all recommendations of questions 1–7 accepted; model
  `deepseek/deepseek-v4-flash` confirmed final (2026-12-24).
- User answers to round 2 (relayed 2026-12-24): option (a) for all 7 open questions, thresholds as proposed (token caps,
  counts-only runs for non-imported PRs, YAML dependency in the foundations PR, completed runs only, joined refresh,
  300 ms / 50 rows, rejected runs stored as failed, Configure warning).
- Pass-2 review `docs/homework/hw7/evidence/S1/review-B.md` (fresh spec-creator, 25 findings), all fixes accepted by the
  user (2026-12-24) with the coordinator's choices; researcher follow-up `docs/homework/hw7/evidence/S1/research-B-3-github.md`
  (runs listing 404, `GITHUB_TOKEN` approval setting, check context name: Unverified, to confirm in stage G).
- Code read for the review fixes: `server/src/vendor/shared/adapters.ts` (`CommitFilesPayload`, via the review),
  `reviewer-core/src/output/to-review.ts` (APPROVE event, via the review), `server/test/shared-evals-copies.test.ts`
  (compares only `agent-evals.ts`, via the review), `.gitignore` (`!agent-runner/dist/`).
- Contract follow-up (user, 2026-12-24, option (a) for three plan questions): `plan.md` section "Precondition: contract
  follow-up PR" of feature B; applied in AC-37, AC-45, AC-49, AC-50, AC-51, Module interactions and Shared agreements
  item 3.
- Not read: `upstream/lesson-7-lab/multiagents-finish` directly (no git access); its content comes from research B-1.

## Untrusted inputs
- `devdigest-result.json`: produced by runner code that any collaborator with write access can change in a same-repo PR
  (under `pull_request` the workflow file of the PR runs). Handling: accepted only after the GitHub-attested checks of
  AC-36, size caps (AC-39), digest when present (AC-38), schema validation; texts cleaned (AC-42) and truncated (AC-32);
  never interpreted as commands, URLs to fetch or paths on the studio host; only the entry `devdigest-result.json` is
  read (AC-87); the job URL never comes from it (AC-88). Residual risks, accepted: a malicious collaborator can forge
  findings for their own PR; they cannot inject another repository's or commit's result. When the run's PR list is empty
  (EC-30, AC-103), the artifact's PR number is not checked, so such a collaborator could attach findings to another
  imported PR of the same repository.
- PR diff, title, body and comments (inside CI): passed to the model only through reviewer-core's `wrapUntrusted` and
  injection guard; never turned into shell commands, workflow inputs or extra permissions; event fields reach steps only
  as `env` values or the event file, never interpolated into `run:` (AC-83); the job runs no PR code with the secret
  (AC-10).
- Posted review: never `APPROVE` (AC-81), so the bot cannot add an approval to a PR it read untrusted text from.
- CI findings shown on A's PR page are model output like local findings and use the same text rendering.
- Model output (findings, verdict text): grounded against the diff; the gate and exit code come from severities, not the
  model's verdict (AC-31); rendered as text in the studio (AC-62).
- Edited workflow YAML: validated by rules on client and server (AC-17) before it is committed.
- GitHub API responses: parsed by schema; the artifact redirect URL is used once, without the token (AC-39, NFR-07).
- Job URLs and PR URLs from GitHub: shown only as links opened in a new tab without opener (AC-60).
- Skill bodies may contain third-party text: they enter the CI prompt as today's local prompt does; no new handling.

## Traceability
| Source | AC-NN or NFR-NN | Verify |
|---|---|---|
| US-1 wizard | AC-13, AC-14, AC-92, AC-15, AC-16, AC-93, AC-17, AC-18, AC-19, AC-100, AC-78, AC-106 | browser, unit, integration |
| US-2 preview files | AC-01, AC-02, AC-03, AC-04, AC-05, AC-90, AC-06, AC-16, AC-17 | unit, integration, browser |
| US-3 install PR / zip | AC-20, AC-21, AC-96, AC-22, AC-23, AC-24, AC-25, AC-26, AC-97, AC-27, NFR-09 | integration, unit |
| US-4 workflow security | AC-07, AC-08, AC-09, AC-10, AC-91, AC-11, AC-12, AC-83, AC-33, AC-81, NFR-10 | unit, manual |
| US-5 CI review | AC-28, AC-29, AC-30, AC-31, AC-32, AC-34, AC-72, AC-79, AC-81, AC-82, AC-85, AC-89, NFR-02 | unit, manual |
| US-6 Fail CI on | AC-31, AC-67, AC-68, AC-104, AC-73 | unit, integration, manual |
| US-7 verified ingest | AC-35 … AC-51, AC-84, AC-86, AC-87, AC-88, AC-94, AC-101, AC-102, AC-103, AC-75, NFR-03, NFR-04, NFR-07 | integration, manual |
| US-8 CI Runs | AC-52 … AC-63, AC-95, AC-98, AC-99, AC-80, AC-107, NFR-05, NFR-06 | browser, unit, integration |
| US-9 CI tab | AC-64 … AC-71, AC-104, AC-105 | unit, browser |
| US-10 demo | AC-72, AC-73, AC-74, AC-75, AC-76 | manual |
| US-11 trace provenance | AC-28, AC-43, AC-59 | unit, integration, browser |
| EC-1 | AC-06 | integration, unit |
| EC-2 | AC-05, AC-90 | integration |
| EC-3 | AC-03 | unit |
| EC-4 | AC-02 | unit |
| EC-5 | AC-92 | unit |
| EC-6 | AC-15, AC-27 | unit, integration |
| EC-7 | AC-21, AC-96 | integration |
| EC-8 | AC-25 | integration |
| EC-9 | AC-97, AC-35 | integration |
| EC-10 | AC-17, AC-83 | unit, integration |
| EC-11 | AC-19, AC-100 | unit |
| EC-12 | AC-91 | unit, manual |
| EC-13 | AC-10, AC-33 | unit |
| EC-14 | AC-08, AC-86 | unit, integration |
| EC-15 | AC-29, AC-40 | unit, integration |
| EC-16 | AC-45 | integration |
| EC-17 | AC-32 | unit |
| EC-18 | AC-36, AC-37, AC-87 | integration |
| EC-19 | AC-39, NFR-04 | integration |
| EC-20 | AC-38, AC-101 | integration |
| EC-21 | AC-49, AC-86 | integration |
| EC-22 | AC-44 | integration |
| EC-23 | AC-35, NFR-03 | integration |
| EC-24 | AC-48, AC-57 | integration, unit |
| EC-25 | AC-94, AC-59 | integration, browser |
| EC-26 | AC-46 | integration |
| EC-27 | AC-102 | integration |
| EC-28 | AC-35, AC-40 | integration |
| EC-29 | AC-68, AC-104 | unit, integration |
| EC-30 | AC-103 | integration |
| EC-31 | AC-62, AC-42 | unit, integration |
| EC-32 | AC-22, AC-50, AC-69 | integration, unit |
| EC-33 | AC-79, NFR-02 | unit |
| EC-34 | AC-80, AC-107, NFR-06 | unit, integration |
| EC-35 | AC-37, AC-44 | integration |
| EC-36 | AC-89 | unit |
| EC-37 | AC-81 | unit |
| EC-38 | AC-82 | unit |
| EC-39 | AC-84 | integration |
| EC-40 | AC-36, AC-22 | integration |
| EC-41 | AC-85, NFR-02 | unit |
| EC-42 | AC-86, NFR-03 | integration |
| Design: pull channel (B12, B16, V11) | AC-35 … AC-51 | integration |
| Design: only GitHub Actions target (D3, B4) | AC-14 | unit |
| Design: bundled runner, OPENROUTER key (D2, B8) | AC-05, AC-11 | integration, unit |
| Design: permissions block, runner file listed (G10) | AC-07, AC-16 | unit, browser |
| Design: SHA pins | AC-09 | unit |
| Design: base config | AC-10 | unit, manual |
| Design: per-file preview, editable workflow only | AC-16 | browser |
| Design: wizard loading, error, result | AC-16, AC-23, AC-25, AC-26 | unit, integration |
| Design: repo picker, branch `devdigest/ci` | AC-14, AC-20, AC-21 | unit, integration |
| Design: no secret badge | AC-23 | unit |
| Design: corrected Configure note | AC-18 | unit |
| Design: CI Runs repo, verdict, job link (G8) | AC-53, AC-54, AC-60 | browser, unit |
| Design: CI Runs filters, refresh, states (G8) | AC-55, AC-56, AC-57, AC-58 | unit |
| Design: CI tab version, history, statuses (G9) | AC-65, AC-69 | unit |
| Design: Fail CI on four values | AC-67, AC-68 | unit, integration |
| Design: artifact widening, failure artifact | AC-28, AC-29 | unit |
| Design: one agent per repository | AC-15, AC-27, AC-34 | unit, integration |
| Design: review rows need an imported PR | AC-41 | integration |
| Design: no token cap in engine or runner | NFR-02, AC-79 | unit |
| Failure: diff over the input cap | AC-79 | unit |
| Failure: run fails verification | AC-37 | integration |
| Design: nav AUTOMATION → CI Runs (G11, V5) | AC-52 | browser |
| Failure: runner failure | AC-29 | unit |
| Failure: GitHub unreachable or forbidden | AC-25, AC-26, AC-48 | integration |
| Failure: artifact missing or expired | AC-45, AC-49 | integration |
| Failure: list load or refresh fails | AC-57, AC-98, AC-105 | unit |
| Failure: post fails after the result | AC-82 | unit |
| Failure: key missing in the job | AC-89 | unit |
| Failure: workflow not registered yet | AC-84 | integration |
| Design: "All sources" chip dropped | AC-55 | unit |
| Design: never APPROVE (review #1) | AC-81, AC-82 | unit |
| Design: no event interpolation in `run:` (review #2) | AC-83, AC-17 | unit, integration |
| Design: slug snapshot, dedupe by run metadata (review #3, #4) | AC-22, AC-36, AC-44, AC-50 | integration |
| Design: adapter commit and PR-state additions (review #5) | AC-27, AC-96, AC-47 | integration |
| Design: stored status done / failed (review #6) | AC-40, AC-54 | integration |
| Design: CI findings on A's PR page (review #7) | AC-41 | integration |
| Design: seen records, no listing for skipped (review #11) | AC-86, NFR-03 | integration |
| Design: zip entry and job URL source (review #15, #16) | AC-87, AC-88, AC-60 | integration, unit |
| Design: empty prompt data in CI traces (review #17) | AC-43 | integration |
| Design: runner build not committed (review #21) | AC-05 | integration |
| NFR model calls (studio, CI) | NFR-01, NFR-02 | integration, unit |
| NFR GitHub call budget | NFR-03, NFR-09 | integration |
| NFR size caps | NFR-04 | integration |
| NFR refresh interval | NFR-05 | unit |
| NFR latency | NFR-06 | integration |
| NFR secrets | NFR-07, AC-30, AC-74 | integration, unit, manual |
| NFR observability | NFR-08 | integration |
| NFR job limits | NFR-10 | unit |
| Workspace scoping | AC-77 | integration |

## Open questions
None. Resolved (rounds 1 and 2, the pass-2 review and its follow-up, user answers 2026-12-24; the answers are in the
body):
0. Resolved: at most 30 artifact listings in total per refresh, next to the cap of 20 downloads (NFR-03).
1. Resolved: 100 000 input / 16 000 output tokens per attempt; over-cap diff fails "diff too large" with a failure
   artifact (NFR-02, AC-79, EC-33).
2. Resolved: a run for a non-imported PR keeps counts only, "Findings are on GitHub" (AC-94, AC-59, EC-25).
3. Resolved: the foundations PR adds the YAML library (Shared agreements item 2, "plus the dependencies the ported files
   need"; B's fills).
4. Resolved: only completed runs are stored and shown (AC-46, EC-26).
5. Resolved: a concurrent refresh joins the running one; `GET /ci/runs` within 300 ms over 5 000 runs, 50 rows per page
   with "Load more" (AC-51, AC-80, NFR-06, EC-27, EC-34).
6. Resolved: a run failing verification is stored as failed "Rejected by ingest: <rule>", not downloaded again, no
   findings (AC-37, EC-35).
7. Resolved: Configure change after a workflow edit warns, confirms and regenerates (AC-19, EC-11).
