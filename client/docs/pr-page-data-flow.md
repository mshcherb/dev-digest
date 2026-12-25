# PR page data flow

How `/repos/:repoId/pulls/:number` loads its data and the PR intent, tracks live runs, renders
the Agent runs tab down to each finding card, and renders the Files changed tab. The route map is in
[`../README.md`](../README.md). The server side of runs and events:
[`../../server/docs/run-events-and-trace.md`](../../server/docs/run-events-and-trace.md); of the file
grouping: [`../../server/docs/smart-diff.md`](../../server/docs/smart-diff.md).

## Queries the page owns

The Files changed tab adds two queries of its own, see [Files changed](#files-changed-smart-diff). The
Overview tab adds the brief query, see [PR Brief](#pr-brief-and-the-files-changed-deep-link).

```mermaid
flowchart TD
  URL["/repos/:repoId/pulls/:number ?tab ?trace"] --> PULLS["usePulls(repoId) → GET /repos/:id/pulls"]
  PULLS -->|"number → uuid"| PRID["prId"]
  PRID --> DET["usePullDetail → GET /pulls/:id"]
  DET -->|"loaded or refreshed"| INT["usePrIntent → GET /pulls/:id/intent"]
  INT -->|"intent is null"| ENS["useEnsureIntent → POST /pulls/:id/intent"]
  DET -->|"prUpdatedAt > 0, called by OverviewTab"| BRF["usePrBrief → GET /pulls/:id/brief  ['pr-brief', prId]"]
  PRID --> REV["usePrReviews → GET /pulls/:id/reviews  ['reviews', prId]"]
  PRID --> ACT["usePrActiveRuns → /runs/active  (poll 4s while non-empty)"]
  PRID --> RUNS["usePrRuns → /runs  (poll 4s while any running)"]
  ACT -->|"liveRunIds"| RS["RunStatus → useRunEvents (SSE per run)"]
  REV --> FT["FindingsTab"]
  RUNS --> FT
  RS -->|"stream closed → onRunDone"| INV["refreshAfterRun: invalidate active + runs + smart-diff + intent, refetch reviews"]
  ACT -->|"a run left the list → useOnRunSettled"| INV
```

- **The route is keyed by PR number, the API by uuid.** The page finds the uuid in the cached PR
  list before any PR request: `client/src/app/repos/[repoId]/pulls/[number]/page.tsx:36` (`usePulls`).
  Until the list loads, every PR hook is disabled (`enabled: !!prId`).
- **Live runs come from the server, not from local state.** `usePrActiveRuns` asks for rows with
  `status='running'` and polls every 4 s only while the list is non-empty, so live tracking
  survives reloads and navigation: `client/src/lib/hooks/reviews.ts:29` (`usePrActiveRuns`).
- `usePrRuns` is the full run history (done, failed, cancelled), polling only while one is
  running: `client/src/lib/hooks/reviews.ts:41` (`usePrRuns`).
- `usePrReviews` is the persisted reviews with their findings, newest first. It does **not** poll:
  `client/src/lib/hooks/reviews.ts:52` (`usePrReviews`).
- Tab and trace drawer state live in the URL: `?tab=overview|findings|diff` and `?trace=<runId>`,
  written with `router.replace`: `client/src/app/repos/[repoId]/pulls/[number]/page.tsx:84` (`tab`).
  `?file=` and `?line=` are the Files changed deep link, see [PR Brief](#pr-brief-and-the-files-changed-deep-link).

## PR intent

The page, not the Overview tab, mounts `useIntentState`, so a missing intent is computed on any
tab; the state goes to `OverviewTab` and its `IntentCard`:
`client/src/app/repos/[repoId]/pulls/[number]/page.tsx:48` (`useIntentState`),
`client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/OverviewTab.tsx:16`
(`OverviewTab`). All hooks are in `client/src/lib/hooks/intent.ts`. The types and the server rules
are in [`../../server/specs/m3-intent.md`](../../server/specs/m3-intent.md).

- **Read.** `usePrIntent` is enabled once the PR detail has data, has `staleTime: 0`, and is
  invalidated after every later refresh of the PR detail, which is how the `stale` mark arrives.
  The previous answer stays on screen meanwhile: `client/src/lib/hooks/intent.ts:35`
  (`usePrIntent`). Key: `['pr-intent', prId]`.
- **A failed read** raises no toast (`meta.silent`): `client/src/lib/hooks/intent.ts:43` (`silent`).
  With no earlier answer the card shows the error with a Retry button. If a background re-read
  fails, the previous answer stays on screen and no message appears:
  `client/src/lib/hooks/intent.ts:112` (`error`).
- **First computation.** `useEnsureIntent` is a query under its own key
  `['pr-intent-ensure', prId]`, so invalidating the stored intent never starts a computation. It is
  enabled only when a GET made after mount answered `intent: null` and the PR detail is not
  fetching: `client/src/lib/hooks/intent.ts:103` (`useIntentState`).
- **One attempt per page opening.** `retry: false`, `staleTime: Infinity`, disabled after an error
  until the card's Retry button calls `refetch`; `gcTime: 0` drops it with the page, so the next
  opening tries again: `client/src/lib/hooks/intent.ts:61` (`useEnsureIntent`).
- **No toast** for that attempt either (`meta.silent`): `client/src/lib/providers.tsx:36`
  (`query.meta?.silent`).
- **Recompute.** `useRecomputeIntent` is a mutation; its pending state and error are read from the
  mutation cache, so they survive a tab switch: `client/src/lib/hooks/intent.ts:83`
  (`useRecomputeIntent`). A stale intent is not recomputed by viewing.
- A computed or recomputed answer cancels the running GET and is written into
  `['pr-intent', prId]`: `client/src/lib/hooks/intent.ts:24` (`storeIntent`).
- The card renders model- and author-derived text as plain text, and sources never become links:
  `client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/IntentCard/IntentCard.tsx:183`
  (`SourceList`).
- The run trace drawer shows `prompt_assembly.intent` as its own prompt block:
  `client/src/components/run-trace-drawer/_components/TraceBody/TraceBody.tsx:157`
  (`PromptBlock`).

## Blast radius and prior PRs

The Overview tab renders `BlastRadiusCard` beside `IntentCard`; the page passes `repoId`,
`prUpdatedAt={detailUpdatedAt}`, `repoFullName` and `headSha`:
`client/src/app/repos/[repoId]/pulls/[number]/page.tsx:162` (`OverviewTab`). Hooks are in
`client/src/lib/hooks/blast.ts`. The server side:
[`../../server/docs/blast-radius.md`](../../server/docs/blast-radius.md); what was built:
[`../specs/blast-radius.md`](../specs/blast-radius.md).

| Hook | Request | Key | Enabled when | Notes |
|---|---|---|---|---|
| `usePrBlastRadius(prId, prUpdatedAt)` | `GET /pulls/:id/blast` | `['pr-blast', prId]` | `prId != null && prUpdatedAt > 0` | no toast (`meta.silent`); the card shows the error with Retry. `client/src/lib/hooks/blast.ts:17` |
| `usePrPriorPulls(prId, prUpdatedAt)` | `GET /pulls/:id/history` | `['pr-history', prId]` | same condition | `retry: false`, `staleTime` 5 min, no refetch on window focus, no toast; the section has its own Retry. `client/src/lib/hooks/blast.ts:31` |
| `useReindexBlast(repoId, prId)` | `POST /repos/:id/resync`, then polls `GET /repos/:id/index-state` | invalidates `['pr-blast', prId]` | on click of Re-index | `client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/BlastRadiusCard/hooks/useReindexBlast.ts:13` |

- **`prUpdatedAt > 0` is the gate.** It is `dataUpdatedAt` of the PR detail query, so both reads start after
  `GET /pulls/:id` has stored the PR and its files; the server takes the changed files from the stored PR.
  Before that the card shows its loading state. The blast is not re-read on later PR refreshes, only on
  reload, Retry or Re-index.
- **Prior PRs load at page open**, not on expanding, so the collapsed header can show the count:
  `client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/BlastRadiusCard/BlastRadiusCard.tsx:74`
  (`PriorPrs` is rendered whatever the state of the blast). A failed history never affects the blast part.
- **Re-index** appears only inside the incomplete-index mark (`degraded: true`) and when `repoId` is known. It
  has no completion event: the hook takes the `lastIndexedSha|updatedAt` stamp as a baseline and
  re-reads the blast when it changes.
- **Views are local state.** Tree and Graph (`useState`) read the same loaded answer, so switching sends no
  request; caller links point to `/blob/<indexed_sha ?? headSha>/<file>#L<line>`:
  `client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/BlastRadiusCard/helpers.ts:48`
  (`linkSha`).
- **Test harness.** `client/src/test/render.tsx:15` lists message namespaces explicitly and `blast` is one
  of them; a `mockApi` route that is not listed answers 404, so a card test needs `GET /pulls/p1/history`
  or the Prior PRs section shows its "unavailable" text.

## PR Brief and the Files changed deep link

The top block of the Overview tab. The server side (inputs, limits, staleness, errors):
[`../../server/docs/pr-brief.md`](../../server/docs/pr-brief.md). Paths below are shortened: `OV/` =
`client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/`, `PG/` =
`client/src/app/repos/[repoId]/pulls/[number]/`.

| Hook | Request | Key | Enabled when | Notes |
|---|---|---|---|---|
| `usePrBrief(prId, prUpdatedAt)` | `GET /pulls/:id/brief` | `['pr-brief', prId]` | `prId != null && prUpdatedAt > 0` | `staleTime: 0`, no toast (`meta.silent`); the block shows the failure with Retry. `client/src/lib/hooks/brief.ts:25` |
| `useGeneratePrBrief(prId)` | `POST /pulls/:id/brief` | mutation key `['generate-brief', prId]` | only when `generate()` is called | `generate()` does nothing while one is pending. `client/src/lib/hooks/brief.ts:51` |

- **The Overview tab calls both hooks itself**, unlike the intent: `OV/OverviewTab.tsx:56` (`usePrBrief`),
  `OV/OverviewTab.tsx:57` (`useGeneratePrBrief`). The read starts once the PR detail has data
  (`prUpdatedAt > 0`) and is repeated, with the previous answer on screen, after every later refresh of the PR
  detail, which is when the server may have learned of a new head SHA:
  `client/src/lib/hooks/brief.ts:36` (`useEffect`). Nothing computes a brief by itself; only a click on
  Generate or Refresh sends the POST.
- **A successful POST** cancels a running GET and writes the response into `['pr-brief', prId]`:
  `client/src/lib/hooks/brief.ts:57` (`onSuccess`). The pending state and the error are read from the
  mutation cache, so they survive a tab switch. A failed POST leaves the cached brief untouched.
- **What the block shows.** `OV/OverviewTab.tsx:76` (`phase`): a brief gives the banner; a read that answered
  `brief: null` gives "No brief yet" with a Generate button; a failed read gives the error with Retry
  (refetch); until the read answers there is a skeleton and **no** Generate button:
  `OV/_components/BriefStatus/BriefStatus.tsx:20` (`BriefStatus`). Risk areas and Review focus are filled from
  the brief and show skeletons while a generation is pending.
- **Banner sources.** One banner, two sources:
  - from the brief response: the summary, the cost line, and the "Outdated" mark when `stale` is true
    (`OV/_components/BriefBanner/BriefBanner.tsx:58`); the cost line is `formatBriefCost`
    (`OV/helpers.ts:21`): tokens are always in thousands with one decimal and a lower-case `k`
    (900 → `0.9k`, shown as `<in>k→<out>k`), money goes through `formatUsd`, and the line is the tokens alone
    when `cost_usd` is null (`$<usd> · <in>k→<out>k` otherwise); cases in `OV/helpers.test.ts:11`;
  - from the reviews query (`usePrReviews`, already on the page): the verdict, findings count, blockers and
    score of the **newest review** of kind `review`. Blockers are the matching run's server-side `blockers`,
    and only when that is missing the count of CRITICAL findings not dismissed. Without a review the banner
    shows the summary only: `PG/review-summary.ts:11` (`newestReview`), `PG/review-summary.ts:32`
    (`reviewBannerFacts`), `OV/OverviewTab.tsx:62`.
- **Missing inputs** (`meta.missing_inputs`) show in a notice under the banner, not while a generation is
  pending. Each entry is mapped to a message by `describeMissing`; an entry outside the vocabulary is shown as
  it came: `OV/OverviewTab.tsx:108`, `OV/helpers.ts:67` (`describeMissing`).
- **Failed generation.** `generationNoticeOf` maps the error: `config_error` with a provider gives a link to
  Settings (`/settings/api-keys`), `brief_generation_failed` gives a message per cause with Retry,
  `brief_in_progress`, `rate_limited` and `validation_error` (no changed files) give their own text:
  `OV/helpers.ts:123` (`generationNoticeOf`).
- All model- and PR-derived text is rendered as React text, never as HTML.

### The deep link `?tab=diff&file=&line=`

A click on a risk file reference or a review-focus item opens Files changed on that file and line.

1. `OverviewTab` checks the path against the PR's own file paths, by exact match. A file that is not in the
   diff (a blast-only file) does not navigate; the block shows the status "File not in this PR's diff" instead (`client/messages/en/brief.json:86`):
   `OV/OverviewTab.tsx:70` (`open`), `OV/helpers.ts:167` (`navTargetOf`).
2. The page's `openFile` sets `tab=diff`, `file` and `line` (the `line` parameter is removed when the line is
   `null`) and **pushes** a history entry, so Back returns to the Overview. The other URL changes of the page
   use `replace`: `PG/page.tsx:106` (`openFile`).
3. The page reads `file` as a string and `line` only when it is a positive integer, and hands
   `{ file, line }` to `DiffTab` as `target`: `PG/page.tsx:100` (`targetFile`, `diffTarget`).
4. A header tab change removes `file` and `line`, so coming back by tab does not jump again:
   `PG/page.tsx:93` (`setTab`).
5. `useDiffJump` opens the file card, and its group when the grouping is on (`core` if the file has no role),
   then scrolls to the line (or to the card) under the sticky headers with a 56 px margin. It runs once per
   file and line value, waits while the grouping is still pending, and does nothing, without an error, for a
   path that is not a PR file: `PG/_components/DiffTab/hooks/useDiffJump.ts:41` (effect),
   `PG/_components/DiffTab/constants.ts:15` (`JUMP_SCROLL_MARGIN`).
6. **The highlight** is derived by `DiffTab` from the same URL value, so it stays while the URL holds it. A
   line is marked only if it is a rendered new-side line of the file's patch (added or context row);
   otherwise the card is only opened: `PG/_components/DiffTab/DiffTab.tsx:61` (`lineRendered`, `highlight`),
   `client/src/components/diff-viewer/helpers.ts:41` (`hasNewSideLine`). `FileCard` passes it to the matching
   `CodeLine`, which gets `data-highlighted` and `data-new-line`, and a removed row is never marked:
   `client/src/components/diff-viewer/FileCard/FileCard.tsx:130`,
   `client/src/components/diff-viewer/CodeLine/CodeLine.tsx:54`.

jsdom has no layout, so the real scroll is checked in a browser; the tests only simulate it.

## Live progress: SSE only where a log is shown

`useRunEvents(runIds)` opens one `EventSource` per run, accumulates `RunEvent`s, and sets
`running = false` when every stream has closed: `client/src/lib/hooks/reviews.ts:205` (`useRunEvents`).

- It listens to both the default message and the named `info | tool | result | error` events.
- An `error` event raises a toast, since agent failures never surface as a query error:
  `client/src/lib/hooks/reviews.ts:226` (`notify.error`).
- Only two components use it: `RunStatus` (Live review box) and `RunTraceDrawer`.
  `client/src/app/repos/[repoId]/pulls/[number]/_components/RunStatus/RunStatus.tsx:21` (`useRunEvents`),
  `client/src/components/run-trace-drawer/RunTraceDrawer.tsx:49`. `RunTraceDrawer` (with its `run-log`
  helpers) is shared with the multi-agent results page, so it lives in `src/components/`, not under this route.

When the streams close, `RunStatus` calls `onDone` once
(`client/src/app/repos/[repoId]/pulls/[number]/_components/RunStatus/RunStatus.tsx:22`, `wasRunning`).
The page then runs `refreshAfterRun`: it invalidates active runs, run history, the file grouping and
the stored intent (a run may have computed or refreshed it) and refetches reviews:
`client/src/app/repos/[repoId]/pulls/[number]/page.tsx:71` (`refreshAfterRun`). That refetch is what
makes a new review accordion appear.

`RunStatus` is rendered on the Agent runs tab, so its `onDone` fires only while that tab is open.
For the other tabs the page passes the same function to `useOnRunSettled`, which calls it when a run
id leaves the polled active list: `client/src/lib/hooks/reviews.ts:76` (`useOnRunSettled`),
`client/src/app/repos/[repoId]/pulls/[number]/page.tsx:82` (`useOnRunSettled`).

## Starting a run

`useRunReview` posts `{ agentId }`, `{ all: true }` or `{ agentIds }`. On success it invalidates `reviews`
immediately, before any run has finished, so this refetch usually returns nothing new:
`client/src/lib/hooks/reviews.ts:156` (`useRunReview`). The header's `onRunsStarted` invalidates
the active-runs query, which is what brings in the new `liveRunIds`:
`client/src/app/repos/[repoId]/pulls/[number]/page.tsx:178` (`onRunsStarted`).

The header's control is `RunAgentsPicker` (a popover with one checkbox per agent, the enabled ones
preselected): exactly one chosen agent posts `{ agentId }` and stays on the page as above; two or more
post `{ agentIds }` and navigate to `/multi-agent-review/<multi_run_id>` instead, where the live view is the
results page ([multi-agent-review-pages.md](multi-agent-review-pages.md)):
`client/src/app/repos/[repoId]/pulls/[number]/_components/RunAgentsPicker/RunAgentsPicker.tsx:55` (`start`).

## Component chain on the Agent runs tab

```text
page.tsx
└─ FindingsTab            live box (RunStatus) · Timeline (RunHistory) · Review runs list
   └─ ReviewRunAccordion  one per review, newest first; first one open
      ├─ VerdictBanner    verdict, summary, score, cost from the matching run
      └─ FindingsPanel    SeverityCounters + hide-low toggle + FindingCard list
```

- `FindingsTab` renders one accordion per **review**, not per run. It finds the run behind each
  review by `review.run_id` to get cost and tokens: `client/src/app/repos/[repoId]/pulls/[number]/_components/FindingsTab/FindingsTab.tsx:167` (`run`).
  A review with no `run_id` (the seed) has no cost line.
- Clicking an agent in the Timeline sets `{ runId, n }`, and the matching accordion opens and
  scrolls into view. The nonce makes a second click on the same run work:
  `client/src/app/repos/[repoId]/pulls/[number]/_components/FindingsTab/FindingsTab.tsx:69` (`target`).
- The accordion's blocker count is the matching run's server-side `blockers`:
  `client/src/app/repos/[repoId]/pulls/[number]/_components/ReviewRunAccordion/ReviewRunAccordion.tsx:54` (`blockers`).
  Only when that value is missing does the client count CRITICAL, not dismissed findings:
  `client/src/app/repos/[repoId]/pulls/[number]/review-summary.ts:4` (`countBlockers`), which the brief banner also
  uses through `reviewBannerFacts` (`:32`).
  The fallback can differ from `agent_runs.blockers`, which uses the agent's `ci_fail_on`.

## Filters inside one run

`FindingsPanel` holds `hideLow`, `severity` and `focusIdx` per run:
`client/src/app/repos/[repoId]/pulls/[number]/_components/FindingsPanel/FindingsPanel.tsx:30` (`hideLow`).

1. `visibleFindings` drops confidence below `LOW_CONFIDENCE_THRESHOLD = 0.65` when `hideLow` is
   on, then sorts by severity: `client/src/app/repos/[repoId]/pulls/[number]/_components/FindingsPanel/helpers.ts:7` (`visibleFindings`).
2. `countBySeverity` counts that list, so a counter equals the cards shown when it is clicked.
   Unknown levels such as a legacy `INFO` are ignored:
   `client/src/lib/severity.ts:17` (`countBySeverity`). The file badges on Files changed use the
   same function.
3. `filterBySeverity` applies the active level; clicking the active counter clears it:
   `client/src/app/repos/[repoId]/pulls/[number]/_components/FindingsPanel/FindingsPanel.tsx:40` (`toggleSeverity`).
4. The list container is keyed by `` `${severity ?? "all"}:${hideLow}` ``, so cards remount and the first card
   opens again after any filter change: `client/src/app/repos/[repoId]/pulls/[number]/_components/FindingsPanel/FindingsPanel.tsx:81` (`key`).

Keyboard: `j`/`k` move focus, `a`/`d` accept or dismiss the focused card, ignored inside inputs:
`client/src/app/repos/[repoId]/pulls/[number]/_components/FindingsPanel/FindingsPanel.tsx:57` (`handler`).

## Files changed (Smart Diff)

Paths in this section are shortened: `DT/` =
`client/src/app/repos/[repoId]/pulls/[number]/_components/DiffTab/`, `DV/` =
`client/src/components/diff-viewer/`. What the tab should look like and why:
[`../specs/m3-smart-diff.md`](../specs/m3-smart-diff.md).

### Data

```mermaid
flowchart TD
  PAGE["page: tab=diff"] -->|"prId, pr.files"| DT["DiffTab"]
  DT -->|"usePrComments"| COM["GET /pulls/:id/comments  ['pr-comments', prId]"]
  DT -->|"usePrReviews"| REV["GET /pulls/:id/reviews  ['reviews', prId]"]
  DT -->|"useSmartDiff(prId, filesKey)"| SD["GET /pulls/:id/smart-diff  ['smart-diff', prId, filesKey]"]
  REV -->|"latestFindings, on PR files"| ITEMS["items"]
  REV -->|"latestFindings, on other files"| ORPH["orphans"]
  ORPH -->|"block at the end of the tab"| OUT["OutsideFindings"]
  SD -->|"groupFiles"| GR["SmartGroup per role"]
  ITEMS -->|"counter per group"| GR
  GR -->|"files of the group"| DV["DiffViewer"]
  DT -->|"Original order or grouping failed: all files"| DV
  DT -->|"openState: which file cards are open"| DV
  ITEMS -->|"cards, markers, dots, severity badges"| DV
  COM -->|"comment threads"| DV
```

- **Grouping query.** `filesKey` is the PR's file paths joined by newlines, so a new set of files
  reads the grouping again. The same PR's previous groups stay as placeholder data meanwhile;
  another PR's never do: `client/src/lib/hooks/reviews.ts:65` (`useSmartDiff`), `DT/DiffTab.tsx:44`
  (`useSmartDiff`).
- **Only group membership comes from it.** The files themselves (with patches) are `pr.files`;
  inside a group they follow the response order, and a file the response does not list goes to
  `core`: `DT/helpers.ts:31` (`groupFiles`). The client does not read `finding_lines`.
- **Findings come from the reviews query.** `latestFindings` takes `kind: "review"` records, one
  newest per `agent_id`, reviews without an agent forming one group: `DT/helpers.ts:11`
  (`latestReviews`). It is the server's rule, tested against the same table
  (`server/test/fixtures/latest-review-cases.ts`). The tab splits them by path: `items` are on PR
  files, `orphans` are on other files: `DT/DiffTab.tsx:50` (`items`), `DT/DiffTab.tsx:51`
  (`orphans`).

### What is on screen

| Case | Result | Where |
|---|---|---|
| Smart order, no grouping data, query pending | skeleton, no file list | `DT/DiffTab.tsx:107` (`isGrouping`) |
| Smart order, no grouping data, query not pending (it failed) | error note, Retry, flat list | `DT/DiffTab.tsx:108` (`groupingFailed`) |
| Smart order with data | one `SmartGroup` per group of the response | `DT/DiffTab.tsx:106` (`groups`) |
| Original order | flat list in `pr.files` order | `DT/DiffTab.tsx:200` (`DiffViewer`) |
| Reviews loaded and none is a `review` | "No review has been run yet." | `DT/DiffTab.tsx:56` (`noReview`) |
| There are findings on files not in the PR, in any case above | block "Findings on files not in this diff" at the end of the tab | `DT/DiffTab.tsx:207` (`OutsideFindings`) |

- A failed read with data already cached keeps the groups. After a change of the file set the new
  key has no data of its own, so a failure there drops the previous groups.
- Retry (`refetch`) puts a query without data back to pending. After a failed first read that shows
  the skeleton; after a failed read for a changed file set the placeholder, that is the previous
  groups, applies again.
- The grouping query uses the default query options, so a network or 5xx failure also raises the
  global toast: `client/src/lib/providers.tsx:34` (`queryCache`).
- Roles `docs` and `boilerplate` start collapsed (`DT/constants.ts:12`, `COLLAPSED_ROLES`), unless
  one of the group's files has a finding that is not dismissed: `DT/helpers.ts:49`
  (`groupOpensByDefault`). The groups the user has set are state held for `DiffTab`, so they survive
  an order switch: `DT/hooks/useDiffOpenState.ts:10` (`openRoles`). Order, group state, file state
  and visibility reset when the tab is left, since the page renders `DiffTab` only for `tab=diff`:
  `client/src/app/repos/[repoId]/pulls/[number]/page.tsx:184` (`tab`).
- A collapsed group does not render its files (`DT/_components/SmartGroup/SmartGroup.tsx:62`,
  `open`), and the two orders are different trees. File cards keep their open state through both,
  because `DiffTab` holds it (see below). A comment draft is still lost: it is local state of the
  composer inside the open card (`DV/CodeLine/CodeLine.tsx:33`, `composing`;
  `DV/InlineComposer/InlineComposer.tsx:26`, `text`).
- The header counter is the number of the group's files with a finding that is not dismissed:
  `DT/helpers.ts:44` (`countFilesWithFindings`). Names, explanations and colours:
  `DT/constants.ts:4` (`ROLE_META`).

### Which groups and file cards are open

- The file default is one function, `opensByDefault`: open when the file has a finding that is not
  dismissed, otherwise open up to `AUTO_EXPAND_MAX_LINES` (200) changed lines and collapsed above
  it: `DV/open-state.ts:15` (`opensByDefault`), `DV/findings.ts:17` (`hasOpenFinding`),
  `DV/constants.ts:4` (`AUTO_EXPAND_MAX_LINES`).
- `DiffViewer` takes an optional `openState` (`DiffOpenApi`: `isOpen`, `onToggle`) and passes it to
  each card; without it a `FileCard` keeps its own state, which reads the findings only at mount:
  `DV/DiffViewer/DiffViewer.tsx:40` (`openState`), `DV/FileCard/FileCard.tsx:57` (`ownOpen`).
- `DiffTab` controls its cards through `useDiffOpenState`. The hook stores only what has been set,
  the groups by role and the files in a `Map` by path, and derives the rest from the current
  findings on every render, so findings that arrive later open their untouched file and group:
  `DT/hooks/useDiffOpenState.ts:14` (`isFileOpen`), `DT/hooks/useDiffOpenState.ts:15`
  (`isGroupOpen`). The same `openState` goes to the groups and to the flat list:
  `DT/DiffTab.tsx:100` (`openState`).
- Accept or Dismiss on a card first pins its file open, and its group when the grouping lists the
  file; a value that is already set stays: `DT/DiffTab.tsx:93` (`pin`),
  `DT/hooks/useDiffOpenState.ts:28` (`pin`), `DT/helpers.ts:58` (`roleOfPath`).
- The group header's second button collapses all files of the group if any of them is open,
  otherwise expands all, and in both cases opens the group: `DT/DiffTab.tsx:179` (`allFiles`). It
  sits next to the group toggle, not inside it, and an empty group has none:
  `DT/_components/SmartGroup/SmartGroup.tsx:50` (`allFiles`).

### Findings inside the diff

`DiffViewer` takes findings through `DiffFindingsApi` (items, `showCards`, a `renderCard` slot,
filled with `FindingCard`): `DV/findings.ts:9` (`DiffFindingsApi`), `DT/DiffTab.tsx:83`
(`findings`).

- A line shows the findings keyed `RIGHT:start_line`: `DV/findings.ts:22` (`findingsForLine`). The
  left bar and the label take the most severe finding that is not dismissed
  (`DV/findings.ts:35`, `topSeverity`; `DV/CodeLine/CodeLine.tsx:46`, `severity`).
- Findings whose `RIGHT:start_line` is not drawn (no patch, a line outside the hunks, or a number
  only on the removed side) form the out-of-patch block of the open file card, titled "Findings
  outside this diff": `DV/findings.ts:29` (`findingsOutsidePatch`), `DV/FileCard/FileCard.tsx:131`
  (`OutsideFindings`).
- The same component draws the block for `orphans`, "Findings on files not in this diff":
  `DT/DiffTab.tsx:207` (`OutsideFindings`). It renders nothing for an empty list; with `showCards`
  off it keeps the title and replaces the cards with "N finding(s) hidden":
  `DV/OutsideFindings/OutsideFindings.tsx:21` (`items`),
  `DV/OutsideFindings/OutsideFindings.tsx:25` (`showCards`).
- The red dot by a file path means a finding that is not dismissed:
  `DV/FileCard/FileCard.tsx:74` (`hasFindings`).
- On the right of the file row, before the line counts, `SeverityCounts` draws one icon and number
  per severity with a finding that is not dismissed. It is part of the header, so it shows for a
  collapsed card and does not depend on `showCards`: `DV/FileCard/FileCard.tsx:98`
  (`SeverityCounts`), `DV/SeverityCounts/SeverityCounts.tsx:15` (`counts`).

### One visibility button

State `visibility` is `null` until the first click (cards shown, GitHub comments hidden); a click
then shows or hides both: `DT/DiffTab.tsx:59` (`visibility`). The label and N are in the
[spec](../specs/m3-smart-diff.md); N is `toggleCount`, GitHub comments plus `items` and `orphans`
(`DT/DiffTab.tsx:63`). The button changes only `visibility`, not what is open.

### Sticky group headers

`PrDetailHeader` is itself sticky and its height varies, so it publishes its rendered height as the
CSS variable `--pr-header-height` on its parent element and removes it on unmount:
`client/src/app/repos/[repoId]/pulls/[number]/_components/PrDetailHeader/usePublishHeight.ts:10`
(`usePublishHeight`). Group headers use it as their `top`, with a lower `zIndex` than the PR header:
`DT/styles.ts:29` (`header`). jsdom has no layout, so check changes here in a browser.

## Mutations and what they refresh

| Hook | Request | Invalidates |
|---|---|---|
| `useFindingAction` | `POST /findings/:id/accept` or `/dismiss` | `['reviews', prId]`, `['smart-diff', prId]` (only when `prId` is passed) |
| `useCreatePrComment` | `POST /pulls/:id/comments` | `['pr-comments', prId]` |
| `useDeleteReview` | `DELETE /reviews/:id` | `['reviews', prId]` |
| `useDeleteRun` | `DELETE /runs/:id` | `['pr-runs', prId]`, `['reviews', prId]` |
| `useCancelRun` | `POST /runs/:id/cancel` | nothing; the closing stream triggers `onRunDone` |
| `useRecomputeIntent` | `POST /pulls/:id/intent/recompute` | nothing; writes the answer into `['pr-intent', prId]` |

A failed mutation also raises the global toast (`client/src/lib/providers.tsx:42`, `onError`), so a
failed recompute shows both the toast and the card's message.

Source: `client/src/lib/hooks/reviews.ts:168` (`useFindingAction`),
`client/src/lib/hooks/reviews.ts:89` (`useDeleteRun`),
`client/src/lib/hooks/reviews.ts:137` (`useCreatePrComment`).

## Pitfalls

- None of these mutations invalidates the PR list query, so the list's SCORE, COST and FINDINGS
  update only on its 60 s refetch.
- Do not add a severity level in one place only: `SEVERITY_LEVELS` is derived from
  `SEVERITY_RANK`, which has a compile-time exhaustiveness check against `Severity`:
  `client/src/lib/severity.ts:9` (`SEVERITY_RANK`).
