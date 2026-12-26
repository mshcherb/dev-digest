# Data model

The tables the starter reads and writes today (the eval tables included), how they link, what the nullable
columns mean, and which tables sit empty until a roadmap milestone fills them. Schema files are
`server/src/db/schema/<domain>.ts`, re-exported by `server/src/db/schema.ts`. The rules for
the PR list's score, cost and findings live only in [pr-list-aggregates.md](pr-list-aggregates.md).

## The review path

```mermaid
erDiagram
  repos ||--o{ pull_requests : "repo_id (cascade)"
  pull_requests ||--o{ pr_files : "pr_id (cascade)"
  pull_requests ||--o{ pr_commits : "pr_id (cascade)"
  pull_requests ||--o| pr_intent : "pr_id PK (cascade)"
  pull_requests ||--o{ agent_runs : "pr_id (set null)"
  agents ||--o{ agent_runs : "agent_id (set null)"
  multi_agent_runs ||--o{ agent_runs : "multi_run_id (set null)"
  pull_requests ||--o{ multi_agent_runs : "pr_id (cascade)"
  agent_runs ||--o| run_traces : "run_id PK (cascade)"
  pull_requests ||--o{ reviews : "pr_id (cascade)"
  agent_runs ||..o{ reviews : "reviews.run_id (no FK)"
  agents ||..o{ reviews : "reviews.agent_id (no FK)"
  reviews ||--o{ findings : "review_id (cascade)"
```

Solid lines are real foreign keys; dotted lines are plain uuid columns without a constraint.

| Table | Key facts | Code |
|---|---|---|
| `repos` | unique `(workspace_id, full_name)`; `clone_path` set by the clone job | `server/src/db/schema/repos.ts:5` (`repos`) |
| `pull_requests` | unique `(repo_id, number)`; `status` = GitHub merge state; `last_reviewed_sha` set after each successful review | `server/src/db/schema/pulls.ts:5` (`pullRequests`) |
| `pr_files` / `pr_commits` | replaced wholesale on each PR detail refresh; `patch` is the review's fallback diff | `server/src/db/schema/pulls.ts:36` (`prFiles`) |
| `pr_intent` | cache of the derived intent, one row per PR, owned by `modules/intent` (see below) | `server/src/db/schema/reviews.ts:57` (`prIntent`) |
| `agents` | `provider` enum, `strategy` default `single-pass`, `ci_fail_on`, `repo_intel` toggle | `server/src/db/schema/agents.ts:8` (`agents`) |
| `agent_runs` | one row per agent per review request; `status` is `running`/`done`/`failed`/`cancelled` (free text, not an enum; a waiting multi-agent run is stored `running`, `queued` is derived); `multi_run_id`, `agent_name`, `agent_version` per [multi-agent-review.md](multi-agent-review.md) | `server/src/db/schema/runs.ts:10` (`agentRuns`) |
| `multi_agent_runs` | parent of the runs of one `agentIds` request: `pr_id` (cascade), `ran_at`, nullable `finished_at` (see [run-events-and-trace.md](run-events-and-trace.md#multi-agent-runs-queued-finished_at-and-the-2-s-re-read)) | `server/src/db/schema/runs.ts:97` (`multiAgentRuns`) |
| `agent_run_skills` | snapshot of the skills in a run's prompt | `server/src/db/schema/runs.ts:43` (`agentRunSkills`) |
| `run_traces` | one jsonb `RunTrace` per run | `server/src/db/schema/runs.ts:62` (`runTraces`) |
| `reviews` | `kind` `review`/`summary`; `run_id` links back to the run | `server/src/db/schema/reviews.ts:9` (`reviews`) |
| `findings` | grounded findings only; `accepted_at` / `dismissed_at` for actions | `server/src/db/schema/reviews.ts:32` (`findings`) |
| `jobs` | JobRunner mirror for clone/index jobs, not reviews | `server/src/db/schema/ops.ts:6` (`jobs`) |

## `pr_intent` columns

Defined at `server/src/db/schema/reviews.ts:57` (`prIntent`); the columns beyond the first four
came with migration `server/src/db/migrations/0014_lethal_anthem.sql:2`, which deletes the old
rows first.

| Column | Type and default | Meaning |
|---|---|---|
| `pr_id` | uuid, primary key, FK → `pull_requests` (cascade) | one intent per PR |
| `workspace_id` | uuid not null, FK → `workspaces` (cascade); index `pr_intent_ws_idx` | scope of every read and write |
| `intent` | text not null | one sanitized line |
| `in_scope`, `out_of_scope` | jsonb not null, default `[]` | string lists, may be empty |
| `confidence` | text not null (`high`, `medium`, `low`) | computed in code from the obtained sources |
| `sources` | jsonb not null, default `[]` | `{ kind, ref, status, truncated }` per input |
| `conflicts` | jsonb not null, default `[]` | disagreements between sources |
| `head_sha` | text not null | head commit the intent was derived at |
| `pr_hash` | text not null | head SHA, title, body, branch; drives `stale` |
| `base_hash` | text not null | inputs known before any GitHub call |
| `input_hash` | text not null | `base_hash` input plus the linked content |
| `provider`, `model` | text not null | the `review_intent` model used |
| `tokens_in`, `tokens_out` | integer not null, default 0 | of the extraction call |
| `cost_usd` | double precision, nullable | null = unknown cost |
| `computed_at` | timestamptz not null, default `now()` | |

- `stale` is not a column. It is computed on read by comparing `pr_hash`:
  `server/src/modules/intent/application/get-pr-intent.ts:25` (`GetPrIntent.execute`).
- The upsert is keyed on `pr_id` and never overwrites a row of another workspace:
  `server/src/modules/intent/infrastructure/drizzle-intent.repository.ts:20` (`upsert`).
- A failed write is rethrown as `IntentStoreError`, which keeps only Postgres identifiers, so the
  model answer in the statement parameters cannot reach a log:
  `server/src/modules/intent/infrastructure/intent-store.error.ts:14` (`IntentStoreError`).

## Project context attachments

Two twin tables hold which repository documents are attached to an agent or a skill (migration
`server/src/db/migrations/0015_equal_menace.sql:1`, SPEC-01 Project Context). They store only the
repo-relative `path` and its order, never document text. Both are filled by the `project-context`
module: `server/src/modules/project-context/infrastructure/drizzle-context-attachments.repository.ts:56`
(`replaceForAgent`), `:92` (`replaceForSkill`).

| Table | Owner column | Code |
|---|---|---|
| `agent_context_documents` | `agent_id` → `agents` (cascade) | `server/src/db/schema/project-context.ts:13` (`agentContextDocuments`) |
| `skill_context_documents` | `skill_id` → `skills` (cascade) | `server/src/db/schema/project-context.ts:38` (`skillContextDocuments`) |

Columns (identical in both, owner column aside):

| Column | Type | Meaning |
|---|---|---|
| `workspace_id` | uuid not null, FK → `workspaces` (cascade) | scope of every read and write |
| `agent_id` / `skill_id` | uuid not null, FK (cascade) | the owner |
| `repo_id` | uuid not null, FK → `repos` (cascade) | the repository the path belongs to |
| `path` | text not null | document path, at most 1024 bytes |
| `position` | integer not null, at least 0 | order in the attached list |
| `created_at` | timestamptz not null, default `now()` | |

- **Primary key** is `(agent_id, repo_id, path)` / `(skill_id, repo_id, path)`
  (`server/src/db/schema/project-context.ts:30`, `:55`): a path is attached once per owner and repo.
- **Indexes** per table: `(repo_id, path)` (`*_repo_path_idx`) and `(workspace_id)`
  (`*_workspace_idx`) (`server/src/db/schema/project-context.ts:31-32`, `:56-57`).
- **Checks**: `octet_length(path) <= 1024` (`*_path_bytes`) and `position >= 0` (`*_position_nn`)
  (`server/src/db/schema/project-context.ts:33-34`, `:58-59`).
- **`position` is not unique.** Readers order by `(position, path)`
  (`server/src/db/schema/project-context.ts:10-11`;
  `server/src/modules/project-context/infrastructure/drizzle-context-attachments.repository.ts:22`).
- **Writes replace the whole list** for one owner and repo: delete, then insert with `position` = array
  index, in one transaction that first locks the owner row (`FOR UPDATE`):
  `server/src/modules/project-context/infrastructure/drizzle-context-attachments.repository.ts:63-85`
  (`replaceForAgent`).
- **No FK to a document table.** The path is not checked against the repo at the database level.
- Deleting the agent, skill, repo or workspace removes its attachment rows (all four FKs cascade).

## Eval tables

Filled by the `evals` module (migrations `server/src/db/migrations/0016_drop_eval_placeholders.sql:1` drops
the two old empty placeholders, `0017_eval_pipeline.sql:1` creates the three tables). Rules, versions and limits:
[eval-pipeline.md](eval-pipeline.md).

```mermaid
erDiagram
  agents ||--o{ eval_cases : "agent_id (cascade)"
  workspaces ||--o{ eval_cases : "workspace_id (cascade)"
  workspaces ||--o{ eval_runs : "workspace_id (cascade)"
  eval_runs ||--o{ eval_run_results : "run_id (cascade)"
  agents ||..o{ eval_runs : "agent_id (no FK)"
  eval_cases ||..o{ eval_run_results : "case_id (no FK)"
```

Solid lines are real foreign keys, dotted lines are plain uuid columns without a constraint.

| Table | Key facts | Code |
|---|---|---|
| `eval_cases` | one frozen case: kind `must_find` / `must_not_flag`, state `draft` / `confirmed`, diff, `expectations` jsonb, `content_hash`; `source_finding_id` unique, no FK to findings, so the case outlives the finding and PR | `server/src/db/schema/eval.ts:29` (`evalCases`) |
| `eval_runs` | configuration used (provider, model, strategy, prompt, skills, `fingerprint`), `dataset_version`, metric columns (null = n/a), `cost_usd` null = unknown with `cost_complete`; partial unique index `eval_runs_agent_running_uq`: one `running` run per agent; no FK on `agent_id` | `server/src/db/schema/eval.ts:65` (`evalRuns`) |
| `eval_run_results` | one row per case per run with a full copy of the case, `status` `pending` / `scored` / `error`, `error_reason`, outcomes, kept and dropped findings; unique `(run_id, case_id)`; no FK on `case_id` | `server/src/db/schema/eval.ts:124` (`evalRunResults`) |

Deleting an agent deletes its cases but not its runs or results, so the history keeps the run and shows
"deleted agent". Deleting a case leaves the results. A `running` row is closed by the boot recovery.

## Links that surprise people

- **Run → findings goes through `reviews.run_id`.** There is no FK and no `findings.run_id`:
  `server/src/db/schema/reviews.ts:21` (`reviews.runId`). Join `findings → reviews → agent_runs`
  on `reviews.run_id = agent_runs.id`, never by `agent_id` plus time.
- **`reviews.agent_id` has no FK either** (`server/src/db/schema/reviews.ts:19`). Deleting an agent
  sets `agent_runs.agent_id` to null but leaves reviews pointing at a missing agent.
- **Deleting a PR does not delete its runs.** `agent_runs.pr_id` is `set null`
  (`server/src/db/schema/runs.ts:17`), while reviews and findings cascade away.
- **The seed review has no run.** `pnpm db:seed` inserts a `review` with score 61 and two findings
  but no `agent_runs` row and no `run_id`: `server/src/db/seed.ts:137` (`insert(t.reviews)`).

## Nullable columns on `agent_runs`

| Column | `done` | `failed` / `cancelled` | Notes |
|---|---|---|---|
| `tokens_in`, `tokens_out` | real totals over all attempts | `0`, not null | "both 0" means no usage |
| `cost_usd` | number, or null if the model is unpriced | `null` | see [llm-providers-and-cost.md](llm-providers-and-cost.md) |
| `score` | engine's recomputed 0–100 | `null` | `server/src/db/schema/runs.ts:32` (`score`) |
| `blockers` | findings at or above `ci_fail_on` | `null` | `server/src/db/schema/runs.ts:34` (`blockers`) |
| `grounding` | `"k/n passed"` | `"0/0 passed"` | text, not a number |
| `error` | null | message (`Cancelled by user` for cancel) | `server/src/db/schema/runs.ts:27` (`error`) |

Writes happen only in `completeAgentRun`, which overwrites all of these at once:
`server/src/modules/reviews/repository/run.repo.ts:142` (`completeAgentRun`).

## Filled by other modules today

Not part of the review path, but not empty: `users`, `workspaces`, `workspace_members`, `settings`
(seed and Settings), `agent_versions` (agent edits), the indexer's `symbols`, `references`,
`repo_index_state`, `file_edges`, `file_facts`, `file_rank`, `repo_map_cache`
(`server/src/modules/repo-intel/repository.ts`), and:

- `skills`, `skill_versions`:
  `server/src/modules/skills/infrastructure/drizzle-skill.repository.ts:54` (`insert`),
  `:85` (`addVersion`);
- `agent_skills`: `server/src/modules/agents/repository.ts:234` (`setSkills`);
- `conventions`:
  `server/src/modules/conventions/infrastructure/drizzle-convention.repository.ts:72` (`insertMany`);
- `pr_brief`: written by the `brief` module, one row per PR (`pr_id` is the primary key, FK →
  `pull_requests`, cascade) with the `PrBrief` contract as one `json` column
  (`server/src/db/schema/reviews.ts:93` (`prBrief`)). The write is one upsert on `pr_id`, after checking
  that the PR belongs to the workspace:
  `server/src/modules/brief/infrastructure/drizzle-pr-brief.repository.ts:25` (`upsert`). `GET /pulls/:id/brief`
  reads it (`server/src/modules/brief/http/routes.ts:22`). `stale` is not stored: it is computed on read, true
  when `meta.head_sha` or `meta.files_fingerprint` differs from the PR's current state
  (`server/src/modules/brief/application/get-pr-brief.ts:39`, `GetPrBrief.execute`). A stored row that does not
  parse is treated as no brief. See [pr-brief.md](pr-brief.md).

## Empty tables and their roadmap row

These tables exist so milestones only add modules. No module writes them today. "Roadmap row"
refers to the milestone table in [`../../README.md`](../../README.md) (lines 82–89); scope details
belong in `specs/`, not here.

| Table | Roadmap row | Schema |
|---|---|---|
| `onboarding` | M5 Onboarding generator | `server/src/db/schema/context.ts:120` (`onboarding`) |
| `ci_installations`, `ci_runs` | M6 Export to CI | `server/src/db/schema/ci.ts:14` (`ciRuns`) |
| `memory` | M7 Persistent memory | `server/src/db/schema/knowledge.ts:8` (`memory`) |
| `installed_plugins` | M8 Plugin export/import | `server/src/db/schema/ops.ts:29` (`installedPlugins`) |
| `digests` | M8 weekly digest | `server/src/db/schema/ops.ts:41` (`digests`) |
| `code_chunks` | no roadmap row (embeddings, off by default) | `server/src/db/schema/context.ts:31` (`codeChunks`) |
| `conformance_checks` | no roadmap row | `server/src/db/schema/eval.ts:167` (`conformanceChecks`) |
| `composed_reviews` | no roadmap row | `server/src/db/schema/eval.ts:177` (`composedReviews`) |

## Pitfalls

- Never edit an applied migration in `server/src/db/migrations/`; change the schema file and run
  `pnpm db:generate`.
- `pull_requests.status` defaults to `needs_review` in the schema but holds GitHub's
  `open`/`merged`/`closed`. The review status the UI shows is derived on read.
