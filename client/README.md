# `@devdigest/web` — the studio (Next.js 15)

The DevDigest UI: import repos, browse pull requests, run and read AI reviews,
and author agents. App Router + React Server/Client components, data via
**TanStack Query** hooks over the Fastify API. (This is the starter surface;
later milestones add the Memory, Eval, Blast/Brief, multi-agent, CI, and
dashboard screens.)

- **Stack:** Next.js 15 (App Router), React 19, TanStack Query, `next-intl`
  (messages in `messages/<locale>/*.json`), `recharts`, `mermaid`,
  `react-markdown`. UI primitives are vendored under `src/vendor/ui`
  (`@devdigest/ui`) and shared Zod contracts under `src/vendor/shared`
  (`@devdigest/shared`).
- **API base:** `NEXT_PUBLIC_API_BASE` (default `http://localhost:3001`), used by
  `src/lib/api.ts`. Every data hook lives in `src/lib/hooks/*`.
- **Run:** `pnpm dev` (`:3000`). **Test:** `pnpm test` (vitest + jsdom, fetch
  mocked — no API needed). **Typecheck:** `pnpm typecheck`.

## UI route map

Routes (`src/app/**/page.tsx`) and the API surface each leans on (via
`src/lib/hooks/*` → `src/lib/api.ts`):

```mermaid
flowchart TD
  ROOT["/"] -->|"useRepos → GET /repos"| PULLS["/repos/:repoId/pulls<br/>PR list"]
  ONB["/onboarding<br/>add repo"] -->|"POST /repos"| API[("Fastify API")]
  PULLS --> PR["/pulls/:number<br/>review detail<br/>(overview · diff · findings)"]

  PULLS ~~~ CONV["/repos/:repoId/conventions<br/>extract · decide · create skill"]
  PULLS ~~~ CTX["/repos/:repoId/context<br/>Project Context: tree · read-only preview · rescan"]

  AGENTS["/agents<br/>list · editor of the first agent"] --> AGENT["/agents/:id<br/>list · editor (config · skills · context · evals · CI)"]
  CIRUNS["/ci-runs<br/>CI Runs: filters · refresh · details drawer"]
  AGENT -.->|"?tab=ci → CI tab → Export to CI wizard"| CIRUNS
  SKILLS["/skills<br/>list · create · import"] --> SKILL["/skills/:id<br/>config · preview · context · evals · stats · versions"]
  SETTINGS["/settings/:section<br/>API keys · models"]
  EVAL["/eval · /eval/:agentId · /eval/runs/:runId<br/>Eval Dashboard · agent evals · run detail"]
  AGENT -.->|"?tab=evals"| EVAL
  MA["/multi-agent-review<br/>latest run, or Configure run"] --> MANEW["/multi-agent-review/new<br/>PR + agents + estimates"]
  MA --> MARUN["/multi-agent-review/:multiRunId<br/>columns · tabs · groups · disagreements"]

  PULLS -->|"GET /repos/:id/pulls · /repos/:id/index-state"| API
  PR -->|"GET /pulls/:id · /reviews · /pulls/:id/comments · /pulls/:id/intent · /pulls/:id/smart-diff · /pulls/:id/blast · /pulls/:id/history<br/>POST /pulls/:id/comments · /pulls/:id/review · /findings/:id/(accept|dismiss) · /pulls/:id/intent (+ /recompute)"| API
  AGENTS -->|"/agents · /agents/:id (+ /skills) · /providers/:id/models · /skills · /skills/count-tokens"| API
  SKILLS -->|"/skills · /skills/:id (versions · stats) · /skills/import · /skills/count-tokens"| API
  SETTINGS -->|"/settings · /providers"| API
  CONV -->|"/repos · /repos/:id/conventions (extract · :conventionId · skill-preview · skill) · /skills/count-tokens"| API
  CTX -->|"GET /repos/:id/context · /repos/:id/context/file?path=<br/>POST /repos/:id/context/reindex"| API
  AGENT -->|"GET · PUT /agents/:id/context?repo_id="| API
  SKILL -->|"GET · PUT /skills/:id/context?repo_id="| API
  EVAL -->|"GET /eval-dashboard · /agents/:id/eval-cases · /agents/:id/eval-runs · /eval-runs/:id (?view=progress) · /eval-runs/compare<br/>POST /agents/:id/eval-runs · PUT /agents/:id (Promote)"| API
  PR -.->|"GET /pulls/:id/eval-cases · /findings/:id/eval-case<br/>POST /findings/:id/eval-case"| API
  AGENT -->|"CI tab + wizard: GET /agents/:id/ci-installations · /ci/runs<br/>POST /agents/:id/ci-files · /agents/:id/export-ci"| API
  CIRUNS -->|"GET /ci/runs (cursor) · /ci/runs/:id<br/>POST /ci/refresh"| API
  PR -.->|"2+ agents picked: POST /pulls/:id/review {agentIds}"| MARUN
  MA -->|"GET /multi-agent-runs/latest"| API
  MANEW -->|"GET /run-estimates · /repos/:id/pulls · /agents<br/>POST /pulls/:id/review {agentIds}"| API
  MARUN -->|"GET /multi-agent-runs/:id (every 2 s while running)<br/>GET /runs/:id/trace · /runs/:id/events (trace drawer)<br/>POST /findings/:id/(accept|dismiss) · /runs/:id/cancel"| API
```

The Project Context page (`src/app/repos/[repoId]/context/`, sidebar item "Project Context" in
`src/vendor/ui/nav.ts`) lists the Markdown documents found in the repository's local clone as a
tree with source label and token count, shows a selected one read-only, and has a footer with the
file and token totals. States: loading, error with the cause (not cloned, unreadable clone), empty
(with rescan), and a "showing N of M" notice when the server caps the list at 500. Rescan
(`POST /repos/:id/context/reindex`) replaces the list without a reload:
`client/src/app/repos/[repoId]/context/_components/ProjectContextView/ProjectContextView.tsx:17`
(`ProjectContextView`), `client/src/lib/hooks/context.ts:33` (`useReindexContext`). The page has no
edit, create or upload action. The same list drives the **Context** tab of the agent editor and of a
skill (`src/components/context-attachments/`, active repository from `useActiveRepo`): checkbox
attach, reorder, filter, preview drawer, token total with a soft cap warning, and, on a skill, a
"Serializes as" preview of the run-time section; the agent tab also lists documents inherited from
linked skills read-only. Each change is a `PUT` of the full ordered path list
(`client/src/lib/hooks/context.ts:86`, `useSetOwnerContext`). What the run does with them:
[`../server/docs/review-execution.md`](../server/docs/review-execution.md#project-context). The run
trace drawer shows the documents read, skipped and their tokens
([`../server/docs/run-events-and-trace.md`](../server/docs/run-events-and-trace.md#project-context-in-the-trace)).

The Overview tab of the PR page shows the intent and, beside it, the Blast radius card: it reads
`/pulls/:id/blast` (changed symbols, callers, endpoints, crons; Tree or Graph view) and
`/pulls/:id/history` (prior merged PRs touching the same files). Details:
[`docs/pr-page-data-flow.md`](docs/pr-page-data-flow.md#blast-radius-and-prior-prs),
[`specs/blast-radius.md`](specs/blast-radius.md).

The Eval Dashboard (sidebar "Eval Dashboard", `src/vendor/ui/nav.ts:35`) belongs to the **product** evals, not
the root `evals/` skill checks. `/eval` lists every agent's latest usable run, `/eval/:agentId` shows the tiles,
drop banner, trend chart and run history with Compare, and `/eval/runs/:runId` one run (it polls while running).
The agent editor's **Evals** tab (`/agents/:id?tab=evals`, `?case=<id>` opens a case) holds the cases, the Case
Editor and "Run all evals"; a finding card on the PR page has "Turn into eval case". Hooks, polling, the
discard question, closed-dialog toasts and Promote: [`docs/eval-pages.md`](docs/eval-pages.md); server side:
[`../server/docs/eval-pipeline.md`](../server/docs/eval-pipeline.md).

Export to CI. The agent editor's **CI** tab (`?tab=ci`,
`client/src/app/agents/_components/AgentEditor/_components/CiTab/CiTab.tsx:20`, `CiTab`) lists the agent's
installations per repository (status, workflow version, export PR link, last run, a notice when the exported
fail-on differs from the agent's), the export history, the ten latest CI runs with a link to
`/ci-runs?agent=<id>`, and the agent's fail-on select. "Add to CI" and "Update CI config" open the Export to CI
wizard (`.../ExportWizard/ExportWizard.tsx:17`, `ExportWizard`): Target, Preview (the generated files; the workflow
is editable and checked by the server's validator), Configure (triggers, post mode), Install (open a PR or download
a zip). Closing it before Install sends nothing. The **CI Runs** page (`/ci-runs`, sidebar item "CI Runs",
`src/vendor/ui/nav.ts:40`; `client/src/app/ci-runs/_components/CiRunsView/CiRunsView.tsx:24`, `CiRunsView`) lists
the stored runs newest first with filters (range, default 7 days; agent in `?agent=`; repository; status), a "Load
more" cursor, a details drawer, a Refresh button (`POST /ci/refresh`) and an automatic refresh every 60 s
(`CiRunsView/helpers.ts:5`, `8`); per-repository refresh errors show as notices above the rows. All calls are in
`client/src/lib/hooks/ci.ts`. Server side (routes, rejection rules, budgets):
[`../server/docs/ci-export.md`](../server/docs/ci-export.md).

Multi-Agent Review (sidebar "Multi-Agent Review", `src/vendor/ui/nav.ts:41`): `/multi-agent-review` opens the latest
multi-agent run or Configure run (`/multi-agent-review/new`, `?pr=<prId>`), and `/multi-agent-review/:multiRunId`
shows one run live (re-read every 2 s) as Columns or Tabs, with grouped findings and a "Where agents disagree"
block. Screens, hooks and polling: [`docs/multi-agent-review-pages.md`](docs/multi-agent-review-pages.md); server
side: [`../server/docs/multi-agent-review.md`](../server/docs/multi-agent-review.md). `FindingCard`, `EvalCaseAction`,
`RunTraceDrawer` and `run-log` are shared with the PR page and live in `src/components/`, `finding-location` in
`src/lib/`.

Cross-cutting chrome lives in `src/components/app-shell` (nav, breadcrumbs,
`g`-then-key shortcuts). Pages are thin; feature logic sits in colocated
`_components/<Name>/` folders, each with its own `*.test.tsx`.

## Testing

Component/interaction tests (`*.test.tsx`) run under vitest + jsdom with `fetch`
mocked, so they need neither the API nor a browser. The real browser journeys
(client + API + seeded DB) are covered by the deterministic agent-browser suite
in [`../e2e`](../e2e/README.md) and the `e2e-web.yml` workflow. See
[`../TESTING.md`](../TESTING.md).
