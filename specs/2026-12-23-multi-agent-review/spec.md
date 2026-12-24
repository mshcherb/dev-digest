# Spec: Multi-Agent Review
Spec ID: SPEC-04
Status: approved
Supersedes: none (`multi_agent_runs` and the `MultiAgentRun` / `AgentColumn` / `Conflict` contracts exist as unused stubs; this spec gives them behaviour)
Date: 2026-12-24 (folder date 2026-12-23 fixed by the HW7 dispatcher so that it pairs with SPEC-05)
Package(s): server, client

Path deviation: the lab (`docs/homework/hw7/page-1.txt:79`) names `specs/multi-agent-review.md`; this repository's convention
puts every new spec at `specs/<YYYY-MM-DD>-<feature>/spec.md` (`specs/README.md`), so this file is the lab's
`specs/multi-agent-review.md`.

Companion spec: SPEC-05 Export to CI (`specs/2026-12-23-export-to-ci/spec.md`, written after this one). Feature A is
built in worktree `../devdigest-review` on branch `feat/multi-agent-review`; feature B in `../devdigest-ci` on
`feat/export-to-ci`. The section "Shared agreements" below is copied verbatim into SPEC-05. SPEC-05 uses the same folder
date (2026-12-23).

## Problem and user
A reviewer using the local DevDigest studio wants one PR checked by several specialised agents (for example security,
stack-specific, conventions) at once. Today the PR page offers "one agent" or "all enabled agents"
(`POST /pulls/:id/review` with `{agentId}` or `{all:true}`), the agents run one after another, and their findings appear
as separate lists. Overlapping findings look like noise, a location one agent flagged and another ignored is invisible,
and nothing tells the reviewer what a run will cost before it starts. Several reviewers only pay off when the product
removes duplicates, shows disagreements and does not hide the price (page-1 lines 104–106).

User: the single local user of the studio (single-user mode, no login), reviewing a PR imported from GitHub, with 2–8
agents configured in the workspace. Secondary user: the developer of feature B (Export to CI), who reads the finding
attribution this feature defines.

## Goals / Non-goals
Goals
- Pick 1–8 agents for one PR from the PR page (quick picker) or the Multi-Agent Review page (Configure run), with a
  time and cost estimate from past runs before starting.
- Run the selected agents in parallel (at most 4 at a time) through the existing `POST /pulls/:id/review` and run
  executor; the diff and intent are prepared once; one agent's failure does not affect the others.
- Link the agent runs of one start under one parent row in `multi_agent_runs`.
- Group findings deterministically (same file, overlapping lines, similar essence) without changing or hiding the
  original findings or their author.
- Show "Where agents disagree": per code location, every agent's take, including "did not flag".
- Results page in two modes: Columns (live status per agent) and Tabs + detail (confidence, suggested fix, Accept,
  Dismiss, Learn, Turn into eval case); "View trace" per agent reusing `RunTraceDrawer` and `LiveLogStream`.
- A trace that explains tokens, cost and every grounding-gate decision.
- Return to the latest multi-agent run from the navigation, with "Start new review".
- Define the attribution contract (`FindingAttribution`) that feature B reads.

Non-goals
- Any change in `server/src/modules/ci/` or `agent-runner/` (lab boundary, brief A8).
- Export to CI, CI Runs, the agent CI tab, ingest (feature B).
- A working "Learn" action (Memory is a later lesson); "Reply to author" is not shown.
- The Compose Review drawer (video-1 prompt A: out of scope).
- Grouping child runs under a parent row in the PR page Timeline / Review Runs (design gap SCREENS 2.7).
- Fixing the known cancel defect (server insight 2026-11-22, "cancelling a running review does not stop it").
- Cancelling a whole multi-agent run in one action; deleting a multi-agent run.
- LLM- or embedding-based similarity for grouping.
- Changing the review engine (`reviewer-core`) or the prompt an agent receives.

## User stories
Source: the presenter's stories for agent A (`docs/homework/hw7/video-1.md`, pasted block A) plus video-3/video-4
fixes (brief V4, V13) and lab page-1 lines 108–127.
- US-1: As a reviewer, I want a quick "Pick agents to run" picker on the PR page instead of "one or all", so that I
  choose exactly the set of agents for this PR. (AC-25 … AC-30, AC-61)
- US-2: As a reviewer, I want a Configure run screen with PR choice, agent checkboxes and an estimate of time and cost
  from past runs, so that I know the price before I start. (AC-31 … AC-35, AC-57, AC-58, AC-64, AC-68)
- US-3: As a reviewer, I want the selected agents to run in parallel, each isolated from the others' failures, so that
  results arrive in about the time of the slowest agents and one broken agent does not cost me the rest.
  (AC-01 … AC-08, AC-59, AC-63, AC-67)
- US-4: As a reviewer, I want all runs of one start grouped under one multi-agent run, so that I can reopen exactly that
  set later. (AC-01, AC-12 … AC-15, AC-36 … AC-38, AC-69)
- US-5: As a reviewer, I want similar findings from different agents grouped, with their authors and original text
  still visible, so that duplicates stop being noise without losing information. (AC-16 … AC-20, AC-50)
- US-6: As a reviewer, I want a "Where agents disagree" block that shows every agent's take per code location,
  including "did not flag", with a "Show only conflicts" toggle, so that I see where the reviewers diverge.
  (AC-21 … AC-24)
- US-7: As a reviewer, I want a results page with Columns (live status per agent) and Tabs + detail (confidence,
  suggested fix, Accept, Dismiss, Learn, Turn into eval case), so that I can follow the run and act on findings.
  (AC-40 … AC-49, AC-54 … AC-56, AC-66)
- US-8: As a reviewer, I want "View trace" from every agent, with the live log while it runs and tokens, cost and
  grounding decisions after it ends, so that I can explain each agent's result and price. (AC-11, AC-51 … AC-53)
- US-9: As a reviewer, I want the Multi-Agent Review page to bring me back to my latest multi-agent run, with
  "Start new review", so that leaving the page does not lose the run. (AC-36 … AC-39)
- US-10: As the developer of feature B, I want every finding of a multi-agent run to carry a fixed attribution shape
  (run, agent id, agent name, agent version, source, multi-run id), so that CI ingest and CI Runs can reuse it.
  (AC-09, AC-10, AC-16, AC-65)
- US-11: As the course student, I want per-agent and total tokens, cost and duration visible for a run, so that I can
  record the real "1 agent vs 3 agents" numbers without fitting them to 3×. (AC-14, AC-41, AC-51, AC-54)

## Acceptance criteria (EARS)
Priority tags: (P1) required by the lab or homework, (P2) from the design or videos. `Verify: browser` means a manual
check in the worktree's own stack; feature A adds no e2e flows. Ids are never renumbered, so AC-65 … AC-71 sit in
their sections out of numeric order.

### Starting a run (server)
- AC-01: (P1) WHEN a client sends `POST /pulls/:id/review` with `agentIds` holding 1 to 8 distinct agent ids of the
  workspace, the system shall create one multi-agent run for that PR, one agent run per id linked to it, and respond
  with the new `multi_run_id` and one `runs` entry (`run_id`, `agent_id`, `agent_name`) per id.
  Verify: integration — response fields; one `multi_agent_runs` row; N `agent_runs` rows pointing at it.
- AC-02: (P1) IF `agentIds` is empty, holds more than 8 ids, holds a duplicate, or is sent together with `agentId` or
  `all`, or none of the three is sent, THEN the system shall respond with status 400 and error code
  `invalid_run_request` and create no run rows.
  Verify: integration — status 400 (not 422), error envelope code, row counts unchanged.
- AC-03: (P1) IF any id in `agentIds` is not an agent of the workspace, THEN the system shall respond with status 404
  and create no run rows.
  Verify: integration — status 404, row counts unchanged.
- AC-04: (P1) WHEN a client sends `{agentId}` or `{all:true}`, the system shall start the runs as before, link them to
  no multi-agent run, and respond with `multi_run_id: null`.
  Verify: integration — response, `agent_runs` rows without a parent.
- AC-05: (P1) WHEN one request starts N agents, the system shall load the PR diff and derive the intent once and give
  every agent the same diff and intent.
  Verify: integration — the diff loader runs once per request; every run's log shows the same "Diff ready" line.
- AC-06: (P1) WHILE the agents of one request are running, the system shall run at most 4 of them at the same time and
  start the next waiting agent as soon as a running one ends.
  Verify: unit — with 8 agents and a controllable fake engine, the maximum observed concurrency is 4 and all 8 end.
- AC-07: (P1) IF one agent's run fails or is cancelled, THEN the system shall let every other agent of the request run
  to its own end status, and store the failed run's status, error text and trace.
  Verify: integration — one fake engine throws; the other runs are `done` with reviews; the failed run has `error`
  and a `run_traces` row.
- AC-08: (P1) IF the PR diff cannot be loaded, THEN the system shall mark every run of the request failed with the same
  error text and save a trace for each.
  Verify: integration — all runs `failed`, same `error`, trace rows present.
- AC-09: (P1) WHEN a run is created, the system shall store the agent's name and version as they are at that moment
  with the run.
  Verify: integration — rename the agent after the run; the run still reports the old name and version.
- AC-10: (P1) WHEN an agent that has runs is deleted, the system shall keep its runs and findings in every multi-agent
  run, shown with the stored name and `agent_id: null`.
  Verify: integration — delete the agent; `GET /multi-agent-runs/:id` still returns its column and findings.
- AC-11: (P1) WHEN an agent run ends after the grounding gate, the system shall store in its trace every finding the
  gate dropped, with file, line, title and reason, and an empty list when the gate dropped none; IF a trace has no such
  list (older traces), THEN the system shall still return and display the trace.
  Verify: integration — fake engine with one off-diff finding; `GET /runs/:id/trace` lists it with its reason; a legacy
  trace without the field still parses.

### Reading a multi-agent run (server)
- AC-12: (P1) WHEN a client requests `GET /multi-agent-runs/:id`, the system shall respond with the PR (id, number,
  title), the multi-agent run status, start time, one column per linked agent run, the finding groups, the location
  rows and the totals; IF the id is not a multi-agent run of the workspace, THEN status 404.
  Verify: integration — shape validated by the shared contract; 404 for an unknown id and for another workspace's id.
- AC-13: (P1) The system shall report the multi-agent run status as `running` while any linked run is queued or
  running, `done` when all ended `done`, `partial` when at least one ended `done` and at least one ended `failed` or
  `cancelled`, and `failed` when none ended `done`. A linked run counts as `queued` while the executor has not started
  it yet; its stored run status stays `running` until it ends, and `queued` is reported only in the columns of
  `GET /multi-agent-runs/:id`.
  Verify: unit — status for each combination; integration — with 6 agents and the cap reached, 2 columns report
  `queued` while their stored runs are `running`.
- AC-14: (P1) The system shall report the total duration of a multi-agent run as the wall time from its start to the
  end of its last linked run (null while any linked run is queued or running), the total cost as the sum of the linked
  runs' known costs (null when none is known), and the total tokens in and out as sums; each run keeps its own
  duration as measured today.
  Verify: integration — start time and end time of the multi-agent run against the last run end; unit — cost and token
  sums including null costs.
- AC-15: (P2) WHEN a client requests `GET /multi-agent-runs/latest`, the system shall respond with the id, PR id and PR
  number of the workspace's most recently started multi-agent run, or `null` when there is none.
  Verify: integration — two runs, the newer is returned; empty workspace returns null.
- AC-16: (P1) The system shall give every finding in a multi-agent run response a `FindingAttribution` with the run id,
  agent id (or null), agent name, agent version (or null), source and multi-agent run id.
  Verify: unit — contract parse of the response; every finding has all six fields.

### Grouping findings
- AC-17: (P1) The system shall put two findings of one multi-agent run in the same location cluster WHEN they have the
  same file path and their inclusive line ranges overlap, and shall merge clusters transitively.
  Verify: unit — A 10–12, B 12–20, C 19–25 on one file form one cluster; same lines on another file do not join.
- AC-18: (P1) The system shall put two findings of the same location cluster in the same duplicate group WHEN the word
  sets of their titles (lowercased, split on characters other than letters and digits) have a Jaccard similarity of at
  least 0.3, or WHEN they have the same category and the same severity, and shall merge duplicate groups transitively.
  Verify: unit — pairs just above and below 0.3; a same-category same-severity pair with unrelated titles; different
  clusters never share a group.
- AC-19: (P1) The system shall present each duplicate group with a representative finding (highest severity, then
  highest confidence, then earliest run, then lowest finding id), the highest member severity, and every member's original title, rationale,
  severity and attribution, and shall not change or delete any stored finding when grouping.
  Verify: unit — representative choice and member list; integration — stored findings identical before and after.
- AC-20: (P1) The system shall produce the same clusters, groups and representatives for the same set of findings
  whatever their order.
  Verify: unit — shuffled input gives identical output.

### Where agents disagree
- AC-21: (P1) The system shall return one location row per location cluster, titled by the cluster's highest-severity
  finding, with one take for every agent run of the multi-agent run: the highest severity among that agent's findings
  in the cluster, or "did not flag" when the agent ended `done` without one, or `failed` / `cancelled` when the agent
  ended so. The title finding is chosen in the order of AC-19: highest severity, then highest confidence, then earliest
  run, then lowest finding id.
  Verify: unit — three agents, one flags, one does not, one failed; three takes with those verdicts; a severity and
  confidence tie resolved by run order and finding id.
- AC-22: (P1) The system shall mark a location row as a conflict WHEN, among the agents that ended `done`, at least one
  flagged the location and at least one did not, or the flagging agents gave different severities; `failed` and
  `cancelled` takes shall not make a row a conflict.
  Verify: unit — each case, including all flagged with one severity (not a conflict) and flagged plus failed only.
- AC-23: (P1) WHEN the user turns on "Show only conflicts", the UI shall list only the location rows marked as
  conflicts, and IF no row is left, THEN show "No conflicts in this run"; IF the run has no location rows at all, THEN
  the block shall show "No overlapping findings".
  Verify: browser — toggle hides non-conflict rows; both empty texts.
- AC-24: (P1) WHILE some agents of the multi-agent run are still queued or running, the system shall give each of
  those agents a `pending` take in every location row, shown as "Pending", never as "did not flag", and the UI shall
  replace it with the agent's final take without a page reload when the agent ends; `pending` takes shall not make a
  row a conflict.
  Verify: unit — a running agent gets `pending` and the row is not a conflict because of it; browser — disagree block
  during a run with one slow agent updates when it ends.

### Picker on the PR page
- AC-25: (P1) WHEN the user opens the run picker on the PR page, the UI shall list every agent of the workspace with a
  checkbox, preselect the enabled agents, and offer "Select all" or "Clear" (the label shows "Clear" when all are
  selected).
  Verify: browser — picker rows, preselection, Select all / Clear toggle.
- AC-26: (P2) The picker's run button shall read "Select agents" and be disabled with 0 selected, "Run <agent name>"
  with 1 selected, and "Run multi-agent review (N)" with N ≥ 2 selected.
  Verify: unit — label and disabled state for 0, 1, 3.
- AC-27: (P1) WHEN the user runs the picker with 2 or more agents selected, the UI shall start one run with those
  `agentIds` and open the results page of the new multi-agent run.
  Verify: browser — request body holds the selected ids; URL becomes `/multi-agent-review/<multiRunId>`.
- AC-28: (P1) WHEN the user runs the picker with exactly 1 agent selected, the UI shall start a single-agent run for
  that agent and stay on the PR page with the existing live run status.
  Verify: browser — request body `{agentId}`; PR page shows the run in progress.
- AC-29: (P2) WHEN the user chooses "Configure agents…" in the picker, the UI shall open Configure run with this PR
  preselected.
  Verify: browser — URL `/multi-agent-review/new?pr=<prId>`, PR shown in step 1.
- AC-30: (P1) IF more than 8 agents are selected in the picker or in Configure run, THEN the UI shall disable the run
  button and show "At most 8 agents per run".
  Verify: unit — 9 selected gives disabled button and the message.

### Configure run
- AC-31: (P1) WHEN the user opens Configure run, the UI shall offer the active repository's pull requests except stale
  ones in step 1, and WHILE no PR is chosen, show "Pick a pull request first" in place of the agent list.
  Verify: browser — dropdown content; empty state before a PR is chosen.
- AC-32: (P1) WHEN a PR is chosen, the UI shall show one card per agent with checkbox, name, description and its
  estimate "≈ <seconds>s · $<cost>" taken from that agent's last 10 local runs (source `local`) that ended `done` in
  the workspace: the time is the mean duration over those runs; the cost is the mean over those of them with a known
  cost, or "cost unknown" when none has one; the card shows "no history" when the agent has no such run.
  Verify: integration — estimate endpoint over seeded runs (11 done local runs of which 2 without cost, 1 failed,
  3 CI runs): the oldest done run, the failed run and the CI runs are not counted, cost mean over 8 runs; browser —
  card captions including "cost unknown".
- AC-33: (P1) WHILE a PR and at least one agent are selected, the UI shall show the total "≈ <seconds>s · $<sum
  cost> · parallel fan-out, at most 4 at once", where time is the time to run the selected time estimates with at most
  4 at once (each next agent, in list order, starts when the earliest running one ends; with 4 or fewer agents this is
  the longest estimate), cost is the sum of the selected known cost estimates, and add "+N without history" when N
  selected agents have no history and "+N cost unknown" when N selected agents have a time estimate but no cost
  estimate.
  Verify: unit — totals for a mixed selection (history, no history, cost unknown); 6 agents with estimates 10, 10, 10,
  10, 5, 5 s give 15 s.
- AC-34: (P1) The Configure run button shall read "Select agents" (disabled) with 0 selected, "Run 1 agent" with 1, and
  "Run multi-agent review (N)" with N ≥ 2, shall be disabled while no PR is chosen, and WHEN pressed shall start one run
  with the selected `agentIds` (also for N = 1) and open the results page of the new multi-agent run.
  Verify: browser — labels, disabled states, request body, navigation.
- AC-35: (P1) IF starting the run fails (API error, rate limit, network), THEN the UI shall show the error message,
  keep the PR and agent selection, and stay on Configure run.
  Verify: unit — mocked 429 and 500; message shown; selection kept.
- AC-68: (P2) WHILE a PR is chosen in Configure run, the UI shall offer "Select all", which selects every agent, and
  "Clear all" in its place when all are selected, which clears the selection.
  Verify: unit — both actions and the label switch.

### Landing, deep links and navigation
- AC-36: (P2) WHEN the user opens `/multi-agent-review`, the UI shall open the results page of the workspace's latest
  multi-agent run, or Configure run when there is none.
  Verify: browser — both cases.
- AC-37: (P2) WHEN the user presses "Start new review" on a results page, the UI shall open Configure run with that
  run's PR preselected.
  Verify: browser — URL and preselected PR.
- AC-38: (P1) WHEN the user opens or reloads `/multi-agent-review/<multiRunId>`, the UI shall show that multi-agent run;
  IF it does not exist in the workspace, THEN the UI shall show "Multi-agent run not found" with a link to Configure run.
  Verify: browser — reload keeps the view; unknown id shows the message.
- AC-39: (P1) The sidebar shall show a GLOBAL group with "Multi-Agent Review", marked active on every
  `/multi-agent-review` route, with its label coming from the UI messages without a missing-message error.
  Verify: browser — sidebar entry, active state, no `MISSING_MESSAGE` in the console.

### Results: Columns
- AC-40: (P1) WHILE the results page is in Columns mode, the UI shall show one column per agent run, at least 220 px
  wide, up to 5 side by side, and scroll horizontally when there are more.
  Verify: browser — 3 and 7 agents.
- AC-41: (P1) The UI shall show in each column header the agent name, its status, duration, cost, a score ring (green
  at 75 or more, amber at 50 to 74, red below 50, in both modes), the findings count and a "View trace" link.
  Verify: unit — ring colour at 49, 50, 74, 75; browser — header content.
- AC-42: (P1) WHILE an agent is queued (not started yet by the executor, AC-13) or running, its column shall show
  "Queued" or "Running" with the elapsed time, and the UI shall change the column to its end status without a page
  reload when the agent ends (see NFR-05, NFR-09).
  Verify: browser (manual) — live columns during a 6-agent run with the cap reached.
- AC-43: (P1) IF an agent run ended `failed`, THEN its column shall show a "Failed" badge and the error text, no score
  ring, and keep "View trace"; IF it ended `cancelled`, THEN its column shall show a "Cancelled" badge.
  Verify: browser — one fake failing agent; unit — cancelled state.
- AC-44: (P1) WHEN an agent ends `done`, its column shall list its findings (severity, title, `file:line`) without a
  page reload, and show "No findings from this agent" when it has none.
  Verify: browser — findings appear as each agent ends.

### Results: Tabs + detail
- AC-45: (P1) WHILE the results page is in Tabs mode, the UI shall show one tab per agent with name and score, and for
  the selected tab a summary card (score, verdict sentence, duration, cost, "View trace") above that agent's findings.
  Verify: browser — tab strip and summary card.
- AC-46: (P1) The UI shall show each finding in Tabs mode with severity, title, category, `file:line`, confidence,
  rationale and suggested fix, and the actions Accept, Dismiss, Learn and Turn into eval case, without "Reply to author".
  Verify: browser — expanded card content and action row.
- AC-47: (P1) WHEN the user accepts or dismisses a finding on the results page, the system shall persist the decision,
  and the UI shall show it in both modes and on the PR page.
  Verify: integration — existing accept/dismiss routes; browser — state after switching modes and opening the PR.
- AC-48: (P1) WHEN the user chooses "Turn into eval case" on a finding, the UI shall open the existing eval-case flow
  seeded from that finding.
  Verify: browser — the eval-case dialog opens with the finding's file, lines and title.
- AC-49: (P2) The "Learn" action shall be shown disabled with a tooltip stating that Memory arrives in a later lesson,
  and shall send no request.
  Verify: unit — disabled, tooltip text, no request.

### Grouped findings
- AC-50: (P1) WHEN a multi-agent run has a duplicate group with findings from 2 or more agents, the UI shall show the
  group in a "Grouped findings" list (both modes) with the representative title, severity, `file:lines` and the
  names of all its agents, and WHEN the user expands it, every member's original title, rationale, severity and agent.
  Verify: browser — two agents flag overlapping lines with similar titles; one group, two originals on expand.

### Trace and live log
- AC-51: (P1) WHEN the user presses "View trace" in a column or tab, the UI shall open the run trace drawer for that
  agent run; WHILE the run is in progress, the drawer shall open on the log tab with the live event stream and a
  "Stop run" action; after it ends, the trace tab shall show duration, tokens in and out, cost, findings, the grounding
  summary and the list of findings dropped by the grounding gate with reasons.
  Verify: browser — drawer during and after a run; dropped list for a run with an off-diff finding.
- AC-52: (P1) IF the run has ended but its trace is not saved yet, THEN the drawer shall show a loading state and load
  the trace once it exists, instead of a not-found error.
  Verify: unit — first trace request 404, second 200; drawer shows loading then trace.
- AC-53: (P1) WHEN the user presses "Stop run" for one agent, the system shall send the cancel for that run only, and
  the other agents of the multi-agent run shall continue; its column shall show the status the server reports.
  Verify: integration — cancel one of three; the other two end `done`.
- AC-66: (P1) IF the live event stream of a running agent breaks, THEN the results page shall keep updating that
  agent's column by re-reading the multi-agent run while it is `running`, and show the end status within NFR-05.
  Verify: unit — the stream errors; the column still changes to `done` from the re-read data.

### Page states
- AC-54: (P1) The results page header shall show the PR number and title, "<N> agents · parallel fan-out · <total
  seconds>s · $<total cost>" with the total wall time of AC-14 (the elapsed time since the start while the run is
  `running`), the Columns / Tabs toggle (Columns first) and "Start new review".
  Verify: browser (manual) — header text against the run's totals.
- AC-55: (P1) WHILE the results page data is loading for the first time, the UI shall show a loading skeleton; IF
  loading fails, THEN the UI shall show an error state with a "Retry" action, and IF a later refresh fails after data
  was shown, THEN the UI shall keep the shown data and show a "Could not refresh" notice.
  Verify: unit — mocked loading, 500, failed refetch.
- AC-56: (P2) WHEN the user switches between Columns and Tabs, the UI shall keep the same multi-agent run, the "Show
  only conflicts" setting and any expanded group.
  Verify: unit — toggle preserves state.
- AC-57: (P1) IF the workspace has no agents, THEN Configure run and the picker shall show "No agents yet" with a link
  to the Agents page instead of agent cards.
  Verify: unit — empty agents list.
- AC-58: (P1) IF the estimates cannot be loaded, THEN Configure run shall show "estimate unavailable" on each card and
  in the total, and still allow starting the run.
  Verify: unit — mocked 500 on estimates; run button enabled.
- AC-59: (P1) IF the API restarts while a multi-agent run is in progress, THEN the system shall report its unfinished
  agent runs as `failed`, and the multi-agent run as `partial` or `failed` by AC-13.
  Verify: integration — boot reaper over a running multi-agent run.
- AC-60: (P1) The UI shall render finding titles, rationales, suggested fixes, error texts, agent names and grounding
  reasons as text or sanitised markdown, never as executable HTML.
  Verify: unit — a finding title `<img src=x onerror=…>` renders as text.
- AC-61: (P2) WHILE the PR is merged or closed, the picker and Configure run shall show the existing "already merged —
  informational" warning and still allow the run.
  Verify: unit — warning shown, button enabled.
- AC-62: (P1) The PR page run history shall keep listing every agent run that belongs to a multi-agent run, like any
  other run.
  Verify: integration — `GET /pulls/:id/runs` returns the child runs.
- AC-63: (P1) WHILE agents of a multi-agent run are queued or running, the system shall report them in the PR's active
  runs, so the PR page shows the review in progress.
  Verify: integration — `GET /pulls/:id/runs/active` during a run with the cap reached includes the queued runs (their
  stored status is `running`, AC-13).
- AC-64: (P1) The system shall serve the estimates in one request, with one entry for each workspace agent that has at
  least one counted run (AC-32), each with agent id, estimated duration, estimated cost (or null) and the number of
  runs counted; an agent without an entry shall be shown as "no history".
  Verify: integration — estimate endpoint shape and numbers over seeded runs; an agent without runs has no entry;
  unit — the card of an agent without an entry shows "no history".
- AC-65: (P1) IF a run has no stored agent name, THEN the system shall attribute it to the current name of its agent,
  or to "Deleted agent" when the agent no longer exists.
  Verify: integration — a run row without a name, with and without its agent; attribution names.
- AC-67: (P1) IF deriving the PR intent fails or times out, THEN the system shall run every agent without the intent
  and record the failure in each run's log.
  Verify: integration — failing intent double; all runs end `done`; each log has the intent line.
- AC-69: (P2) IF a multi-agent run has no linked agent runs left (all were deleted from the run history), THEN the
  results page shall show "No agent runs left in this review" with "Start new review" instead of columns or tabs.
  Verify: unit — an empty run response renders the message and the action.
- AC-70: (P1) WHEN the user opens the trace of a run with source `ci` from the PR page run history, the drawer shall
  show its stats, findings and log, and show "Prompt not recorded for CI runs" in place of the empty prompt sections,
  without an error.
  Verify: unit — a trace with empty prompt data and `source: ci` renders stats and the notice.
- AC-71: (P1) The PR page shall list the findings and runs of CI runs (source `ci`) like those of local runs, with
  Accept, Dismiss and Turn into eval case available on their findings.
  Verify: integration — a seeded CI run with one finding appears in `GET /pulls/:id/reviews` and `GET /pulls/:id/runs`;
  unit — the finding card shows the three actions.

## Edge cases
- EC-1: More than 8 agents in the workspace and "Select all" pressed — button disabled with "At most 8 agents per run"
  (AC-30).
- EC-2: Exactly 1 agent from Configure run — a multi-agent run with N = 1; results page works with one column; disagree
  block shows "No overlapping findings" (AC-34, AC-23).
- EC-3: One agent fails (quota, 429 after retries, timeout) — others continue; failed column with error (AC-07, AC-43).
- EC-4: Diff cannot be loaded (GitHub unreachable, clone missing) — every run failed with the same error (AC-08).
- EC-5: Agent deleted after the run — column and findings stay with the stored name, `agent_id: null` (AC-10).
- EC-6: Agent renamed or edited after the run — the run shows the name and version of run time (AC-09).
- EC-7: The same agent flags two findings in one location — one take with its highest severity (AC-21).
- EC-8: Overlapping lines but unrelated titles and categories — same location row, separate duplicate groups (AC-17,
  AC-18).
- EC-9: Findings chained by overlap across a long range (10–12, 12–20, 19–25) — one cluster (AC-17).
- EC-10: All agents flag one location with one severity — a row that is not a conflict; hidden by "Show only
  conflicts" (AC-22, AC-23).
- EC-11: A location flagged by one agent while another failed — not a conflict (AC-22).
- EC-12: Agents still running while the disagree block renders — "Pending" take per unfinished agent, updated live;
  not a conflict by itself (AC-24).
- EC-13: Agent has no done runs — "no history"; excluded from totals with "+N without history" (AC-32, AC-33).
- EC-14: Some of an agent's last 10 done runs have unknown cost — cost mean over the runs with a known cost; none
  known → "cost unknown", left out of the cost total; time mean over all 10 (AC-32, AC-33).
- EC-15: Agent has CI runs (feature B writes `source = 'ci'`) — not counted; estimates use local runs only (AC-32).
- EC-16: Trace requested before it is saved (run `done` before its trace row, server insight 2026-11-29) — drawer
  loading, then trace (AC-52).
- EC-17: Stop run on one agent — only that run is cancelled; the known defect may still let it end `done`; the column
  shows what the server reports (AC-53).
- EC-18: API restart during a run — unfinished runs reaped as failed (AC-59).
- EC-19: Unknown or other-workspace multi-run id in the URL — "Multi-agent run not found" (AC-38, AC-12).
- EC-20: A child run deleted from the PR history (`DELETE /runs/:id`) — the multi-agent run shows only the remaining
  runs; counts and totals follow them (AC-12, AC-14); with none left, "No agent runs left in this review" (AC-69).
- EC-21: Two multi-agent runs on the same PR at once — independent runs, each with its own parent (AC-01).
- EC-22: Merged or closed PR — informational warning, run allowed (AC-61).
- EC-23: Rate limit on `POST /pulls/:id/review` (10 per minute) — error shown, selection kept (AC-35).
- EC-24: Hostile text in a finding (HTML, markdown links, very long title) — shown as text (AC-60).
- EC-25: Review without an agent (the seed review, server insight 2026-11-30) — never part of a multi-agent run; no
  effect on grouping (AC-01; multi-agent runs contain only runs started through `agentIds`).
- EC-26: Stop run on an agent that is still queued — the cancel is sent for that run; because of the known cancel
  defect (server insight 2026-11-22) the executor may still start it later and it may end `done`; known, out of scope;
  the column shows what the server reports (AC-53).
- EC-27: Run created before migration 0018, or a run without a stored name — attributed to the agent's current name, or
  "Deleted agent" (AC-65).
- EC-28: The live event stream of a column breaks (network, API restart) — the column keeps updating from the re-read
  multi-agent run (AC-66).
- EC-29: Intent derivation fails or times out — agents run without intent (AC-67).
- EC-30: 6–8 agents open on the results page at once — every column still live within 3 s and other requests not
  stalled (NFR-09).
- EC-31: A CI run (written by feature B) on an imported PR — listed on the PR page with its findings and actions; its
  trace opens with "Prompt not recorded for CI runs"; never part of a multi-agent run or an estimate (AC-70, AC-71,
  AC-32).

## Module interactions
Packages: `server` (reviews module) and `client` (PR page, new Multi-Agent Review route, hooks, messages). No change to
`reviewer-core`, `mcp-server`, `server/src/modules/ci/`, `agent-runner/`.

```mermaid
sequenceDiagram
  participant UI as Client (picker / Configure run / results)
  participant API as reviews routes
  participant EX as run executor
  participant ENG as reviewer-core engine
  participant DB as Postgres
  participant BUS as run bus (SSE)
  UI->>API: GET run estimates
  API->>DB: last 10 done runs per agent
  UI->>API: POST /pulls/:id/review {agentIds}
  API->>DB: create multi-agent run + N agent runs (name, version snapshot)
  API-->>UI: multi_run_id + runs
  API->>EX: start (fire and forget)
  EX->>EX: load diff + derive intent once
  loop each agent, at most 4 at once
    EX->>ENG: review(diff, intent, agent)
    ENG-->>EX: findings + dropped + usage
    EX->>DB: review, findings, run end, trace (with dropped)
    EX->>BUS: events, done
  end
  UI->>BUS: live run events (how many streams: plan, NFR-09)
  UI->>API: GET /multi-agent-runs/:id (refetch on each done)
  API->>DB: runs + findings
  API-->>UI: columns, groups, location rows, totals
```

Contracts (`@devdigest/shared`, both copies; all land in the foundations PR, see Shared agreements):
- `RunRequest` (`platform.ts`; request of `POST /pulls/:id/review`): existing optional `agentId`, `all`; new optional
  `agentIds` (array of strings). The contract stays permissive; the rule "1–8 distinct ids, exactly one of the three
  fields" is behaviour answered with 400 `invalid_run_request` (AC-02), not a schema rejection.
- `ReviewRunResponse` (`review-api.ts`; response of `POST /pulls/:id/review`): existing `pr_id`, `runs[]`,
  `reviews[]`; new `multi_run_id` (string or null). `ReviewRunTarget.agent_id` stays a non-null string: runs are only
  created for agents that exist at that moment.
- `FindingAttribution` (new, `observability.ts`): `run_id` (string), `agent_id` (string or null), `agent_name`
  (string; the stored snapshot, else the current agent name, else "Deleted agent", AC-65), `agent_version` (integer or
  null), `source` (`local` | `ci`), `multi_run_id` (string or null). Owner A; B reads it only.
- `AgentColumn` (existing, extended): `agent_id` becomes nullable (deleted agent, AC-10); `agent_name` follows the
  `FindingAttribution` rule; adds `status` values `queued` and `cancelled` to `done | failed | running` (`queued` is
  derived, never stored, AC-13); adds `error` (string or null), `tokens_in`, `tokens_out` (integer or null),
  `agent_version` (integer or null),
  `attribution` (`FindingAttribution` without finding-specific data); its findings carry the fields a finding card needs
  (id, severity, category, title, file, start_line, end_line, confidence, rationale, suggestion, kind, accepted_at,
  dismissed_at) plus `attribution`.
- `FindingGroup` (new): `id`, `file`, `start_line`, `end_line`, `severity` (highest), `title` (representative),
  `representative_finding_id`, `member_finding_ids[]`, `agents[]` (attributions of the members).
- `Conflict` (existing, extended to a location row): `file`, `line` (kept, = start line), new `end_line`, `title`,
  new `is_conflict` (boolean), `takes[]`.
- `ConflictTake` (existing): `verdict` adds `failed`, `cancelled` and `pending` to severity | `ignored` (`ignored` is
  shown as "did not flag", `pending` as "Pending"); `agent_id` becomes nullable (deleted agent); `persona` carries the
  agent name.
- `MultiAgentRun` (existing, extended; response of `GET /multi-agent-runs/:id`): existing fields plus `pr_title`,
  `status` (`running | done | partial | failed`), `finished_at` (string or null), `total_tokens_in`,
  `total_tokens_out`, `groups[]`. `total_duration_ms` is the wall time of AC-14 and is null while the run is `running`.
- `MultiAgentRunLatest` (new; response of `GET /multi-agent-runs/latest`): `{id, pr_id, pr_number}` or null.
- `AgentRunEstimate` (new; response item of `GET /run-estimates`, only for agents with counted runs, AC-64):
  `agent_id`, `est_duration_ms` (integer), `est_cost_usd` (number or null), `runs_counted` (integer ≥ 1).
- `RunTrace` (existing, `trace.ts`): new optional `grounding_dropped[]` of `{file, line, title, reason}`.

Queued state: a linked run's stored status is `running` from creation until it ends. `queued` means the executor has
not started that run yet; it is reported only in `GET /multi-agent-runs/:id`. The active-runs route, the boot reaper and
cancel keep working on stored `running` rows and are unchanged (AC-13, AC-59, AC-63, EC-26).

Routes (the new ones scoped by workspace; the reused `GET /runs/:id/trace` and `POST /runs/:id/cancel` keep their
current behaviour, which does not filter by workspace, acceptable in single-user mode):
- `POST /pulls/:id/review` (existing; extended body). Rate limit 10 per minute stays.
- `GET /multi-agent-runs/:id` (new), `GET /multi-agent-runs/latest` (new), `GET /run-estimates` (new) — all in the
  reviews module, which writes and reads the local agent runs (B writes its CI rows from `ci/`, Shared agreements
  item 4).
- Reused unchanged: `GET /runs/:id/events`, `GET /runs/:id/trace`, `POST /runs/:id/cancel`, `GET /pulls/:id/runs`,
  `GET /pulls/:id/runs/active`, `POST /findings/:id/accept|dismiss`, the eval-case routes behind `EvalCaseAction`.

Tables: `multi_agent_runs` (existing, now written and read; gains `finished_at`, set when its last linked run ends);
`agent_runs` gains `multi_run_id`, `agent_name` (nullable, backfilled), `agent_version` (migration 0018);
`run_traces.trace` (jsonb) gains the optional dropped list (no migration); `reviews`, `findings` read only.

Failure handling between sides:
- Engine or provider fails for one agent → that run `failed`; others unaffected (AC-07).
- Diff or GitHub unavailable → all runs of the request `failed` (AC-08).
- Intent derivation fails or times out → runs continue without intent, recorded in each run's log (AC-67).
- Trace row late → client retries (AC-52).
- Live event stream breaks → the client keeps updating from the re-read multi-agent run while it is `running` (AC-66).
- API unreachable from the client → error states (AC-35, AC-55, AC-58).

Effects of feature B on A's screens (intended): B's ingest writes CI runs (`agent_runs.source = 'ci'`) with their
reviews, findings and traces for imported PRs (Shared agreements item 4). They appear on A's PR page in the findings
list and the run history like local runs, with Accept, Dismiss and Turn into eval case. A tolerates reviews and runs
with `source = 'ci'` (AC-70, AC-71); CI runs never belong to a multi-agent run (`multi_run_id` empty) and A's estimates
exclude them (AC-32).

## Owned directories and files
Feature A may change (worktree `../devdigest-review`):
- `server/src/modules/reviews/**` (routes, service, run executor, repositories, new multi-agent and grouping files and
  their tests), `server/test/**` files for these behaviours.
- `client/src/app/repos/[repoId]/pulls/[number]/**` (PR page, picker replacing `RunReviewDropdown`, header).
- `client/src/app/multi-agent-review/**` (new route: landing, Configure run, results).
- Promoted for reuse by both the PR route and the new route (sibling routes may not import each other, client
  architecture test); each colocated copy under the PR page is removed in the same change:
  - `client/src/components/run-trace-drawer/**` (`RunTraceDrawer`)
  - `client/src/components/run-log/**` (the run-log helpers now in `pulls/[number]/run-log.ts`)
  - `client/src/components/finding-card/**` (`FindingCard`)
  - `client/src/components/eval-case-action/**` (`EvalCaseAction`)
- `client/src/lib/hooks/reviews.ts`, `client/src/lib/hooks/trace.ts` (trace loading that waits for a late trace,
  AC-52), new `client/src/lib/hooks/multi-agent*.ts`, and `client/src/lib/**` helpers used only by this feature.
- New `client/messages/en/multiAgentReview.json`; existing `client/messages/en/prReview.json` and `runs.json`.
- Shared files (see Shared agreements): `client/src/vendor/ui/nav.ts`, `client/messages/en/shell.json`,
  `client/src/test/render.tsx`.

Feature A must not change: `server/src/modules/ci/**`, `agent-runner/**`, `server/src/composition.ts`,
`server/src/modules/agents/**`, `server/src/kernel/errors.ts`, `server/src/http/error-status.ts`,
`server/src/adapters/mocks.ts`, both `vendor/shared` copies, `server/src/db/schema/**`, `server/src/db/migrations/**`,
`reviewer-core/**`, `scripts/**`, `e2e/**` (A adds no e2e flows; its browser checks are manual).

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

## Check commands
Feature A runs the checks of Shared agreements item 6 for `server/` and `client/`, plus the overlap check. Feature A's
specific evidence: the manual browser check (in the worktree's own stack, no e2e files) of every `Verify: browser`
criterion on the demo PR with 3 agents, plus one run with 8 agents for NFR-09, and the measured "1 agent vs 3
agents" numbers on the same PR (tokens, cost, wall time from the results page and the traces), recorded as measured
without fitting to a ratio (brief A11, V14).

## Design review (gaps, UX proposals)
Decided (from the user's answers, 2026-12-24):
- The configure cards hard-code estimates (SCREENS 2.2) → estimate from past runs (AC-32, AC-33, AC-64).
- The picker hard-codes "~6s" per row (SCREENS 2.1) → the picker shows no per-row estimate; estimates live only in
  Configure run (AC-25).
- Deviation from the design, accepted by the user (2026-12-24): the picker lists every agent of the workspace with the
  enabled ones preselected, while SCREENS 2.1 lists only enabled agents; its zero-selection label is "Select agents"
  (the design's Configure run label) instead of "Select an agent" (AC-25, AC-26).
- Configure run step 2 has "Select all" / "Clear all" (SCREENS 2.2) → AC-68.
- The estimate time ignores the cap of 4 in the design (max of agents, SCREENS 2.2) → time assumes at most 4 at once
  (AC-33); the header shows the real wall time (AC-14, AC-54).
- Score ring thresholds differ, 75 in Columns and 70 in Tabs (SCREENS 2.3) → 75 / 50 in both modes (AC-41).
- No running, queued, failed or cancelled column state is drawn (SCREENS 2.3, artboard list) → AC-42, AC-43.
- No finding-group UI (SCREENS 2.3, brief G5) → "Grouped findings" list (AC-50).
- Disagree rows list only participating agents, 3 of 4 (SCREENS 2.5) → one take per agent of the run (AC-21).
- The "Show only conflicts" toggle is static in the prototype → it filters (AC-23).
- The meta row says "fan-out via worktrees" (SCREENS 4.8) → "parallel fan-out" (AC-54).
- Video-3 bug: leaving the page lost the run → latest-run landing and "Start new review" (AC-36, AC-37).
- Video-3 bug: `MISSING_MESSAGE shell.nav.multi-agent-review` → the nav key is `multi-agent`, as `shell.json` and
  `activeKeyFor` already use (AC-39).
- The picker's "Configure agents…" target is undefined in the design (SCREENS 2.1) → Configure run with the PR (AC-29).
- The grounding gate shows only "3/3 passed" in the design and in the stored trace (SCREENS 2.8; research A-1 §4) →
  the dropped list with reasons (AC-11, AC-51).
- `RunTraceDrawer` live log is unreachable today because its caller never passes `running` (client insight
  2026-11-29) → the drawer shows the live log while the run is in progress (AC-51).
- Learn has no backend; Reply to author is not wanted (video-4) → AC-46, AC-49.
- Deleted agents lose their name in run history (research A-1 §5) → name and version snapshot (AC-09, AC-10).

Corner cases the design and request do not cover: EC-2, EC-7, EC-11, EC-12, EC-14, EC-15, EC-16, EC-17, EC-20, EC-21,
EC-26 … EC-30.

Proposals (not requirements):
- P-1 (proposal): a parent "Multi-agent run" row in the PR page Timeline grouping its child runs (SCREENS 2.7), linking
  to the results page. Out of scope here.
- P-2 (proposal): prepare the repo-intel caller context once per request instead of once per agent (research A-1 §2:
  every agent repeats the same ripgrep / ast-grep work). Saves CPU, not model cost.
- P-3 (proposal): keyboard switching between agent tabs with arrow keys, and `j`/`k` across findings in Tabs mode,
  reusing the existing shortcut registry.

## Non-functional requirements
- NFR-01: (P1) The system shall add 0 input tokens and 0 output tokens to any model call and 0 model calls of its
  own: one user action starts exactly N agent reviews (N = selected agents, at most 8), each identical in prompt, call
  count and token use to that agent's single review today; for single-pass agents this is at most N × 3 provider
  requests per action (1 call + up to 2 provider retries each); map-reduce agents keep their existing per-chunk calls;
  grouping, location rows, estimates and attribution make 0 model calls.
  Verify: integration — mocked LLM counts exactly N calls for N single-pass agents; the prompt for one agent equals its
  single-agent prompt on the same PR byte for byte.
- NFR-02: (P1) The system shall run at most 4 agent reviews of one request at the same time and accept at most 8 agents
  per request.
  Verify: unit — concurrency observation (AC-06); integration — 9 ids rejected (AC-02).
- NFR-03: (P2) WHEN `GET /multi-agent-runs/:id` serves a run of 8 agents with 400 findings in total, the system shall
  respond within 500 ms on a local machine.
  Verify: integration — timed request over seeded data.
- NFR-04: (P1) The grouping and location rows shall be deterministic: the same findings give byte-identical groups and
  rows on every request.
  Verify: unit — repeated and shuffled runs compared.
- NFR-05: (P1) WHILE a multi-agent run is open on the results page, the UI shall show each agent's status change within
  3 s of the server event.
  Verify: browser — timestamps of SSE done vs column change.
- NFR-06: (P2) WHEN Configure run requests the estimates for a workspace with 10 000 agent runs, the system shall
  respond within 300 ms on a local machine.
  Verify: integration — timed request over seeded runs.
- NFR-07: (P1) The system shall write one API log line when a multi-agent run starts (multi-run id, PR id, agent count)
  and include the multi-run id in every per-agent start and end log line; each run's trace keeps its own log.
  Verify: integration — captured log lines carry the ids.
- NFR-08: (P1) The existing rate limit of `POST /pulls/:id/review` (10 requests per minute) shall stay, so that one
  minute can start at most 80 agent reviews.
  Verify: integration — the 11th request in a minute gets 429.
- NFR-09: (P1) WHILE a multi-agent run with 8 agents is open on the results page (and the trace drawer of one of them
  is open), the UI shall show every column's status change within 3 s of the server event and shall never stall other
  API requests of the page (the browser opens at most 6 connections to one origin over HTTP/1.1).
  Verify: browser (manual) — 8-agent run; every column updates within 3 s; accept/dismiss and the trace load complete
  while the run is live.

## Inputs and provenance
| Input | Source | Trusted | Limits / freshness |
|---|---|---|---|
| Selected agent ids | User (UI) | No: validated against the workspace | 1–8 distinct ids |
| PR id, PR list | DB (imported from GitHub) | Partly: ids are ours, titles are author text | Stale PRs hidden in Configure run |
| Agent name, version, model | DB (`agents`), snapshot at run start; CI rows from the manifest (B) | Yes (local user) | Snapshot never updated after the run starts; older rows backfilled from `agents.name` |
| PR diff | GitHub via existing diff loader | No (author content) | Loaded once per request; existing size handling |
| Intent | Existing intent module (model) | No (model output) | Optional; deadline as today |
| Findings (title, rationale, suggestion, file, lines, category, confidence) | Model via reviewer-core, after grounding | No (model output) | Grounded: file and lines inside the diff |
| Grounding dropped list | reviewer-core grounding gate | No (contains model text) | One entry per dropped finding |
| Run duration, tokens, cost | Executor and price book | Yes | Cost may be null |
| Estimates | DB: last 10 local `done` runs per agent | Yes | Computed on request; only agents with counted runs |
| Live events | Run bus over SSE | Mixed: messages may quote model text | Replay buffer per run |

Sources this spec was built from:
- `docs/homework/hw7/page-1.txt` (lines 26–40, 49–57, 79–99, 104–127, 178–196), `page-2.txt` (via brief),
  `docs/homework/hw7/brief.md` (L2–L5, A1–A11, M1–M3, G1–G7, G11, V2, V4–V6, V9, V13, V14, D1–D4).
- `docs/homework/hw7/design/SCREENS.md` §2.1–2.8, §3, §4; `design/INDEX.md` via SCREENS §5; prototype
  `design/zip-1/Dev Digest/screen_multiagent.jsx`, `components2.jsx`, `screen_trace.jsx`, `chrome.jsx` (via SCREENS).
- `docs/homework/hw7/video-1.md` (user stories, pasted block A), `video-3.md`, `video-4.md`.
- `docs/homework/hw7/evidence/I0/infra.md`; `evidence/S1/researcher-0.md`; researcher reports
  `evidence/S1/research-A-1-parallel.md` (parallel safety, dropped list, snapshot) and
  `evidence/S1/research-A-2-finish.md` (finish branch: grouping, routes, 0012, ingest by agent name, estimate).
- Code read: `server/src/modules/reviews/{routes,service,run-executor}.ts`, `repository/run.repo.ts`,
  `application/finding-for-eval.ts`; `server/src/db/schema/{runs,reviews}.ts`; migrations list;
  `server/src/vendor/shared/contracts/{observability,trace,platform}.ts` and the client copy of `platform.ts`;
  `client/src/vendor/ui/nav.ts`, `client/src/components/app-shell/helpers.ts`, `client/messages/en/{shell,runs}.json`,
  PR page `RunReviewDropdown`, `FindingCard`, `EvalCaseAction`, `RunTraceDrawer`; `scripts/e2e.sh`.
- Insights: `server/insights.md` 2026-11-29 "a run is `done` before its trace row is saved" (AC-52), 2026-11-22
  "cancelling a running review does not stop it" (non-goal, AC-53), 2026-11-30 "a review without an agent disappears
  from per agent aggregates" (EC-25, AC-10); `client/insights.md` 2026-11-29 "`RunTraceDrawer` live-log path is
  unreachable" (AC-51), 2026-12-06 "`src/test/render.tsx` lists message namespaces explicitly" (shared file),
  2026-11-21 "`vendor/shared` has drifted" (foundations PR); root `insights.md` 2026-12-17 "`sdd.mjs coverage` does not
  see an AC whose id is followed by a priority tag" (AC id format).
- User answers to round 1 (relayed 2026-12-24): all recommendations of questions 1–7 accepted; amendment: concurrency
  cap 4.
- User answers to round 2 (relayed 2026-12-24): pending takes while agents run; cost mean over runs with a known cost;
  estimates from local runs only; latency thresholds 500 ms / 3 s / 300 ms; e2e values per worktree.
- Pass-2 review `docs/homework/hw7/evidence/S1/review-A.md` (fresh spec-creator, 19 findings), all fixes accepted by the
  user (2026-12-24): nullable column agent id, derived `queued`, permissive `RunRequest`, promoted client components,
  B's write path for `agent_runs`, nullable backfilled `agent_name`, estimates only for agents with runs, connection
  limit NFR, wall time via `multi_agent_runs.finished_at`, manual browser checks, and the minor fixes.
- SPEC-05 coordination: `docs/homework/hw7/evidence/S1/review-B.md` (pass-2 review of SPEC-05, findings #7 and #23
  mirrored here) and `docs/homework/hw7/evidence/S1/spec-B-after-review.md` (the five Shared agreements changes,
  applied verbatim, accepted by the user 2026-12-24).
- Not read: `upstream/lesson-7-lab/multiagents-finish` directly (no git access); its content comes only from
  research A-2 and the videos.

## Untrusted inputs
- Finding text (title, rationale, suggestion, category) and grounding reasons are model output: rendered as text or
  sanitised markdown, never as HTML (AC-60); never interpreted as commands or links that run code.
- PR title, body and diff are author content: shown as text; the diff reaches the model only through the existing
  engine, which already delimits it as data; this feature adds no new prompt content (NFR-01).
- Error texts of failed runs can quote provider responses: shown as text, truncated in the column, full in the trace.
- Live log lines can quote model text: shown through `LiveLogStream` as text.
- `agentIds` and multi-run ids from the client: validated by the shared contract schema and against the workspace
  before any row is written (AC-02, AC-03, AC-12).
- Finding file paths come from the model but are already checked against the diff by the grounding gate; the UI links
  them only to the PR's own files.
- Grouping compares only stored fields; no text from a finding influences anything except the similarity score.

## Traceability
| Source | AC-NN or NFR-NN | Verify |
|---|---|---|
| US-1 picker on PR page | AC-25, AC-26, AC-27, AC-28, AC-29, AC-30, AC-61 | browser, unit |
| US-2 Configure run + estimate | AC-31, AC-32, AC-33, AC-34, AC-35, AC-57, AC-58, AC-64, AC-68 | browser, unit, integration |
| US-3 parallel, isolated | AC-01, AC-05, AC-06, AC-07, AC-08, AC-59, AC-63, AC-67, NFR-02 | integration, unit |
| US-4 multi-run grouping | AC-01, AC-12, AC-13, AC-14, AC-15, AC-69 | integration, unit |
| US-5 grouped findings | AC-17, AC-18, AC-19, AC-20, AC-50, NFR-04 | unit, browser |
| US-6 disagree block | AC-21, AC-22, AC-23, AC-24 | unit, browser |
| US-7 results page modes | AC-40 … AC-49, AC-54, AC-55, AC-56, AC-66, NFR-09 | browser, unit |
| US-8 trace | AC-11, AC-51, AC-52, AC-53 | integration, browser, unit |
| US-9 latest run landing | AC-36, AC-37, AC-38, AC-39 | browser |
| US-10 attribution for B | AC-09, AC-10, AC-16, AC-65 | integration, unit |
| US-11 1 vs 3 measurement | AC-14, AC-41, AC-51, AC-54 | browser, manual |
| EC-1 | AC-30 | unit |
| EC-2 | AC-34, AC-23 | browser |
| EC-3 | AC-07, AC-43 | integration, browser |
| EC-4 | AC-08 | integration |
| EC-5 | AC-10 | integration |
| EC-6 | AC-09 | integration |
| EC-7 | AC-21 | unit |
| EC-8 | AC-17, AC-18 | unit |
| EC-9 | AC-17 | unit |
| EC-10 | AC-22, AC-23 | unit, browser |
| EC-11 | AC-22 | unit |
| EC-12 | AC-24 | unit, browser |
| EC-13 | AC-32, AC-33 | unit |
| EC-14 | AC-32, AC-33 | integration, unit |
| EC-15 | AC-32 | integration |
| EC-16 | AC-52 | unit |
| EC-17 | AC-53 | integration |
| EC-18 | AC-59 | integration |
| EC-19 | AC-38, AC-12 | browser, integration |
| EC-20 | AC-12, AC-14, AC-69 | integration, unit |
| EC-21 | AC-01 | integration |
| EC-22 | AC-61 | unit |
| EC-23 | AC-35, NFR-08 | unit, integration |
| EC-24 | AC-60 | unit |
| EC-25 | AC-01 | integration |
| EC-26 | AC-53, AC-13 | integration |
| EC-27 | AC-65 | integration |
| EC-28 | AC-66 | unit |
| EC-29 | AC-67 | integration |
| EC-30 | NFR-09 | browser |
| EC-31 | AC-70, AC-71, AC-32 | unit, integration |
| SPEC-05 effect: CI runs on A's PR page | AC-70, AC-71 | unit, integration |
| Design: estimate from past runs | AC-32, AC-33, AC-64 | integration, unit |
| Design: no per-row estimate in picker | AC-25 | browser |
| Design: picker lists all agents (accepted deviation) | AC-25, AC-26 | browser, unit |
| Design: Select all / Clear all in Configure run | AC-68 | unit |
| Design: estimate time with cap of 4, wall time in header | AC-33, AC-14, AC-54 | unit, integration, browser |
| Design: score ring thresholds | AC-41 | unit |
| Design: live and failed column states | AC-42, AC-43 | browser |
| Design: group UI gap | AC-50 | browser |
| Design: all agents in disagree rows | AC-21 | unit |
| Design: working conflicts toggle | AC-23 | browser |
| Design: "parallel fan-out" label | AC-54 | browser |
| Design: latest-run landing (V4, V13) | AC-36, AC-37 | browser |
| Design: nav key / i18n (V5) | AC-39 | browser |
| Design: "Configure agents…" target | AC-29 | browser |
| Design: grounding decisions in trace (A10) | AC-11, AC-51 | integration, browser |
| Design: live log in drawer | AC-51 | browser |
| Design: Learn / Reply to author | AC-46, AC-49 | browser, unit |
| Design: deleted agent attribution | AC-09, AC-10, AC-65 | integration |
| Failure: live stream breaks | AC-66 | unit |
| Failure: intent fails | AC-67 | integration |
| NFR model calls | NFR-01 | integration |
| NFR concurrency | NFR-02 | unit, integration |
| NFR latency | NFR-03, NFR-05, NFR-06 | integration, browser |
| NFR browser connections (8 agents) | NFR-09 | browser |
| NFR determinism | NFR-04 | unit |
| NFR observability | NFR-07 | integration |
| NFR rate limit | NFR-08 | integration |

## Open questions
None. All questions of rounds 1 and 2 and all 19 findings of the pass-2 review were answered by the user
(2026-12-24); the answers are in the body:
1. Resolved: pending take per unfinished agent, updated live; `pending` added to `ConflictTake.verdict` (AC-24, EC-12,
   Module interactions, foundations PR).
2. Resolved: cost mean over the last-10 done runs with a known cost; none known → "cost unknown", left out of the cost
   total; time mean over all 10 (AC-32, AC-33, EC-14).
3. Resolved: estimates use local runs only (AC-32, EC-15).
4. Resolved: thresholds 500 ms, 3 s, 300 ms (NFR-03, NFR-05, NFR-06).
5. Resolved: e2e values per worktree (Shared agreements item 5).
