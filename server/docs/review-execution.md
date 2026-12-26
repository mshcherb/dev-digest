# Review execution

What happens from `POST /pulls/:id/review` until the review, findings, cost and score are
in the database. How PRs and diffs get in first: [repo-and-pr-ingestion.md](repo-and-pr-ingestion.md).
Live progress and the trace: [run-events-and-trace.md](run-events-and-trace.md). What the engine
does inside `reviewPullRequest`: [`../../reviewer-core/docs/review-engine.md`](../../reviewer-core/docs/review-engine.md).

## The sequence

```mermaid
sequenceDiagram
  participant UI as client
  participant R as POST /pulls/:id/review
  participant S as ReviewService
  participant X as ReviewRunExecutor (background)
  participant I as intent facade
  participant E as reviewer-core reviewPullRequest
  participant DB as Postgres
  UI->>R: { agentId } or { all: true } or { agentIds }
  R->>S: resolveTargets → runReview
  S->>DB: insert agent_runs (status 'running') per agent
  S-->>UI: { runs: [{run_id, agent_id, agent_name}], reviews: [], multi_run_id }
  S-)X: executeRuns (not awaited)
  X->>X: loadDiff once (git diff → pr_files fallback)
  X->>I: forReview once, 45 s deadline
  I-->>X: intent slot, or null (run goes on without it)
  loop each agent (at most 4 at once, see multi-agent-review.md)
    X->>X: resolve provider, build callers / repo map / rank note / skills
    X->>E: reviewPullRequest(...)
    E-->>X: grounded review + tokens + cost
    X->>DB: insert reviews + findings, markReviewed(head_sha)
    X->>DB: completeAgentRun('done') + saveRunTrace
  end
```

## 1. Request and targets

- The route has its own rate limit of 10 per minute, since every call can fan out into LLM
  calls. The body is parsed by hand with `RunRequest.parse(req.body ?? {})`, so an empty body is
  allowed: `server/src/modules/reviews/routes.ts:27` (`/pulls/:id/review`).
- `resolveTargets`: `all: true` → every **enabled** agent; `agentId` → that agent (404 if
  missing); `agentIds` → each of 1–8 distinct ids (404 if one is not an agent of the workspace; this
  starts a multi-agent run, see [multi-agent-review.md](multi-agent-review.md)); none of the three, or
  `agentIds` combined with another field → `invalid_run_request` 400:
  `server/src/modules/reviews/service.ts:84` (`ReviewService.resolveTargets`),
  `server/src/modules/reviews/domain/run-request.ts:29` (`parseRunMode`).

## 2. Runs are created first, executed later

`runReview` creates one `agent_runs` row per agent **before** any work, so the client gets
`run_id`s at once and can subscribe to events. It then fires `executeRuns` with `void … .catch()`
and returns: `server/src/modules/reviews/service.ts:143` (`ReviewService.runReview`). The row
starts as `status: 'running'`: `server/src/modules/reviews/repository/run.repo.ts:120` (`createAgentRun`).
With `agentIds` the rows are created by `createWithRuns` in one transaction instead, together with the
parent `multi_agent_runs` row.

This is fire-and-forget, not JobRunner. Nothing persists the queue: a restart loses in-flight
runs, and the boot reaper marks them failed (see [run-events-and-trace.md](run-events-and-trace.md)).

## 3. Shared pre-work: the diff, then the intent

`executeRuns` loads the diff **once** for all agents:
`server/src/modules/reviews/run-executor.ts:95` (`ReviewRunExecutor.executeRuns`).

- `loadDiff` tries `git diff base...head` on the clone. An error or an empty diff falls through to
  `diffFromPrFiles`, which glues the stored `pr_files.patch` rows into a synthetic unified diff:
  `server/src/modules/reviews/diff-loader.ts:12` (`loadDiff`),
  `server/src/modules/reviews/diff-loader.ts:33` (`diffFromPrFiles`).
- If the diff cannot load at all, `failAll` marks **every** queued run `failed` with the error
  text and saves a trace from the buffered log: `server/src/modules/reviews/run-executor.ts:115` (`failAll`).

### The intent step

After the diff, the executor asks for the PR intent **once** for the whole set of runs, so every
agent gets the same snapshot: `server/src/modules/reviews/run-executor.ts:119` (`deriveIntent`).

- It goes through the `ReviewIntent` port (`server/src/modules/reviews/application/ports.ts:89`),
  which `composition.ts` fills with the intent module's facade: `server/src/composition.ts:81`
  (`intent`). Without a wired port the step does not run:
  `server/src/modules/reviews/run-executor.ts:176` (`deriveIntent`).
- The facade runs `EnsurePrIntent` in `if_changed` mode:
  `server/src/modules/intent/index.ts:75` (`forReview`). It reads the linked documents and issues,
  then reuses the stored intent when the hash of all inputs is unchanged, or when GitHub is
  unreachable and the inputs known before any GitHub call are unchanged. Otherwise it makes one
  model call and stores the result:
  `server/src/modules/intent/application/ensure-pr-intent.ts:153` (`compute`).
- "GitHub is unreachable" means every attempted linked read is `unavailable`, or one that is now
  `unavailable` was `used` in the stored intent:
  `server/src/modules/intent/domain/staleness.ts:46` (`isGitHubUnreachable`). Only reads actually
  made count as attempted: not `skipped_limit` entries, documents `unsupported` by their extension
  (`server/src/modules/intent/application/ensure-pr-intent.ts:286`, `notRead`) or `not_fetched`
  ones. A source that was `used` counts as lost only if it is now `unavailable`, not on another
  answer such as `not_found`.
- The executor passes the diff's files and their hunks. They stand in only while the PR has no
  stored `pr_files` rows: `server/src/modules/reviews/helpers.ts:97` (`changedFilesOf`),
  `server/src/modules/intent/domain/evidence.ts:131` (`effectiveFiles`).
- The step never fails a run. On an error, or after `INTENT_DEADLINE_MS = 45_000`
  (`server/src/modules/reviews/constants.ts:15`), the run log gets an `info` line and the review
  goes on without an intent: `server/src/modules/reviews/run-executor.ts:168` (`deriveIntent`).
  The deadline does not cancel the computation behind it (`server/src/platform/resilience.ts:13`,
  `withTimeout`).

The log lines are listed in [run-events-and-trace.md](run-events-and-trace.md#intent-lines).

## 4. Per agent, in a pool of 4

Agents run through a bounded pool, at most 4 at once (`MAX_PARALLEL_AGENTS`); the next waiting agent starts
when one ends. A failure in one agent is caught and logged; the others still run:
`server/src/modules/reviews/run-executor.ts:154` (`runWithLimit`). A single-agent request is a pool of one;
`{ all: true }` can run up to 4 enabled agents together. More in [multi-agent-review.md](multi-agent-review.md#executing).

Inside `runOneAgent` (`server/src/modules/reviews/run-executor.ts:256`; the per-step line numbers in the
rest of this file were taken before multi-agent review and are unverified, search by symbol):

1. **Provider.** `container.llm(agent.provider)` throws when the key is missing; that becomes a
   failed run: `server/src/modules/reviews/run-executor.ts:227` (`runLog.step`). How providers
   and cost work: [llm-providers-and-cost.md](llm-providers-and-cost.md).
2. **Context built by the server.** Repo-intel context is gated by the per-agent toggle
   `agent.repoIntel !== false`: `server/src/modules/reviews/run-executor.ts:237` (`repoIntelOn`).
   - callers digest from `repoIntel.getCallerSignatures` (10 rows max):
     `server/src/modules/reviews/run-executor.ts:412` (`buildCallersDigest`)
   - repo skeleton from `repoIntel.getRepoMap`, dropped when degraded or empty:
     `server/src/modules/reviews/run-executor.ts:449` (`buildRepoMapDigest`)
   - a one-line note when changed files are in the top 5% by rank, appended to the task line:
     `server/src/modules/reviews/run-executor.ts:469` (`buildRankNote`)
   - every enrichment is best-effort: an error never fails the run. Most turn into a Live Log
     `info` line; `buildRankNote` swallows its error silently (bare `catch { return ''; }`, no log
     line): `server/src/modules/reviews/run-executor.ts:483` (`buildRankNote`).

   Not gated by that toggle: the agent's linked and enabled skills, in the agent's order
   (`server/src/modules/reviews/run-executor.ts:278`, `runSkills.load`), the attached project
   documents (`server/src/modules/reviews/run-executor.ts:284`, `collectProjectContext`, see
   [Project context](#project-context)) and the intent slot.
3. **Engine call.** `reviewPullRequest` gets the system prompt, model, diff, provider, strategy,
   the optional slots above (spread in only when present), `prDescription` from `pull.body`,
   `intent`, `specs` (the project documents, only when at least one was read), the task line, a
   `sessionId` of `owner/name#number:agent`, an `onEvent` bridge and `checkCancelled`:
   `server/src/modules/reviews/run-executor.ts:290` (`reviewPullRequest`),
   `server/src/modules/reviews/run-executor.ts:310` (`specs`). Agents get the intent slot, not the
   text of a linked plan: a PR's linked documents are not passed.
4. **Strategy.** `agent.strategy ?? REVIEW_STRATEGY`, and `REVIEW_STRATEGY` is `'single-pass'`
   (whole diff in one call) on purpose; the engine's own default `'auto'` is not used from the
   studio: `server/src/modules/reviews/constants.ts:12` (`REVIEW_STRATEGY`).

## Project context

Documents a user attached to an agent or a skill for one repository (Context tab) are read from
the local clone on every run and injected as a `## Project context` section. The stored rows are
`(repository, path)` pairs only; the text is never stored. Code:
`server/src/modules/project-context/` (module facade `collectForRun`:
`server/src/modules/project-context/index.ts:24`, `ProjectContextFacade`). The routes are in the
[API map](../README.md#api-map-starter).

```mermaid
flowchart TD
  A["effective paths of the agent<br/>(own, then linked enabled skills)"] --> B{"clone root usable?"}
  B -->|no| S1["every path skipped: unreadable"]
  B -->|yes| R["read each path<br/>(contained, strict UTF-8, 256 KB cap)"]
  R -->|fails| S2["skipped with the read reason"]
  R -->|ok| T["count tokens on the text read"]
  T --> BU{"fits the 12 000-token budget?"}
  BU -->|no| S3["skipped: over budget"]
  BU -->|yes| IN["injected, in order"]
  IN --> SEC["reviewer-core formatProjectContext"]
```

Legend: rectangles are steps, diamonds are decisions; the "skipped" boxes end in a trace entry and a
log line. Not rendered (written by hand).

### Which documents are effective

- The agent's own attachments for this repository in saved order, then the paths of each linked
  **and enabled** skill in the agent's skill order, each path once (the first position wins):
  `server/src/modules/project-context/domain/effective-documents.ts:18` (`mergeEffective`),
  skills from `promptSkillsFor`: `server/src/modules/project-context/application/collect-run-context.ts:54`
  (`CollectRunContext.execute`).
- Attachments of another repository are never read, so they leave no skipped entry:
  `server/src/modules/project-context/infrastructure/drizzle-context-attachments.repository.ts:11`
  (`listForAgent`, filtered by `repoId`).
- No document at all (nothing attached, or no repo checkout) returns an empty result: no section, no
  log line, no new trace fields:
  `server/src/modules/project-context/application/collect-run-context.ts:52` and `:64`.
- No model is called to find, choose, summarise or count documents (zero added calls per run).

### What counts as a document (discovery)

A path is a project document only when `classifyDocumentPath` gives it a source label. The `###`
heading in the prompt is trusted text built from the path, so the rule is strict:
`server/src/modules/project-context/domain/document-path.ts:16` (`classifyDocumentPath`).

- The whole path matches `^[A-Za-z0-9._/-]+$`: ASCII letters, digits, `.`, `_`, `-`, `/`. A name with
  a space, non-ASCII letter or any markup character is **not discovered**:
  `server/src/modules/project-context/domain/document-path.ts:5` (`SAFE_PATH`).
- At most 1024 UTF-8 bytes: `server/src/modules/project-context/domain/constants.ts:10` (`MAX_PATH_BYTES`).
  `ContextAttachmentsInput` has the same cap per path, and at most 500 paths:
  `server/src/vendor/shared/contracts/project-context.ts:46`.
- Relative, no empty, `.` or `..` segment, no segment starting with `.` (so `.git/` and dot folders
  are out) and no `node_modules` segment (any case).
- The name ends in `.md` (any case). Source label: the nearest of the folders `specs`, `docs`,
  `insights` (from the file outwards), else a file named `insights.md` anywhere.
- At most 256 KB, a regular file that resolves (after symlinks) inside the clone and outside `.git/`:
  `server/src/modules/project-context/domain/constants.ts:4` (`MAX_DOCUMENT_BYTES`),
  `server/src/platform/contained-read.ts:30` (`resolveContainedFile`).
- For a symbolic link the **real target** path (relative to the clone root) must pass the same rule,
  so `docs/env.md -> ../.env` is refused. Symlinked folders are not followed:
  `server/src/modules/project-context/infrastructure/fs-document.source.ts:49` (`scan`),
  `:93` (`read`).
- The scan skips names starting with `.` and `node_modules` while walking; an unreadable sub-folder
  is skipped, not fatal.

Listing order is plain code-point comparison (upper case before lower case), capped at 500 documents
with `total_found` counting all: `server/src/modules/project-context/domain/listing.ts:2`
(`comparePaths`), `server/src/modules/project-context/domain/constants.ts:6` (`LIST_LIMIT`),
`server/src/modules/project-context/application/list-documents.ts:42`.

### Clone states

The root that is read is always `clonePathFor(owner/name)` of the workspace's repo row, never a path
from a request:
`server/src/modules/project-context/application/discover-documents.ts:18` (`discoverDocuments`).

| State | When | Page and tab reads | Run |
|---|---|---|---|
| not cloned | `repos.clone_path` is null, or the clone folder does not exist | `repo_not_cloned`, HTTP 409 | every effective path skipped as `unreadable` |
| unreadable | the folder exists but cannot be read (not a directory, no access) | `repo_clone_unreadable`, HTTP 409 | same |
| ok | the folder is a readable directory | list / read works | documents are read |

Codes: `server/src/http/error-status.ts:26`, `:27`. Root check:
`server/src/modules/project-context/infrastructure/fs-document.source.ts:38` (`checkRoot`). A repo
outside the workspace is `not_found`: `discover-documents.ts:24`.

### Collection at run time

`CollectRunContext.execute` reads each effective path again at run time (the list may be stale),
with the same rules as discovery, and counts tokens on the text it actually read, never from the
listing cache: `server/src/modules/project-context/application/collect-run-context.ts:72`
(`execute`), `server/src/modules/project-context/infrastructure/cached-document-tokens.ts:11`.
A file that fails a rule is skipped, the run goes on.

### Budget: 12 000 tokens per call

Documents are taken whole, in order, while the running total stays at or below 12 000 tokens. One
that does not fit is left out whole (`over budget`) and **later, smaller ones that fit are still
taken**: `server/src/modules/project-context/domain/run-budget.ts:12` (`selectWithinBudget`),
`server/src/modules/project-context/domain/constants.ts:2` (`RUN_BUDGET_TOKENS`). Over-budget
entries are appended after the read failures in `skipped`
(`server/src/modules/project-context/application/collect-run-context.ts:87`). The same section goes
into every per-file call of map-reduce, so the budget is per model call, not per run
(`reviewer-core/src/review/run.ts:176`, `assemblePrompt`).

### Skip reasons

| Reason | Cause | Code |
|---|---|---|
| `missing` | the file is gone (ENOENT) | `server/src/platform/contained-read.ts:53` |
| `unreadable` | invalid UTF-8, a NUL byte, any other read error, or the clone is not cloned / unreadable | `server/src/platform/contained-read.ts:75`, `server/src/modules/project-context/application/collect-run-context.ts:75` |
| `too large` | more than 256 KB | `server/src/platform/contained-read.ts:50` |
| `refused` | the path fails the safe-path rule, escapes the clone, points into `.git/`, is not a regular file, or a symlink target fails the rule | `server/src/modules/project-context/infrastructure/fs-document.source.ts:94`, `server/src/platform/contained-read.ts:36` |
| `over budget` | did not fit the 12 000-token budget | `server/src/modules/project-context/domain/run-budget.ts:12` |

The enum is `SpecSkipReason`: `server/src/vendor/shared/contracts/trace.ts:66`.

### Log lines

All are `info` (an `error` line would toast in the UI). A thrown error in the whole step is one
line and the run goes on without the section:
`server/src/modules/reviews/run-executor.ts:436` (`collectProjectContext`).

| Line | When |
|---|---|
| `project context: skipped <path> (<reason>)` | once per skipped document |
| `project context: <n> read · <m> skipped · ≈<t> tokens` | when the agent had at least one effective document; `t` is the injected total |
| `project context: unavailable — <ErrorName>` | the facade threw; only the error name is logged |

### What the engine gets and what is saved

- `specs` is passed only when at least one document was read, so with none (or all skipped) the
  section is absent and `prompt_assembly.specs` is null:
  `server/src/modules/reviews/run-executor.ts:310`. Section format:
  [`../../reviewer-core/docs/review-engine.md`](../../reviewer-core/docs/review-engine.md#project-context-section).
- The trace gets `specs_read`, and, when the agent had any effective document, `specs_read_tokens`,
  `specs_tokens` and `specs_skipped`: `server/src/modules/reviews/run-executor.ts:393`,
  `server/src/modules/reviews/run-executor.ts:21` (`specsTraceFields`). See
  [run-events-and-trace.md](run-events-and-trace.md#project-context-in-the-trace).

## 5. Persisting the result

On success, in this order:

- `insertReview` with `kind: 'review'`, `agentId`, **`runId`**, verdict, summary and the engine's
  recomputed score: `server/src/modules/reviews/run-executor.ts:296` (`insertReview`).
  `reviews.run_id` is the only link from a run to its findings (no FK).
- `insertFindings` writes only the findings that survived grounding:
  `server/src/modules/reviews/repository/review.repo.ts:29` (`insertFindings`).
- `markReviewed(pull.id, pull.headSha)` sets `last_reviewed_sha`, which drives the list status:
  `server/src/modules/reviews/run-executor.ts:312` (`markReviewed`).
- `countBlockers(keptFindings, agent.ciFailOn)` gives a deterministic blocker count, ignoring the
  model's verdict: `server/src/modules/reviews/run-executor.ts:318` (`countBlockers`).
- The skills that were in the prompt are recorded for the run:
  `server/src/modules/reviews/run-executor.ts:323` (`runSkills.record`).
- `completeAgentRun('done', …)` stores duration, tokens, `cost_usd`, findings count, the grounding
  summary (`"k/n passed"`), score and blockers:
  `server/src/modules/reviews/run-executor.ts:324` (`completeAgentRun`). The intent call's tokens
  and cost are not part of them; they are stored in `pr_intent`.
- `saveRunTrace` then `runBus.complete`: `server/src/modules/reviews/run-executor.ts:370` (`saveRunTrace`).

On failure or cancel, see [run-events-and-trace.md](run-events-and-trace.md#failure-and-cancel).

## 6. After the run: finding actions

`POST /findings/:id/accept|dismiss` sets `accepted_at` / `dismissed_at`. The workspace check goes
through the finding's PR; any other action is `invalid_action` 400:
`server/src/modules/reviews/findings.ts:11` (`actOnFinding`). Accepted or dismissed findings
still count in the PR list totals ([pr-list-aggregates.md](pr-list-aggregates.md)).

## Pitfalls

- With several agents, a slow first agent delays all others. Do not read "fire-and-forget" as
  "parallel".
- The first agent also waits for the intent step, up to the 45 s deadline.
- `reviews.agent_id` and `reviews.run_id` are plain uuids without FKs:
  `server/src/db/schema/reviews.ts:19` (`reviews.agentId`). Deleting an agent leaves its reviews in place.
