# Eval pages (product evals)

> **Two different things share the word "evals".** This page is about the **product** evals UI: cases made
> from findings, the Evals tab of an agent, the `/eval` pages, compare and Promote, backed by
> `server/src/modules/evals/`. The root `evals/` folder is something else: LLM checks of the repository's own
> skills and agents (the `evals.yml` workflow). Rules, scoring, limits and recovery on the server side:
> [`../../server/docs/eval-pipeline.md`](../../server/docs/eval-pipeline.md).

## Routes and entry points

| Where | What | Code |
|---|---|---|
| `/eval` (sidebar "Eval Dashboard") | every agent's latest usable run, then the newest runs of all agents | `client/src/app/eval/page.tsx:4` (`EvalDashboardPage`), `client/src/app/eval/_components/EvalDashboard/EvalDashboard.tsx:16` (`EvalDashboard`), `client/src/vendor/ui/nav.ts:35` |
| `/eval/:agentId` | one agent: metric tiles with change since the previous run, drop banner, trend chart, run history with Compare, "Run eval" | `client/src/app/eval/[agentId]/_components/AgentEvals/AgentEvals.tsx:29` (`AgentEvals`) |
| `/eval/runs/:runId` | one run: progress while running, then metrics, coverage, configuration, every case | `client/src/app/eval/runs/[runId]/_components/RunDetail/RunDetail.tsx:27` (`RunDetail`) |
| `/agents/:id?tab=evals` (`&case=<id>` opens a case) | the agent's cases (run, edit, delete per row), "New case" (`tab.newCase`), "Run all evals", tiles, history | `client/src/app/agents/_components/AgentEditor/_components/EvalsTab/EvalsTab.tsx:24` (`EvalsTab`) |
| PR page, finding card | "Turn into eval case" / "View eval case" in the action row | `client/src/components/eval-case-action/EvalCaseAction.tsx:15` (`EvalCaseAction`), used in the PR page's `FindingsPanel.tsx:101` and `DiffTab.tsx:103` and in the multi-agent results page's `TabsView.tsx:90` |

Pages are thin; the shared UI of two or more routes lives in `client/src/components/`:

| Folder | Holds |
|---|---|
| `eval-case/` | `CasePreviewDialog` (finding → case), `CaseDialog` (view / edit one case, Confirm, Run case, Delete), `NewCaseDialog` (Case Editor, create mode), `CaseForm`, `ExpectationFields`, `FrozenDiff`, `DiscardGuard`, `DialogPortal` |
| `eval-runs/` | `StartRunDialog`, `RunTable`, `RunMetricTiles`, `RunStatus`, `EvalState`, `NewerFullNote` |
| `eval-compare/` | `RunHistory` (selection + Compare), `CompareDialog`, `PromptDiff`, `PromoteConfirm` |

```mermaid
flowchart LR
  FC["finding card<br/>EvalCaseAction"] --> PREV["CasePreviewDialog"]
  TAB["Evals tab"] --> CD["CaseDialog / NewCaseDialog"]
  TAB --> HIST["RunHistory"]
  PAGE["/eval/:agentId"] --> HIST
  HIST --> CMP["CompareDialog"]
  CMP --> PRO["PromoteConfirm"]
  DASH["/eval"] --> RUN["/eval/runs/:runId"]
  HIST -->|"open run"| RUN
  PREV & CD & HIST & CMP & PRO & RUN & DASH --> HOOKS["lib/hooks/evals.ts"]
  HOOKS --> API[("API: 14 eval routes")]
```

Route and dialog map of the eval UI. Arrows mean "opens" or "reads through".

## Hooks

All data goes through `client/src/lib/hooks/evals.ts` (query keys under `["agent-evals", ...]`, `evalKeys` at
line 36). Every query and mutation has `meta: { silent: true }`: the screen or dialog shows its own error and
the global toast stays away.

| Hook | Calls | Line |
|---|---|---|
| `useEvalCasePreview(findingId)` | `GET /findings/:id/eval-case` (no cache: `staleTime: 0`, `gcTime: 0`) | 61 |
| `usePrEvalCases(prId)` | `GET /pulls/:id/eval-cases`, one query per PR shared by its cards | 74 |
| `useAgentEvalCases(agentId)` | `GET /agents/:id/eval-cases` | 83 |
| `useEvalCase(caseId)` | `GET /eval-cases/:id`; a 4xx is not retried | 93 |
| `useCreateEvalCase(findingId)` | `POST /findings/:id/eval-case` | 109 |
| `useCreateManualEvalCase(agentId)` | `POST /agents/:id/eval-cases` | 129 |
| `useUpdateEvalCase`, `useConfirmEvalCase`, `useDeleteEvalCase` | `PATCH`, `POST .../confirm`, `DELETE /eval-cases/:id` | 138, 147, 156 |
| `useStartEvalRun(agentId)` | `POST /agents/:id/eval-runs` (with `case_id` for one case) | 176 |
| `useAgentEvalRuns(agentId)` | `GET /agents/:id/eval-runs` | 206 |
| `useEvalDashboard()` | `GET /eval-dashboard` | 224 |
| `useEvalRun(runId)` | `GET /eval-runs/:id?view=progress`, then the full read once | 252 |
| `useEvalComparison(oldId, newId)` | `GET /eval-runs/compare` | 295 |
| `useEvalRunDetail(runId)` | `GET /eval-runs/:id` (for Promote) | 311 |
| `usePromoteEvalRun()` | `PUT /agents/:id` through `useUpdateAgent` | 327 |

## Polling

There is no SSE for evals. Polling is `refetchInterval` at 2 s (`EVAL_POLL_INTERVAL_MS`,
`client/src/lib/hooks/evals.ts:28`; the server constant of the same value is
`server/src/modules/evals/domain/constants.ts:18`):

- **Run lists and the dashboard** poll while any listed run is `running` and stop when none is
  (`evals.ts:206`, `:224`). When the last one ends, the dependent queries are invalidated once
  (`useOnRunningEnded`, `evals.ts:191`: it fires on a true → false change; the first value is only a baseline).
- **One run** (`useEvalRun`, `evals.ts:252`) polls `?view=progress` while `running`. That view has `pr`, `diff`
  and `snapshot` as null, so a big run is not re-sent every 2 s. When the status leaves `running`, the full
  detail is read **once** and the agent's cases, runs and the dashboard are invalidated once. After a reload
  of a running run, polling starts again.
- **Starting a run** invalidates the lists, so their polling begins at once (`evals.ts:182-186`). The user
  stays on the page; the new run appears as a running row.
- **Comparison** is never trusted from the cache: its `promote` part depends on the agent's current
  configuration, which can change elsewhere. It is read again on every open (`staleTime: 0`,
  `refetchOnMount: "always"`), and Promote is off while it is fetching
  (`evals.ts:295`, `client/src/components/eval-compare/CompareDialog/CompareDialog.tsx:282`).

## Cases

- **From a finding.** The action is on the finding card, in the PR's Findings and Files changed. It is
  disabled with a visible reason until the finding is decided, and when its agent no longer exists or the PR's
  cases cannot be read (`EvalCaseAction.tsx:76-84`). The preview is editable (name, expectation) and nothing is saved until "Create
  case". A 409 `eval_case_exists` turns the button into a link to the existing case, which opens at
  `/agents/:id?tab=evals&case=<id>` (`EvalCaseAction.tsx:60-73`). Dialogs are portalled to `<body>`
  (`client/src/components/eval-case/dialog.tsx:32`, `DialogPortal`): a card that is accepted or dismissed is
  dimmed and clipped, and keyboard shortcuts of the page (`a`, `d`, `j`, `k`) must not react behind a dialog.
- **Case Editor.** `NewCaseDialog` (`client/src/components/eval-case/CaseDialog/NewCaseDialog.tsx:26`) writes a
  case by hand: name, kind, optional PR title and body, the diff (with a live preview) and expectations. A
  server rejection stays next to the field it names and every edit is kept.
  `CaseDialog` (`CaseDialog.tsx:45`) views one case, edits it, Confirms a draft, offers "Run case" for a
  confirmed case without unsaved edits (a `single` run), and Deletes after a question. A refetch never replaces
  an open edit: the draft has its own state from Edit until Save or Cancel.
- **Discard question.** Every eval editor asks "Discard changes?" before it drops unsaved edits. "Keep editing"
  has the focus; Escape, the cross and a click outside mean keep editing, and only that question closes. With
  no edits the action runs at once, and edits that are being sent are not "unsaved"
  (`client/src/components/eval-case/DiscardGuard/DiscardGuard.tsx:44`, `useDiscardGuard`).
- **Error toasts for closed dialogs.** A case or run mutation shows its error inside its dialog
  (`meta.silent`). If the dialog was closed before the request failed, its mutation observer is gone and the
  error would vanish; so these mutations also carry `meta.closedMessage`, and the query client shows **one**
  toast, with our own fixed sentence naming the action ("Could not save the eval case.", "Could not start the
  eval run."), never the server's or a provider's text, and none while the dialog is still open
  (`client/src/lib/providers.tsx:29-40`, `createQueryClient`; `client/src/lib/eval-toast.ts:13`,
  `evalClosedMessage`; `client/src/lib/hooks/evals.ts:34`, `shownByScreen`; texts under `closedToast` in
  `client/messages/en/eval.json`).

## Runs, trend and the drop banner

- **Start.** "Run all evals" and a case's "Run" ask first (how many cases go to which model, cost warning) and
  send the request only on "Start run" (`client/src/components/eval-runs/StartRunDialog/StartRunDialog.tsx:32`).
  The server answers 429 after 10 starts in a minute and 409 for a running run, or no confirmed case; a missing
  key links to Settings. There is no cancel.
- **Tiles** show the latest usable run with its change since the one before, or the reason for none
  (`client/src/lib/eval-delta.ts:28`, `metricDelta`: no previous run, dataset differs, either run has errors, a
  null value). An unknown value is never turned into 0.
- **Trend chart** (`client/src/app/eval/[agentId]/_components/TrendChart/TrendChart.tsx:76`, `TrendChart`):
  recall, precision and grounding pass rate over the newest usable runs (the server sends at most 30,
  `server/src/modules/evals/application/read-runs.ts:6`) in time order. A null value is a gap, not a zero; the
  axis always spans 0 to 100 %; a run whose dataset version differs from the one before gets a mark and a warning
  that the points are not comparable. Each run is one button, so hover and keyboard focus both open a tooltip
  (model, prompt version, dataset version, cost, trials, the three values). The three lines also differ by dash
  and marker shape, not only colour.
- **Drop banner** (`client/src/app/eval/[agentId]/_components/DropBanner/DropBanner.tsx:14`, `DropBanner`; rule
  `client/src/lib/eval-delta.ts:66`, `metricDrops`): names every metric of the latest usable run that is **at
  least 2.0 percentage points** below the previous usable run, only when both have the **same dataset version**
  and **no errors** and no value is null. The comparison is on whole tenths of a point, rounded down
  (`eval-delta.ts:50`, `DROP_THRESHOLD_TENTHS`), so 1.96 points does not raise it. The drop is written in words.

## Compare and Promote

- `RunHistory` (`client/src/components/eval-compare/RunHistory/RunHistory.tsx:22`) owns the checkbox selection
  and opens `CompareDialog` (`CompareDialog.tsx:277`). Old is always the run that started earlier. The shared
  block holds deltas over the shared cases only, each run's own totals sit apart and labelled, a null delta shows
  n/a with its reason, and the prompt diff is plain text.
- **Promote** saves a compared run's configuration as the agent's next version. The confirmation names the run
  and lists what will be saved, then sends **four values** through `PUT /agents/:id`: `provider`, `model`,
  `strategy`, `system_prompt` (`client/src/components/eval-compare/PromoteConfirm/PromoteConfirm.tsx:52-82`;
  `client/src/lib/hooks/agents.ts:84`). The values come from the run's own detail, not from the comparison.
  **Skills are not restored**: the dialog lists the names of skills that differ now and says none differ when
  they do not. Promote is unavailable for a run whose four values are already the agent's (`already_current`) or
  for a deleted agent (`agent_deleted`); before saving, the dialog reads the comparison again and refuses if
  Promote became unavailable; if the list of differing skills changed, it shows the new list and asks again. A failed save stays in the dialog as one line. After a save, all eval queries and the agent
  queries are invalidated (`evals.ts:327`).

## Tests and checks

Component tests sit next to each component (`*.test.tsx`), with `fetch` mocked. The import direction
(`app → components → lib → vendor`, no cross-route imports) is checked by
`client/src/lib/architecture.test.ts`. The browser flow `11-evals` only reads seeded data: the empty Evals tab,
`/eval` and the agent's eval page, with no run button pressed and no model call
(`e2e/README.md:110`). Creating a case, running and comparing are covered by component tests, not by that flow.

## Known limits

- Compare shows prompts and skill names as plain text (`CompareDialog.tsx:3-4`).
- Cancelling or deleting a run is out of scope of the pipeline (plan): the UI has neither.
- A manual case without a PR title reaches the model with an empty title, and editing the diff of a case made
  from a finding keeps its provenance label: see
  [`../../server/docs/eval-pipeline.md`](../../server/docs/eval-pipeline.md#known-limits).
