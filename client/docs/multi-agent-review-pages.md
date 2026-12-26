# Multi-Agent Review pages

The `/multi-agent-review` routes: pick a PR and agents, start one multi-agent run, follow it live and
read its results. Server side (start, read model, `queued`, estimates):
[`../../server/docs/multi-agent-review.md`](../../server/docs/multi-agent-review.md) and
[`../../server/docs/run-events-and-trace.md`](../../server/docs/run-events-and-trace.md#multi-agent-runs-queued-finished_at-and-the-2-s-re-read).
Spec: [`../../specs/2026-12-23-multi-agent-review/spec.md`](../../specs/2026-12-23-multi-agent-review/spec.md).

## Routes

The sidebar item "Multi-Agent Review" (`href: "/multi-agent-review"`, `client/src/vendor/ui/nav.ts:41`) leads
here. Strings are in `client/messages/en/multiAgentReview.json`.

| Route | What it does | Code |
|---|---|---|
| `/multi-agent-review` | reads `GET /multi-agent-runs/latest` and `router.replace`s to the latest run, or to `/multi-agent-review/new` when the workspace has none | `client/src/app/multi-agent-review/page.tsx:10` (`MultiAgentLandingPage`) |
| `/multi-agent-review/new` | Configure run: PR select (`?pr=<prId>` preselects, a PR outside the active repo's list is loaded on its own), agent cards with checkboxes (enabled ones preselected, "Select all" / "Clear"), an estimate per agent and a total, "Run" | `client/src/app/multi-agent-review/new/page.tsx:4`, `client/src/app/multi-agent-review/_components/ConfigureRun/ConfigureRun.tsx:21` (`ConfigureRun`) |
| `/multi-agent-review/:multiRunId` | the results page of one run | `client/src/app/multi-agent-review/[multiRunId]/page.tsx:7`, `client/src/app/multi-agent-review/_components/ResultsView/ResultsView.tsx:24` (`ResultsView`) |

The PR page also reaches it: its "Run Review" popover (`RunAgentsPicker`) posts `{ agentIds }` for two or more
agents and navigates to `/multi-agent-review/<multi_run_id>`; a ghost button in the popover opens
`/multi-agent-review/new?pr=<prId>` (see [pr-page-data-flow.md](pr-page-data-flow.md#starting-a-run)):
`client/src/app/repos/[repoId]/pulls/[number]/_components/RunAgentsPicker/RunAgentsPicker.tsx:55` (`start`), `:167`.
Both start screens limit the choice to 8 agents (`MAX_AGENTS_PER_RUN` in `client/src/lib/agent-selection.ts`) and
send the selection in list order.

## Hooks

All in `client/src/lib/hooks/multi-agent.ts` (query keys under `["multi-agent", …]`):

| Hook | Route | Behaviour |
|---|---|---|
| `useMultiAgentRun(id)` | `GET /multi-agent-runs/:id` | re-read every 2 s (`MULTI_AGENT_POLL_MS`) while `status === "running"`, stops when it settles; a 404 or 422 is not retried, anything else twice; a failed re-read keeps the data on screen |
| `useLatestMultiAgentRun()` | `GET /multi-agent-runs/latest` | pointer or `null` |
| `useRunEstimates()` | `GET /run-estimates` | one retry; Configure run still starts without estimates ("estimates unavailable") |

There is no SSE stream per column: a browser allows 6 per origin, so the page polls. The only stream is the
open trace drawer's. `useRunReview` (`client/src/lib/hooks/reviews.ts:156`) takes `agentIds` next to
`agentId` and `all`.

## Results page

`ResultsView` owns the view state (Columns or Tabs, "Show only conflicts", expanded groups), so a mode switch
keeps it, and renders from the polled run:

| Piece | Shows | Code |
|---|---|---|
| `ResultsHeader` | `#<number> <title>`, agent count, time and total cost, the Columns / Tabs toggle, "Start new review"; while running the time counts from `ran_at` and ticks each second | `client/src/app/multi-agent-review/_components/ResultsHeader/ResultsHeader.tsx:17` |
| `ColumnsView` / `AgentColumnCard` | one card per agent: status (`queued`, `running`, `done`, `failed`, `cancelled`), duration (live while running), cost, score ring, findings, "View trace" | `client/src/app/multi-agent-review/_components/ColumnsView/_components/AgentColumnCard/AgentColumnCard.tsx:17` |
| `TabsView` | one tab per agent, a summary, and the agent's findings as `FindingCard`s with Accept, Dismiss, Learn (disabled) and `EvalCaseAction` | `client/src/app/multi-agent-review/_components/TabsView/TabsView.tsx:22` |
| `GroupedFindings` | the server's `groups` (2+ agents or findings at one place): representative title and severity, agent names; expand for every member's original text | `client/src/app/multi-agent-review/_components/GroupedFindings/GroupedFindings.tsx:14` |
| `DisagreeBlock` | one row per `conflicts` entry with every agent's take (a severity, "did not flag", failed, cancelled or "Pending"); the toggle keeps only `is_conflict` rows; two empty texts ("No overlapping findings", "No conflicts in this run") | `client/src/app/multi-agent-review/_components/DisagreeBlock/DisagreeBlock.tsx:25` |

"View trace" sets `?trace=<runId>` and opens `RunTraceDrawer` next to every branch of the page, so a re-read
never closes it; the drawer's live log runs only while its column is `queued` or `running`:
`client/src/app/multi-agent-review/_components/ResultsView/ResultsView.tsx:45`, `:55`. A 404 or 422 for the run
shows a "not found" state with a link to Configure run; any other error shows an error state with retry, and
once data exists a failed re-read only adds a notice (`:71`, `:101`).

## Shared components (moved out of the PR route)

Because the results page uses them too, these left `client/src/app/repos/[repoId]/pulls/[number]/_components/`:

| Piece | Now at |
|---|---|
| `FindingCard` | `client/src/components/finding-card/FindingCard.tsx` (import `@/components/finding-card`) |
| `EvalCaseAction` | `client/src/components/eval-case-action/EvalCaseAction.tsx` |
| `RunTraceDrawer` (with `TraceBody`, `FindingsSection`, …) | `client/src/components/run-trace-drawer/RunTraceDrawer.tsx` |
| `run-log` helpers (`eventsToLog`, `traceLog`) | `client/src/components/run-log/run-log.ts` |
| `finding-location` (`lineLabel`) | `client/src/lib/finding-location.ts` |

The PR page imports them from there (`FindingsPanel.tsx`, `DiffTab.tsx`, `page.tsx`, `RunStatus.tsx`). Cross-route
rules are checked by `client/src/lib/architecture.test.ts`.

The trace drawer shows `grounding_dropped` (count badge, list of `file:line`, title and reason, or "none
dropped") when the trace has the field:
`client/src/components/run-trace-drawer/_components/TraceBody/TraceBody.tsx:126`. Older traces and the traces of
failed or cancelled runs do not have it and show nothing.
