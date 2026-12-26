# server — docs

Deep dives on how `server` works **today**, one flow per file, with `path:LINE` (`symbol`) links
into the code. The package overview, API map and wiring diagrams stay in [`../README.md`](../README.md);
plans live in [`../specs/`](../specs/).

| Topic | What it covers | Read when… |
|---|---|---|
| [repo-and-pr-ingestion.md](repo-and-pr-ingestion.md) | clone + index jobs, PR list sync on GET, PR detail refresh with offline fallback, comments proxy | you touch repos, pulls or JobRunner, or wonder why a PR is missing or stale |
| [review-execution.md](review-execution.md) | `POST /pulls/:id/review` → runs → `loadDiff` → intent step → project context (discovery rules, clone states, 12 000-token budget, skip reasons, log lines) → `reviewPullRequest` → persisted review | you change how a review runs, what context it gets, or what is saved |
| [run-events-and-trace.md](run-events-and-trace.md) | RunLogger → RunBus → SSE, trace document (incl. the project-context fields and `grounding_dropped`), cancel, delete, boot reaper, multi-agent `queued`, `finished_at` and the 2 s re-read | you debug the Live Log, a stuck or cancelled run, or the run trace |
| [multi-agent-review.md](multi-agent-review.md) | `POST /pulls/:id/review` with `agentIds` (1–8, `multi_run_id`, 400 / 404 rules, name and version snapshot), the pool of 4, `GET /multi-agent-runs/:id` (columns, finding groups, location rows, attribution), `GET /multi-agent-runs/latest`, `GET /run-estimates` | you change how several agents are started or grouped, or a column, group, conflict or estimate looks wrong |
| [llm-providers-and-cost.md](llm-providers-and-cost.md) | provider resolution, the intent, brief and eval calls (own transports), retry/repair, where `cost_usd` comes from | you add a provider or model, or a cost looks wrong or null |
| [data-model.md](data-model.md) | review-path tables and links, project-context attachment tables, eval tables, nullable run columns, empty tables per roadmap row | you write a query or migration, or think a table is dead code |
| [pr-list-aggregates.md](pr-list-aggregates.md) | the only place the score / cost / findings / status rules are written | you change the PR list columns or see them disagree |
| [smart-diff.md](smart-diff.md) | `GET /pulls/:id/smart-diff`: path rules for file roles, the "latest review" rule, finding lines | you change how files are grouped on Files changed, or a file or finding lands in the wrong place |
| [blast-radius.md](blast-radius.md) | `GET /pulls/:id/blast` (route → use case → repo-intel facade → mapper, limits, degraded/reason, ripgrep fallback) and `GET /pulls/:id/history` (prior PRs, one GraphQL query, 400/502) | you change blast or prior PRs, or a caller, endpoint or "index incomplete" mark looks wrong |
| [eval-pipeline.md](eval-pipeline.md) | product evals (`modules/evals`, not the root `evals/` skill checks): the three `eval_*` tables, case life cycle (draft / confirmed), the three versions, scoring rules and what the numbers do not say, run execution and limits, boot recovery, the `eval run finished` log line, compare and Promote, what `pnpm verify:l06` proves, the AC-79 / AC-80 checklist and the A → B sensitivity run with its results, known limits | you change cases, scoring or runs, a run is stuck `failed` / `interrupted`, a metric is n/a, or you run `verify:l06` |
| [pr-brief.md](pr-brief.md) | `GET` / `POST /pulls/:id/brief`: inputs and the `missing_inputs` vocabulary, trusted-line rule, section caps and two-stage fitting, grounding, transport and retry rule, deadlines, lock, rate limit, the `brief:` log line, cache and staleness | you change the brief's inputs, limits or answer checks, or a brief is stale, cut, empty or failing |
| [ci-export.md](ci-export.md) | the `ci` module: export flow (preview, zip, PR), the generated workflow's guarantees, the runner's limits, the pull ingest (`POST /ci/refresh`) with its rejection rules and budgets, derived run status and severity counts, the error code table, and the stage-G demo checklist (AC-72 … AC-76, AC-12 / AC-91 manual parts, five unverified GitHub behaviours, the pinned-SHA check) | you change export, refresh or CI Runs reads, a run is rejected or missing, an error code looks wrong, or you run the demo |

The indexer has its own README: [`../src/modules/repo-intel/README.md`](../src/modules/repo-intel/README.md).
