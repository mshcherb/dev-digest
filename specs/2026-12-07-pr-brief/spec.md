# Spec: PR Why + Risk Brief
Spec ID: SPEC-02
Status: approved
Supersedes: None (no earlier spec covers the PR Brief; `PrBrief` in `vendor/shared/contracts/brief.ts`, the
`pr_brief` table and the `block.*` strings in `client/messages/en/brief.json` are unused placeholders, not a spec).
Date: 2026-12-07
Package(s): server, client

## Problem and user

The user (single-user, local studio) reviews a pull request they have not seen before. DevDigest already computes
facts about the PR in separate places: the Intent (why and scope), the Blast radius (which callers, endpoints and
crons depend on the changed symbols), the Smart Diff roles of the changed files, the PR description and the
linked issue, and the project documents attached to agents through Project Context. Nothing tells the reviewer
in one place what the PR does, what is risky in it, and where to start reading.

The user wants to:
- open the Overview tab and get one PR Brief: a short summary of what the PR does and why, the risk areas (each
  tied to a file), and a "read these first" list of `file:line — reason` items in a recommended reading order,
  next to the existing Intent and Blast radius cards;
- see plainly which facts were missing when the brief was written;
- click a reference and land on that file and line in Files changed;
- reload the page and see the same brief at once, without paying for a new model call, and regenerate it on
  request.

## Goals / Non-goals

Definitions used below
- **Brief inputs**: the facts the server collects for one generation (see Inputs and provenance): PR title and
  description, the stored intent, the blast radius summary and its file list, the diff stats per changed file with
  their Smart Diff role, the linked issue, and the attached specs.
- **Brief answer**: what the model returns: `summary`, `risks[]`, `review_focus[]`.
- **PR file**: a path in the PR's stored changed-file list at the head SHA used for the generation.
- **Blast file**: a path that appears in the blast radius of that generation as a changed-symbol file or a
  caller file.
- **Hunk line** of a PR file: a line number on the new side of the file that lies inside one of the hunks of the
  file's stored patch (added or context line).
- **Input budget**: 8 000 input tokens per generation for the whole request (system and user messages), counted
  with the server tokenizer (cl100k, `length / 4` fallback) before the call. **Output budget**: 1 500 tokens.
- **Section caps** (tokens): system prompt ≤ 1 000; PR title and description ≤ 1 500; linked issue ≤ 1 000;
  intent ≤ 600; blast summary and file list ≤ 1 000; diff stats ≤ 1 500; attached specs ≤ 2 400. The caps add up
  to 9 000, so the caps alone do not guarantee the budget.
- **Fitting the input** (two stages):
  1. *Cap stage*: each section longer than its cap is truncated to its cap at a line boundary and ends with the
     marker `[truncated]`; the section is recorded as cut. Attached specs are capped by leaving out whole
     documents, last first, never by truncating a document. The system prompt is never cut (it is fixed text
     within its cap).
  2. *Budget stage*: only if the total is still over 8 000 tokens, apply these steps in order, each only as far as
     needed, until the total fits: (1) leave out spec documents whole, last first, down to none; (2) shorten the
     linked issue body, down to the issue title only; (3) shorten the PR description, down to the PR title only;
     (4) remove blast caller files, lowest rank first, down to the blast summary and the changed-symbol files;
     (5) replace the per-file stats with file counts per Smart Diff role. Each applied step is recorded as a cut
     of its section. At these floors the input fits the budget, because the floors of all sections add up to
     less than 8 000 tokens.
- **Generation attempt count** (`meta.attempts`): the number of HTTP requests sent to the provider for one
  generation, transport retries included.
- **Newest review**: the newest stored review of kind `review` for the PR, the same basis as the PR list SCORE.
- **Error codes of this feature**: `config_error` (existing, 500) for a missing provider key, with the provider
  named in the message; `brief_generation_failed` (new, 502) with `cause` one of `timeout`, `provider_error`,
  `invalid_answer`; `brief_in_progress` (new, 409); `validation_error` (existing, 422) for a PR with no changed
  files and for a malformed id; `not_found` (404); `rate_limited` (429).

Goals
- A PR Brief block on the Overview tab with a Generate brief button while no brief exists.
- Exactly one model call per generation, over pre-computed facts only; diff hunk bodies never reach the model.
- Every file and line the brief shows is grounded: in the PR or in the blast radius, never invented.
- The brief is cached per PR together with the head SHA it was made for; reopening reads the cache; a newer head
  SHA marks it Outdated; the refresh button regenerates.
- Review focus and risk references open Files changed at that file, scrolled to and highlighting the line.
- The model comes from the Settings item Risk Brief (`risk_brief`), not from code.
- Verdict and PR score of the newest review on top of the brief, with the brief call's cost and tokens.

Non-goals
- No Prior PRs / `history` inside the brief, and no Prior PRs accordion in the brief (the Blast radius card
  already shows Prior PRs).
- No computing of intent, blast radius or Smart Diff by the brief: it reads what exists, and no second model
  call is made for them.
- No automatic regeneration on new commits; only the Outdated label and the refresh button.
- No run trace for the brief (it is not a review run); observability is the API log line and the stored `meta`.
- No MCP tool for the brief.
- No per-brief attachment list for specs; the brief uses the documents already attached to agents.
- Process requirements of the homework (P1-7 spec and plan in the PR, P1-8 PR with demo video, P2-1 to P2-3,
  P3-7 retro and cost report) are not system behaviour and get no criterion here.

## User stories

Note: the spec is a draft, so the criteria were renumbered once after the cross-validation round
(`docs/homework/hw5/evidence/8/spec-cross-validation.md`); ids are fixed from this version on.

- US-1: As a reviewer, I want to generate a brief for a PR that has none, so that I get an orientation before
  reading the diff. (AC-01, AC-02, AC-03, AC-04, AC-05, AC-25, AC-80)
- US-2: As a reviewer, I want to read a summary, the risk areas and the review focus next to the Intent and Blast
  radius, so that I know what the PR does, what can break and where to start. (AC-05 – AC-13, AC-20, AC-21)
- US-3: As a reviewer, I want every file and line in the brief to be real, so that I can trust it without
  checking each path. (AC-54 – AC-63)
- US-4: As a reviewer, I want to click a review focus item or a risk and land on that file and line in Files
  changed, so that I read the right code first. (AC-64 – AC-74)
- US-5: As a reviewer, I want the brief to come back instantly after a reload, to be marked when new commits
  arrived, and to regenerate it on request. (AC-22, AC-23, AC-24, AC-28, AC-29, AC-32, AC-33, AC-34)
- US-6: As a reviewer, I want the brief to say plainly which facts were missing or cut, so that I know how much
  to trust it. (AC-18, AC-19, AC-38 – AC-53, NFR-09)
- US-7: As a reviewer, I want a failed generation to explain why and to keep my previous brief. (AC-75 – AC-88,
  NFR-08)
- US-8: As the user paying for model calls, I want to see what one brief cost and which model wrote it, and to
  choose the model in Settings. (AC-15, AC-16, AC-30, AC-35, AC-36, NFR-01 – NFR-04)
- US-9: As a reviewer, I want to see the verdict and score of the latest review above the brief. (AC-14, AC-17)

## Acceptance criteria (EARS)

Overview: brief block

- AC-01: WHILE the PR's stored brief has been loaded and is absent, the system shall show on the Overview tab a
  "PR Brief" section with a "No brief yet" empty state and a "Generate brief" button, above the Intent and Blast
  radius cards.
  Verify: browser — Overview of a PR with no stored brief.
- AC-02: WHILE the PR's stored brief is still loading, the system shall show a skeleton in the PR Brief section and
  shall not show the "Generate brief" button.
  Verify: component — held GET request: skeleton present, no Generate button at any moment before it resolves.
- AC-03: WHEN the user clicks "Generate brief" or the refresh button, the system shall send exactly one generation
  request and show a skeleton in place of the brief's own parts (banner summary, Risk areas, Review focus) until
  the request settles, leaving the Intent and Blast radius cards as they are.
  Verify: browser — skeleton during a held request; Intent and Blast cards unchanged; component — one request.
- AC-04: WHILE a generation request is pending, the system shall disable the "Generate brief" and refresh
  buttons.
  Verify: component — both buttons disabled during a held request.
- AC-05: WHEN a generation succeeds, the system shall show, without a page reload: a banner with the brief's
  summary; the Intent card with a "Risk areas" section under In scope / Out of scope; the Blast radius card; and a
  full-width "Review focus — read these first" card.
  Verify: browser — layout after a stubbed generation.
- AC-06: The system shall show on the Review focus card a counter equal to the number of review focus items shown.
  Verify: component — counter equals item count.
- AC-07: The system shall show each risk with an icon coloured by its severity (high, medium, low, three distinct
  colours from the design system), its title, and its first file reference in monospace.
  Verify: component — one risk per severity.
- AC-08: The system shall show each review focus item as `file:line — reason`, or `file — reason` when the item
  has no line (AC-56, AC-57), in the stored order.
  Verify: component — focus items with and without a line keep the stored order.
- AC-09: WHEN the user activates a collapsed risk's expand control, the system shall show the risk's explanation
  and all its file references below the risk row.
  Verify: component — explanation text present after expand.
- AC-10: WHEN the user activates an expanded risk's expand control, the system shall hide its explanation and
  references.
  Verify: component — explanation absent after the second activation.
- AC-11: WHILE the Intent card is empty, computing or in its error state, the system shall still show the brief's
  Risk areas section inside that card.
  Verify: component — Intent card in each of its states with a stored brief that has risks.
- AC-12: WHILE the shown brief has no risks, the system shall show "No notable risks flagged." in Risk areas.
  Verify: component — brief with no risks.
- AC-13: WHILE the shown brief has no review focus items, the system shall show a "no review focus items" message
  in the Review focus card instead of an empty list.
  Verify: component — brief with no focus items.
- AC-14: WHERE the PR has at least one review, the system shall show in the brief banner the newest review's
  verdict, findings count, blockers and PR score.
  Verify: browser — banner on a PR with a review; component — values of the newest review.
- AC-15: The system shall show in the brief banner the brief's summary, the refresh button (↻) at the right, and
  the brief call's cost and tokens as `$<usd> · <in>k→<out>k`.
  Verify: component — banner content for a stored brief with known cost.
- AC-16: IF the stored cost of the brief call is unknown (null), THEN the system shall show the tokens only in
  the cost line.
  Verify: component — null cost.
- AC-17: WHILE the PR has no review, the system shall show the brief banner without verdict, counts or score.
  Verify: component — banner with no review.
- AC-18: WHEN a brief was generated with any input missing, degraded or cut, the system shall show in the brief a
  "Missing data" notice that names each such input and its reason: intent not available; intent outdated; blast
  radius unavailable or partial (with its degraded reason); no linked issue referenced; linked issue unavailable;
  no description; no attached specs; specs unavailable because the repository has no local clone; spec document
  skipped (path and reason); section cut to fit its cap or the budget (section name).
  Verify: integration — stored `meta.missing_inputs` for a PR with no intent, no blast index and no clone;
  browser — notice text on that PR.
- AC-19: WHEN an input is missing, degraded or cut, the system shall state that in the model input as a trusted
  line ("not available: …" or "cut: …"), so that the model is told which facts it does not have.
  Verify: unit — assembled messages for a PR without intent and with a failed issue fetch hold both statements.
- AC-20: The system shall take every user-visible string of the brief (section titles, buttons, empty, loading,
  stale, missing-data, error and navigation messages) from the `brief` message namespace in
  `client/messages/en/`.
  Verify: unit — the brief components render no literal English text outside message lookups (component test
  with a stub message set).
- AC-21: The system shall make every risk row, risk expand control, risk file reference and review focus item a
  button reachable with Tab and activated with Enter or Space, shall expose each expand control's expanded or
  collapsed state to assistive technology, and shall give each risk's severity as text in its accessible name,
  not by colour alone.
  Verify: component — roles, `aria-expanded` and accessible names; keyboard activation with Enter and Space.

Server API, cache and staleness

- AC-22: WHEN the client requests `GET /pulls/:id/brief` for a PR with a stored brief, the system shall return
  that brief and a `stale` flag without any model call.
  Verify: integration — response for a PR with a stored brief; stubbed provider receives 0 calls.
- AC-23: WHEN the client requests `GET /pulls/:id/brief` for a PR without a stored brief, the system shall return
  `brief: null` and `stale: false`.
  Verify: integration — response for a PR without a stored brief.
- AC-24: IF the stored brief of a PR does not parse against the `PrBrief` contract, THEN `GET /pulls/:id/brief`
  shall return `brief: null` and the system shall write a log line naming the PR id and the parse failure,
  without any stored text.
  Verify: integration — corrupt `pr_brief.json` row: response `brief: null`; captured log line holds the PR id and
  no stored text.
- AC-25: WHEN the client requests `POST /pulls/:id/brief`, the system shall collect the brief inputs and make
  exactly one model call with the model of AC-35 or AC-36.
  Verify: integration — transport-level request count is 1 for a successful generation.
- AC-26: WHEN the model answer is received, the system shall validate it against the brief answer schema
  `{summary, risks[], review_focus[]}` and map the answer's flat `risks[]` into `PrBrief.risks.risks[]`.
  Verify: unit — a valid answer maps into a `PrBrief` whose `risks` is the `Risks` wrapper.
- AC-27: WHEN a validated answer has been grounded (AC-54 to AC-63), the system shall store it as the PR's only
  brief, replacing any earlier one, and return it with `stale: false`.
  Verify: integration — stored brief equals the response; a second generation replaces the first row.
- AC-28: WHEN the user reopens or reloads the Overview of a PR with a stored brief, the system shall show the
  stored brief without the Generate brief button and without a model call.
  Verify: browser — reload shows the brief; integration — 0 provider calls on GET.
- AC-29: WHEN the user clicks the refresh button and the generation succeeds, the system shall replace the shown
  brief with the new one.
  Verify: browser — summary changes after refresh with a stubbed answer.
- AC-30: WHEN a brief is stored, the system shall store with it: the head SHA of the PR state whose files were
  used, the generation time, provider, model, input and output tokens, cost in USD or null when unknown, the
  attempt count (HTTP requests sent to the provider, see Definitions), the list of missing, degraded or cut inputs
  with reasons, and the number of risks and review focus items dropped by grounding.
  Verify: integration — stored JSON holds every field; `attempts` equals the transport-level request count.
- AC-31: The system shall define the brief in both copies of `@devdigest/shared` (`contracts/brief.ts`) as
  `PrBrief` extended with `summary` (string, required), `review_focus` (list of `{file: string, line: integer or
  null, reason: string}`, required) and `meta` (the fields of AC-30); `risks` stays the existing `Risks` wrapper
  object (`{risks: Risk[]}`); `intent`, `blast` and `history` become optional and are left empty. The two copies
  shall be identical for these types.
  Verify: unit — both copies parse the same fixture; a `PrBrief` without `intent`, `blast` and `history` parses.
- AC-32: WHILE the PR's current head SHA differs from the head SHA stored with its brief, `GET /pulls/:id/brief`
  shall return `stale: true` without any model call.
  Verify: integration — change the PR's head SHA; GET returns `stale: true`; 0 provider calls.
- AC-33: WHILE the shown brief is stale, the Overview shall show the stored brief with an "Outdated" label and the
  refresh button, and shall not start a generation by itself.
  Verify: browser — label; component — no POST is sent while stale.
- AC-34: WHEN the PR detail data is refreshed on the PR page, the system shall read the brief's stale flag again.
  Verify: component — a PR detail refetch with a new head SHA triggers a new brief GET and shows "Outdated".
- AC-35: WHERE the workspace has a Risk Brief (`risk_brief`) setting, the system shall use its provider and model
  for the generation.
  Verify: integration — transport-level request carries the override model.
- AC-36: WHERE the workspace has no Risk Brief setting, the system shall use the registry default `openrouter` /
  `deepseek/deepseek-v4-flash`, and the Settings page shall show it as the Risk Brief default.
  Verify: integration — request carries the default model; browser — Settings default. Known effect: the
  existing assertion of the old default (`openai` / `gpt-4.1`) in `server/test/settings-models.it.test.ts:54`
  changes with this criterion.
- AC-37: WHEN a generation collects the PR's description, changed files and head SHA, the system shall take them
  from one consistent state of the PR, so that the stored head SHA is the SHA of the files that were used. The
  blast radius is read separately from the prebuilt index; a difference between the file list the blast answer
  was computed for and the one the brief used is accepted and not recorded, because grounding uses the blast
  answer that was actually read.
  Verify: integration — a pull-state reader double returns one fixed snapshot (head SHA S, files F) while the PR
  row is changed between reads; the stored head SHA is S and the stats and grounding use F only.

Inputs

- AC-38: WHEN a generation collects the intent, the system shall use the stored intent of the PR only and shall
  not start an intent computation.
  Verify: integration — PR without intent: transport-level request count is 1 in total (the brief call only).
- AC-39: WHILE the stored intent is stale, the system shall use it and record "intent outdated".
  Verify: integration — stale intent fixture; `missing_inputs` holds "intent outdated".
- AC-40: IF the PR has no stored intent, THEN the system shall record "intent not available" and continue.
  Verify: integration — `missing_inputs` holds "intent not available"; brief stored.
- AC-41: WHEN a generation collects the blast radius, the system shall use the blast summary, the changed-symbol
  files and the caller files from the prebuilt index, without a model call.
  Verify: integration — blast index fixture; assembled input holds the summary and files; 1 request in total.
- AC-42: IF the blast answer is degraded with data, THEN the system shall use it as it is and record it as partial
  with its degraded reason.
  Verify: integration — `index_partial` fixture.
- AC-43: IF the blast answer has no data, THEN the system shall record "blast radius unavailable" with its
  degraded reason and continue.
  Verify: integration — `no_data` fixture.
- AC-44: WHEN a generation collects the diff stats, the system shall send for each PR file its path, additions,
  deletions, Smart Diff role and, for a file with a patch, the new-side line ranges of its hunks taken from the
  `@@` headers (`start-end`; hunks with no new-side lines skipped; at most 20 ranges per file, then `+N more`),
  and no line of any hunk body. (Amended 2026-12-08 after the live check, finding F5: without ranges the model
  could not name a hunk line, so AC-55 dropped focus items on PR files.)
  Verify: unit — a fixture patch containing a sentinel string; the assembled messages do not contain it; a
  two-hunk patch renders both ranges; a pure-deletion hunk renders none.
- AC-45: WHEN a generation collects the PR text, the system shall send the PR title and description.
  Verify: unit — assembled messages hold both.
- AC-46: IF the PR description is empty, THEN the system shall record "no description".
  Verify: unit — `missing_inputs` for an empty description.
- AC-47: WHEN the PR description references an issue (the first `#N` reference, the same rule the PR detail view
  uses), the system shall fetch that issue's title and body from GitHub at generation time.
  Verify: integration — stubbed GitHub client returns an issue; the assembled input holds its title and body.
- AC-48: WHEN the PR description references no issue, the system shall record "no linked issue referenced".
  Verify: integration — description without `#N`.
- AC-49: IF the issue fetch fails or exceeds the limit of NFR-09, THEN the system shall record "linked issue
  unavailable" and continue the generation.
  Verify: integration — stubbed GitHub client throwing, and one that never answers (fake clock).
- AC-50: WHEN a generation collects specs, the system shall use the documents attached (directly or through
  linked, enabled skills) to every enabled agent of the workspace, for the PR's repository only, merged with the
  agents ordered by name (case-insensitive, then id), each agent's effective documents in their saved order, and
  each path kept only at its first position, read from the repository clone under the Project Context
  containment and size rules.
  Verify: integration — two enabled agents sharing one document, one disabled agent, one document of another
  repository; the assembled order follows agent names.
- AC-51: IF an attached document cannot be read (missing, unreadable, too large, refused), THEN the system shall
  leave it out and record its path and reason.
  Verify: integration — one deleted attached document.
- AC-52: IF the PR's repository has no local clone, or the clone cannot be read, THEN the system shall record
  "specs unavailable: repository not cloned" and continue without specs.
  Verify: integration — repository without a clone; `missing_inputs` holds the reason; brief stored.
- AC-53: WHEN the brief input is assembled, the system shall fit it with the cap stage and then, only if the total
  is still over 8 000 tokens, the budget stage (Definitions: "Fitting the input"), shall never cut the system
  prompt, and shall record each cut section in `meta` and in the generation log line.
  Verify: unit — one oversized fixture per section (cap stage: truncated at a line boundary, ends with
  `[truncated]`); a fixture whose capped total exceeds 8 000 (budget stage steps in order, each only as far as
  needed); the counted input is ≤ 8 000 tokens and the system prompt is unchanged.

Grounding of the answer

- AC-54: WHEN the model answer is received, the system shall keep a file reference only if its path is a PR file
  or a blast file of this generation, compared as exact repository-relative paths.
  Verify: unit — answer with an invented path, a PR path and a blast-only path.
- AC-55: WHEN a review focus item names a PR file that has a patch, the system shall keep the item only if its
  line is a hunk line of that file, and drop it when its line is null or not a hunk line.
  Verify: unit — items with a hunk line, a line outside every hunk, and a null line.
- AC-56: WHEN a review focus item names a PR file without a patch (binary or too large), the system shall keep the
  item and set its line to null.
  Verify: unit — item on a file without a patch.
- AC-57: WHEN a review focus item names a blast-only file, the system shall keep the item, with its line only if
  that line equals the line of a caller in that file in the blast answer, and with line null otherwise.
  Verify: unit — blast-only item with a caller line and with another line.
- AC-58: WHEN a risk is received, the system shall read each file reference as `path`, `path:line` or
  `path:start-end`, where a range navigates to its start line.
  Verify: unit — parsing of the three forms.
- AC-59: IF a risk reference's path fails AC-54, THEN the system shall remove that reference.
  Verify: unit — risk with one invented and one valid reference.
- AC-60: IF a risk reference to a PR file with a patch has a line that is not a hunk line or a range none of whose
  lines is a hunk line, or a risk reference to a blast-only file has a line that is not a caller line of that
  file, THEN the system shall keep the reference without its line part (a range with at least one hunk line is
  kept whole).
  Verify: unit — range with one hunk line kept whole; range with none reduced to the path; blast-only line rule.
- AC-61: IF no reference of a risk remains, THEN the system shall drop the risk.
  Verify: unit — risk whose only reference is invented.
- AC-62: WHEN more than 6 risks or more than 8 review focus items survive grounding, the system shall keep the
  first 6 risks and the first 8 items in the model's order and drop the rest.
  Verify: unit — answer with 9 risks and 12 items.
- AC-63: WHEN grounding drops risks or review focus items, the system shall record how many of each in `meta` and
  in the generation log line.
  Verify: integration — stored counts and log line for an answer with invented paths.

Navigation

- AC-64: WHEN the user clicks a review focus item whose file is in the PR's diff, the system shall add a browser
  history entry with `?tab=diff&file=<path>&line=<n>` (without `line` when the item has none) and open Files
  changed.
  Verify: browser — URL holds the params; Files changed is active.
- AC-65: WHEN Files changed opens with `file` and `line` in the URL and the file is rendered, the system shall open
  the file's Smart Diff group and file card, scroll the line into view below the sticky PR header, and highlight
  that line.
  Verify: browser — after the click the line is visible below the header and highlighted.
- AC-66: WHILE the Smart Diff grouping is still loading, the system shall hold the jump of AC-65 and perform it
  once the target file is rendered.
  Verify: component — held smart-diff request; the jump happens after it resolves.
- AC-67: WHILE Original order is selected or the Smart Diff grouping has failed, the system shall perform the jump
  of AC-65 in the flat file list.
  Verify: component — original order and a failed grouping request.
- AC-68: WHILE the URL holds `file` and `line` on the Files changed tab, the system shall keep that line
  highlighted.
  Verify: browser — highlight persists after scrolling away and back.
- AC-69: WHEN the user goes Back after a jump, the system shall show the Overview tab.
  Verify: browser — Back shows Overview.
- AC-70: WHEN the user clicks a risk's title or one of its file references, the system shall navigate as in AC-64
  to the referenced file (the first reference for the title), with its line when the reference has one.
  Verify: browser — click a risk with a line and one without.
- AC-71: IF the user clicks a review focus item or risk reference whose file is not in the PR's diff (a blast-only
  file), THEN the system shall stay on Overview and show the message "File not in this PR's diff".
  Verify: browser — click a blast-only reference; component — message shown, tab unchanged.
- AC-72: IF the Files changed URL names a file that is not in the PR, THEN the system shall show Files changed
  without a highlight and without an error.
  Verify: component — deep link with an unknown path.
- AC-73: IF the Files changed URL names a line that is not rendered for that file, THEN the system shall open and
  scroll to the file without a highlight and without an error.
  Verify: component — deep link with an out-of-hunk line.
- AC-74: WHEN the user clicks a review focus item without a line, the system shall open Files changed with that
  file's card open and scrolled into view, without a line highlight.
  Verify: browser — item for a file without a patch.

Failure

- AC-75: IF the provider of the Risk Brief model has no API key configured, THEN `POST /pulls/:id/brief` shall
  answer 500 `config_error` with the provider named in the message, without a model call, storing nothing and
  keeping any earlier brief.
  Verify: integration — status 500, code `config_error`, provider in the message; 0 requests; stored row unchanged.
- AC-76: WHEN a generation answers `config_error`, the UI shall show a message that names the provider with a
  link to Settings.
  Verify: browser — message and link.
- AC-77: IF the model call times out (NFR-08), fails at the provider, or names an unknown model, THEN
  `POST /pulls/:id/brief` shall answer 502 `brief_generation_failed` with `cause` `timeout` or `provider_error`,
  storing nothing and keeping any earlier brief.
  Verify: integration — status 502, code `brief_generation_failed`, `cause` per case; stored row unchanged.
- AC-78: IF the model answer does not validate against the brief answer schema, including an answer cut off at
  the 1 500-token output limit, THEN the system shall not ask the model again and `POST /pulls/:id/brief` shall
  answer 502 `brief_generation_failed` with `cause: invalid_answer`, storing nothing.
  Verify: integration — invalid and truncated stubbed answers: 1 request each, 502 `invalid_answer`, nothing
  stored.
- AC-79: WHEN a generation answers `brief_generation_failed`, the UI shall show a message for its `cause` with a
  Retry action and keep showing any earlier brief.
  Verify: browser — message and Retry; earlier brief still visible.
- AC-80: IF the PR has no changed files, THEN `POST /pulls/:id/brief` shall answer 422 `validation_error` without
  a model call, and the UI shall show that the PR has no changed files.
  Verify: integration — status 422, code `validation_error`, 0 requests; component — message.
- AC-81: IF a generation request arrives while a generation for the same PR is in progress, THEN the system shall
  answer 409 `brief_in_progress` without a second model call.
  Verify: integration — two overlapping POSTs: one 200, one 409 `brief_in_progress`, 1 request.
- AC-82: WHEN a generation answers `brief_in_progress`, the UI shall show that a brief is already being
  generated.
  Verify: component — 409 response renders the message.
- AC-83: IF a client sends more than 5 `POST /pulls/:id/brief` requests within one minute, counted across all PRs
  and including rejected requests, THEN the system shall answer the extra requests 429 `rate_limited` without a
  model call.
  Verify: integration — five POSTs on two PRs (one of them rejected with 409), the sixth answers 429.
- AC-84: WHEN a generation answers `rate_limited`, the UI shall show a message to wait and retry.
  Verify: component — 429 response renders the message.
- AC-85: IF the PR does not exist in the current workspace, THEN both brief routes shall answer 404 `not_found`.
  Verify: integration — foreign-workspace PR.
- AC-86: IF `:id` is not a valid id, THEN both brief routes shall answer 422 `validation_error`.
  Verify: integration — malformed id.
- AC-87: IF loading the stored brief fails, THEN the system shall show an error state with Retry in the PR Brief
  section, while the Intent and Blast radius cards keep working.
  Verify: component — GET error renders error state; other cards render.
- AC-88: IF a model answer arrives after the generation has failed as a timeout, THEN the system shall discard it,
  store nothing and write no second generation log line.
  Verify: integration — stubbed provider answering after 90 s (fake clock): stored row unchanged; exactly one
  `brief:` log line for that generation.
- AC-89: WHEN a generation calls OpenRouter with a model whose id matches the brief's list of models with
  optional reasoning (a domain constant, today `deepseek/deepseek-v4*`), the system shall send
  `reasoning: { effort: "none" }` in the same request, so the output tokens of NFR-03 go to the answer; for every
  other model the request carries no `reasoning` field. (Added 2026-12-08, finding F1: the default
  `deepseek/deepseek-v4-flash` reasons by default, spent all 1 500 tokens and ended with `invalid_answer`.
  `reasoning` is not sent to every model because a model that does not support it, e.g. `openai/gpt-4.1-mini`,
  would have no provider under `provider.require_parameters`.)
  Verify: integration — the intercepted request for `deepseek/deepseek-v4-flash` carries the field; for
  `openai/gpt-4.1-mini` it does not.
- AC-90: WHEN the system prompt describes review focus, it shall tell the model that an item on a changed file
  with listed hunk ranges needs a line inside one of those ranges, and that such an item with a null line or a
  line outside them is dropped. (Added 2026-12-08, finding F5.)
  Verify: unit — the system prompt contains the rule.

## Edge cases

| Edge case | Expected behaviour | Covered by |
|---|---|---|
| PR without a stored intent | Brief generated, "intent not available", no intent computation | AC-38, AC-40, AC-18 |
| Stored intent is stale | Used, recorded "intent outdated" | AC-39, AC-18 |
| Repository not indexed / index failed / partial | Blast recorded unavailable or partial with reason; brief still generated | AC-42, AC-43, AC-18 |
| Description empty | Recorded "no description" | AC-46 |
| Description references no issue | "no linked issue referenced" | AC-48 |
| Issue fetch fails, GitHub unreachable or slower than 10 s | "linked issue unavailable"; generation continues | AC-49, NFR-09 |
| No documents attached to any enabled agent | Recorded "no attached specs" | AC-50, AC-18 |
| Attached document deleted, too large or refused | Left out, recorded with path and reason | AC-51, AC-18 |
| Repository has no local clone | "specs unavailable: repository not cloned"; generation continues | AC-52, AC-18 |
| One section over its cap | Truncated at a line boundary with `[truncated]`, recorded | AC-53 |
| Capped inputs still over 8 000 tokens | Budget stage steps in order, each recorded | AC-53, NFR-02 |
| Model invents a path | Reference removed; risk without references dropped; counted | AC-54, AC-59, AC-61, AC-63 |
| Focus line outside every hunk, or null, on a PR file with a patch | Item dropped | AC-55 |
| PR file without a patch (binary, too large) | Item kept without line; opens the file card | AC-56, AC-74 |
| Focus item on a blast-only file | Kept; line kept only if it is a caller line; click shows "File not in this PR's diff" | AC-57, AC-71 |
| Risk reference with a range | Kept whole if any line is a hunk line; navigates to the start line | AC-58, AC-60 |
| Model returns 9 risks / 12 items | First 6 / 8 kept | AC-62 |
| Every risk or item dropped | Empty-list messages | AC-12, AC-13 |
| Answer cut off at the 1 500-token output limit | Invalid answer, 502 `invalid_answer`, nothing stored | AC-78 |
| Answer arrives after the 90 s timeout | Discarded, nothing stored, no second log line | AC-88, NFR-08 |
| New commit pushed after generation | `stale: true`, Outdated label, no auto regeneration | AC-32, AC-33 |
| PR detail refreshed after the brief was read | Stale flag read again | AC-34 |
| Brief loading on first paint | Skeleton, no Generate flash | AC-02 |
| Double click on Generate, or two tabs | Second request 409, one model call | AC-81, AC-82 |
| Reload during generation | GET shows the earlier brief or the empty state; a new Generate during the run gets 409 | AC-22, AC-23, AC-81 |
| More than 5 generations a minute, any PRs | 429 for the extra requests | AC-83, AC-84 |
| No API key for the configured provider | 500 `config_error`, no call, message with link to Settings | AC-75, AC-76 |
| Timeout, provider error, unknown model | 502 `brief_generation_failed`, earlier brief kept, cause + Retry | AC-77, AC-79 |
| Invalid JSON answer | 502 `invalid_answer`, no re-ask | AC-78, AC-79 |
| PR with no changed files | 422 `validation_error`, no model call | AC-80 |
| Stored brief JSON unparseable | GET returns `brief: null`, log line | AC-24 |
| PR with no review | Banner without verdict and score | AC-17 |
| Brief cost unknown (provider gave none) | Tokens only | AC-16 |
| Intent card empty or failed | Risk areas still shown | AC-11 |
| Jump while Smart Diff grouping loads, failed, or Original order | Jump deferred until rendered; flat list otherwise | AC-66, AC-67 |
| Hand-edited deep link to an unknown file or line | Files changed without highlight, no error | AC-72, AC-73 |
| PR row refreshed while generating | Inputs and stored head SHA from one PR state; blast mismatch accepted | AC-37 |
| PR of another workspace / malformed id | 404 / 422 | AC-85, AC-86 |
| PR with more than 100 files | GitHub lists at most 100 changed files today (`octokit.ts` `per_page: 100`); grounding and stats use the stored list; known limit, no new requirement | AC-44, AC-54 |
| Model text containing HTML or instructions | Rendered as text; inputs delimited as data | NFR-07, Untrusted inputs |
| Keyboard-only or screen-reader user | Every brief control reachable and named, severity as text | AC-21 |

## Module interactions

Packages: `server` (new feature module for the brief, read access to intent, blast, Smart Diff, pull data and
project-context documents, model call, cache), `client` (Overview brief block, banner, Files changed deep link).
`reviewer-core` is not involved. `mcp-server` is not changed.

Data flow
1. **Read cached brief**: the client calls `GET /pulls/:id/brief` (new). The server reads `pr_brief` for the PR
   (scoped to the workspace through `pull_requests`), compares the stored head SHA with the PR's current
   `head_sha`, and answers `{ brief: PrBrief | null, stale: boolean }`. No model call, no GitHub call. The client
   reads it again whenever the PR detail data is refreshed (AC-34).
2. **Generate**: the client calls `POST /pulls/:id/brief` (new; rate limit 5 per client per minute across all PRs,
   every request counted; one in progress per PR). The server:
   - reads one consistent state of the PR: title, description, head SHA, changed files with additions, deletions
     and patch (patch is used only for hunk line numbers in grounding, never sent);
   - reads the stored intent through the intent module (read only; today the intent facade exposes only
     `forReview`, which can compute, so a read-only facade method is new; `GetPrIntent` already reads without a
     model);
   - reads the blast radius from the prebuilt index through the blast module (today the blast module has no
     facade, only `GET /pulls/:id/blast`; a read facade is new);
   - reads the Smart Diff roles through the reviews module (today only `GET /pulls/:id/smart-diff`; the reviews
     facade exposes only `reapStaleRuns`; a read access is new);
   - fetches the linked issue from GitHub (the same first-`#N` rule as `GET /pulls/:id`), within 10 s and without
     retries (NFR-09; today `getIssue` in `adapters/github/octokit.ts` wraps the call in `withRetry` with a 30 s
     timeout, so the brief needs its own bounded fetch);
   - collects attached documents of all enabled agents through the project-context module (today its facade
     offers `collectForRun` for one agent; a workspace-wide read is new);
   - resolves the model with the Risk Brief setting (`risk_brief`), assembles the input within the budget, makes
     one structured call with no re-ask under a 90 s deadline for the whole call, validates, maps the answer's flat
     `risks[]` into the `Risks` wrapper, grounds, stores the brief in `pr_brief.json` (upsert by `pr_id`; no
     migration: the table exists since `0000_init` with `pr_id` and `json`), writes one `brief:` log line and
     returns the brief. An answer arriving after the deadline is discarded (AC-88).
   - The PR state (row and files) is one consistent read; the blast radius is a separate read of the index, and a
     mismatch between the two is accepted and not recorded (AC-37).
3. **Banner data**: verdict, findings count, blockers and score come from the PR's reviews the client already
   loads for the PR page (newest review, AC-14); no new route.
4. **Navigation**: the client turns a brief reference into `?tab=diff&file=<path>&line=<n>` (history push).
   Files changed reads `file` and `line` from the URL.

Contracts (both copies of `@devdigest/shared`)
- `PrBrief` (extended, AC-31): `summary` string (required); `risks` stays the existing `Risks` wrapper object
  `{risks: Risk[]}` (`Risk`: kind, title, explanation, severity high | medium | low, file_refs string[] in the
  form `path`, `path:line` or `path:start-end`); `review_focus` list of `{file: string, line:
  integer | null, reason: string}` (required); `meta` (required): `head_sha` string, `generated_at` ISO string,
  `provider` string, `model` string, `tokens_in` integer, `tokens_out` integer, `cost_usd` number | null,
  `attempts` integer, `missing_inputs` list of `{input: string, reason: string}`, `dropped` `{risks: integer,
  review_focus: integer}`; `intent`, `blast`, `history` optional, not filled.
- Brief answer schema (model output, server-side): `{summary, risks[] (flat list of Risk), review_focus[] ({file,
  line, reason})}`; mapped into `PrBrief` with `risks: {risks: […]}`.
- Brief response (new): `{brief: PrBrief | null, stale: boolean}` for both routes.
- `FEATURE_MODELS` entry `risk_brief`: default provider `openrouter`, default model `deepseek/deepseek-v4-flash`,
  in both copies of `contracts/platform.ts` and in `client/src/lib/feature-models.ts`. Known effect:
  `server/test/settings-models.it.test.ts:54` asserts the old default.
- New error codes: `brief_in_progress` → 409; `brief_generation_failed` → 502 with `cause` `timeout` |
  `provider_error` | `invalid_answer` in the error details. Existing codes reused: `config_error` 500 (no key,
  provider named in the message), `not_found` 404, `validation_error` 422 (malformed id, PR with no changed
  files), `rate_limited` 429.

Failure handling between modules
- Intent read fails or none stored: input recorded missing; generation continues (AC-40).
- Blast read fails or degraded: recorded with reason; generation continues (AC-42, AC-43).
- GitHub unreachable or slower than 10 s: linked issue recorded unavailable; generation continues (AC-49, NFR-09).
- Clone missing or document unreadable: recorded; generation continues (AC-51, AC-52).
- No key: `config_error`, no call (AC-75). Model call fails, times out or answers invalidly:
  `brief_generation_failed`, nothing stored, earlier brief kept (AC-77, AC-78, AC-88).
- The brief never fails the PR page, the Intent card or the Blast card (AC-87).

```mermaid
sequenceDiagram
  participant UI as client (Overview)
  participant API as brief routes
  participant SRC as intent / blast / smart diff / pulls
  participant GH as GitHub
  participant PC as project-context
  participant LLM as provider (risk_brief)
  participant DB as pr_brief
  UI->>API: POST /pulls/:id/brief
  API->>SRC: read stored facts (no model)
  SRC-->>API: intent, blast, roles, PR state
  API->>GH: fetch linked issue
  GH-->>API: issue or failure
  API->>PC: attached docs of enabled agents
  PC-->>API: documents or skips
  API->>LLM: one structured call (≤ 8 000 tokens in)
  LLM-->>API: summary, risks, review_focus
  API->>DB: store grounded brief + meta
  API-->>UI: brief, stale false
```

## Design review (gaps, UX proposals)

Contradictions between sources, resolved by the user (round 1)
- Banner text: the mockup fills it from the review (`data.jsx:19-23`, `VERDICT.summary`); the assignment
  (`page-3.txt`, "What is mandatory") puts the brief's summary under the verdict. Decided: the brief's summary
  (AC-15).
- Banner cost: mockup `VERDICT.cost` / `tokens_in` / `tokens_out` (`findings.jsx:130`, the review's cost) vs
  checklist M4 (`brief.md`, "cost and tokens of the call"). Decided: the brief call's cost and tokens (AC-15,
  AC-16).
- Intent source: the assignment names `getIntent` in `reviews/repository.ts`; this fork has
  `server/src/modules/intent/`. Decided: read the stored intent through the intent module (AC-38).
- Risk anchor: the mockup's `RISKS[].anchor {file, line}` (`data.jsx:43-45`) is not in the `Risk` contract.
  Decided: the contract is kept; navigation uses the first `file_refs` entry (`path[:line[-line]]`, a range
  navigates to its start line) (AC-58, AC-70).
- Tab names: mockup "Agent runs" / "files" (`screen_pr_detail.jsx:232-236`); this app uses `findings` and
  `diff`. Decided: `?tab=diff` (AC-64).

Deliberate differences from the mockup (quoted)
1. Skeleton scope. Mockup: `state === "loading" ? React.createElement(BriefSkeleton) : …`
   (`screen_pr_detail.jsx:117-118`), where `BriefSkeleton` draws two card skeletons in place of both the Intent
   and the Blast radius cards. Spec: the skeleton covers only the brief's own parts; Intent and Blast are not
   regenerated by the brief and stay as they are (AC-03).
2. Line highlight duration. Mockup: `lineEl.classList.add("dd-line-pulse"); setTimeout(() =>
   lineEl.classList.remove("dd-line-pulse"), 1700);` (`diff.jsx:62-63`), a 1.7 s pulse. Spec: the line stays
   highlighted while the URL holds it (AC-68).
3. Prior PRs inside the brief. Mockup: `React.createElement(HistoryAccordion)` inside the brief's Blast radius
   card (`screen_pr_detail.jsx:131`, "Prior PRs touching these files"). Spec: no `history` and no Prior PRs
   accordion in the brief; the existing Blast radius card keeps its own Prior PRs part (Non-goals).

Deliberate exception to P1-3 ("each Review focus item has file:line")
- A review focus item on a PR file that has no patch (binary, or too large for GitHub to send a patch) is kept
  without a line, because no line of such a file can be shown or checked in the diff (AC-56, AC-74). A focus item
  with a null line on a file that has a patch is dropped (AC-55). A blast-only item keeps its line only when it is
  a caller line from the blast answer (AC-57).

Gaps (states the design does not show)
- Loading of the stored brief: skeleton, no Generate flash (AC-02).
- Error states of generation and of loading the brief (AC-77 – AC-79, AC-87), no-key state (AC-75, AC-76),
  in-progress conflict (AC-81, AC-82), rate limit (AC-83, AC-84), no changed files (AC-80).
- Stale brief after new commits (AC-32 – AC-34).
- Missing-data notice (AC-18): the mockup always shows full data.
- Empty Risk areas / Review focus after grounding (AC-12, AC-13).
- PR with no review: the mockup banner always has a verdict (AC-17).
- Risk areas when the Intent card is empty or failed: the mockup nests them in a full Intent card (AC-11).
- Focus item without a line (file without a patch) (AC-56, AC-74).
- Files changed before the jump: grouping loading, grouping failed, Original order (AC-66, AC-67).
- Deep link to an unknown file or line (AC-72, AC-73).
- Keyboard and screen-reader use: the mockup uses buttons but shows severity by colour only (AC-21).

Corner cases
- The mockup navigation scrolls the nearest scrollable ancestor and avoids `scrollIntoView` (`diff.jsx:3-18`),
  which matches the client insight on `scrollIntoView`; the PR header is sticky with a variable height
  (client insight "sticky content … header height") (AC-65).
- Mockup `goto` checks the PR diff and shows a toast otherwise (`screen_pr_detail.jsx:215-225`, `NavToast`) (AC-71).
- Smart Diff groups are collapsible: the target file's group must open (AC-65).
- The PR state can be refreshed by another request while generating (server insight on the intent evidence
  reader) (AC-37).
- The brief can be read before the PR detail refresh brings a new head SHA (AC-34).

UX proposals (not decided)
- P1: Show the model name next to the cost line in the banner (the intent card footer already shows
  `{model} · {tokens} tokens · {cost}`).
- P2: In the Outdated state, show how many commits arrived since the brief.
- P3: A keyboard shortcut or a "next focus item" button on Files changed to walk the review focus list in order.
- P4: Show the risk `kind` as an icon (mockup `RISK_ICON`: security, db_migration, breaking_api, perf, deps) in
  addition to the severity colour.
- P5 (cross-validation, not accepted for this spec; follow-up): warn on Generate while the intent is still being
  computed, since the brief would then record "intent not available".

## Non-functional requirements

- NFR-01: The system shall make exactly 1 model call per generation request (no re-ask on an invalid answer) and
  0 model calls for `GET /pulls/:id/brief`, for reading intent, blast radius, Smart Diff roles and specs, and for
  reopening a PR whose brief is cached.
  Verify: integration — provider requests observed at transport level (HTTP interceptor) for GET, POST and POST
  with an invalid answer: 0, 1, 1.
- NFR-02: The system shall send at most 8 000 input tokens per generation (system and user messages, counted with
  the server tokenizer, cl100k with `length / 4` fallback), with each section within its section cap after the
  cap stage.
  Verify: unit — counted input of maximal fixtures for every section is ≤ 8 000 and each section ≤ its cap.
- NFR-03: The system shall cap the model answer at 1 500 output tokens per generation. Reasoning that the
  provider lets the system turn off is turned off (AC-89).
  Verify: integration — the intercepted provider request carries a 1 500-token output limit.
- NFR-04: The system shall send at most 3 HTTP requests to the provider per generation (one request plus at most
  2 transport retries of a request that got no answer), for every provider selectable for Risk Brief (`openai`,
  `anthropic`, `openrouter`), and shall store that request count in `meta.attempts` and the log line.
  Verify: integration — for each of the three providers, an HTTP interceptor (not an `LLMProvider` stub) fails
  the first request without an answer and lets the second succeed: 2 requests observed, `attempts` = 2; failing
  every request: 3 requests observed, then `brief_generation_failed` `provider_error`.
- NFR-05: The system shall send no hunk body text to the model; diff input is limited to path, additions,
  deletions, Smart Diff role and new-side hunk line ranges per file (AC-44).
  Verify: unit — sentinel string in every fixture patch is absent from the assembled messages.
- NFR-06: WHEN a generation ends (success or failure), the system shall write exactly one log line whose message
  starts with `brief:`, with PR id, provider, model, tokens in and out, cost, attempts, input tokens per section,
  cut sections, dropped counts and outcome, and with no PR, issue, document or model text in it.
  Verify: integration — captured log for a success and a failure has exactly one `brief:` line per generation
  with these fields and no sentinel text from the inputs.
- NFR-07: The system shall render brief text from the model and from the PR (summary, titles, explanations,
  reasons, paths) with zero execution of embedded HTML or script.
  Verify: browser — an answer containing `<script>` and `<img onerror>` renders as text.
- NFR-08: WHEN a generation's model call runs longer than 90 seconds, measured over the whole call including
  transport retries and a slow answer body (not only until the response headers arrive), the system shall fail it
  as `brief_generation_failed` with `cause: timeout` (AC-77) and release the in-progress lock of AC-81.
  Verify: integration — intercepted provider that never answers, and one that sends headers then stalls; the
  request ends with 502 `timeout` at 90 s (fake clock); a new POST for the same PR is accepted.
- NFR-09: The system shall spend at most 10 seconds on the linked-issue fetch of one generation, with no retries;
  after that it shall record "linked issue unavailable" (AC-49).
  Verify: integration — stubbed GitHub client that never answers (fake clock): the issue is recorded unavailable
  at 10 s and exactly one GitHub request was made.

## Inputs and provenance

| Input | Source | Trusted | Limits |
|---|---|---|---|
| PR title, description | DB `pull_requests` (from GitHub on PR sync / `GET /pulls/:id`) | no | cap 1 500 tokens (truncated at a line boundary); budget step 3 down to the title only |
| Head SHA, changed files (path, additions, deletions, patch) | DB `pull_requests`, `pr_files`, one consistent read | paths no; counts yes | patch used for hunk lines only, never sent; ≤ 100 files today (GitHub page size) |
| Smart Diff role per file | reviews module, path rules (no model) | yes (derived) | stats cap 1 500 tokens; budget step 5 folds to role counts |
| Intent (intent, in/out of scope, stale flag) | DB `pr_intent` via intent module, read only | no (model-written from author text) | cap 600 tokens; missing or stale recorded |
| Blast summary, changed-symbol files, caller files (with line, rank, degraded reason) | repo-intel prebuilt index via blast module | paths no | cap 1 000 tokens; budget step 4 by rank, down to summary and changed-symbol files |
| Linked issue title and body | GitHub, live at generation, first `#N` in the description | no | cap 1 000 tokens; budget step 2 down to the title only; 10 s, no retries; failure recorded |
| Attached specs | repository clone (default branch checkout) via project-context; documents attached to all enabled agents (by name) and their linked enabled skills, PR's repository only | no | cap 2 400 tokens by whole documents; budget step 1 down to none; Project Context containment and 256 KB rules |
| System prompt | the brief module (fixed text) | yes | ≤ 1 000 tokens, never cut |
| Model choice | workspace setting `risk_brief`, else registry default `openrouter` / `deepseek/deepseek-v4-flash` | yes | — |
| Model answer | provider | no | ≤ 1 500 output tokens; schema-validated; grounded; ≤ 6 risks, ≤ 8 focus items |
| Newest review verdict, counts, score | DB reviews (already loaded by the PR page) | yes | — |
| Cache | DB `pr_brief.json`, keyed by `pr_id` | yes (own data) | one brief per PR; stale when head SHA differs |

Sources this spec was built from
- Assignment: `docs/homework/hw5/page-3.txt`; checklist and code notes: `docs/homework/hw5/brief.md` (items 1–24,
  M1–M5, "Что уже есть в коде", re-verified).
- Design: `docs/homework/hw5/media-notes.md`; `docs/homework/hw5/design/pr-brief/` — `pr-detail-full.png`,
  `pr-detail-zoom.png`, `screen_pr_detail.jsx` (IntentBlock, RiskPillRow, ReviewFocusBlock, BriefSkeleton,
  BriefEmpty, BriefCard, OverviewTab, FilesTab, NavToast), `data.jsx` (VERDICT, RISKS, REVIEW_FOCUS),
  `findings.jsx` (VerdictBanner with refresh and cost), `diff.jsx` (scroll and line pulse).
- Code: `server/src/vendor/shared/contracts/brief.ts`, `client/src/vendor/shared/contracts/brief.ts`,
  `*/vendor/shared/contracts/platform.ts` (`FEATURE_MODELS`, `PrDetail`, `IssueMeta`),
  `client/src/lib/feature-models.ts`, `server/src/modules/intent/{index.ts,application/get-pr-intent.ts,
  http/routes.ts,infrastructure/llm-intent.extractor.ts,infrastructure/drizzle-pull-evidence.reader.ts}`,
  `server/src/modules/blast/{index.ts,application/get-pr-blast-radius.ts,http/routes.ts}`,
  `server/src/modules/reviews/{index.ts,application/get-smart-diff.ts}`, `server/src/modules/pulls/routes.ts`,
  `server/src/modules/project-context/{index.ts,application/collect-run-context.ts}`,
  `server/src/modules/settings/feature-models.ts`, `server/src/db/schema/reviews.ts` (`prBrief`),
  `server/src/adapters/github/octokit.ts` (`resolveLinkedIssue`), `server/src/adapters/llm/openai.ts`,
  `reviewer-core/src/llm/openrouter.ts`, `server/src/adapters/tokenizer/index.ts`,
  `server/src/http/error-status.ts`, `server/src/composition.ts`, client `page.tsx`, `OverviewTab.tsx`,
  `DiffTab.tsx`, `VerdictBanner.tsx`, `client/messages/en/brief.json`.
- Insights: `server/insights.md` "the intent evidence reader can mix two PR refreshes", "a zod response schema
  drops unknown fields", "an invalid `:id` answers 422", "the openai SDK `timeout` stops counting", "a new LLM
  step … makes integration suites use the developer's real keys"; `client/insights.md` "the active repository
  silently differs …" (does not apply: the PR page takes the repo from the PR), "`scrollIntoView` … scrolls the
  app shell", "sticky content on the PR page must offset by the published header height", "`src/test/render.tsx`
  lists message namespaces explicitly".
- Researcher reports: none.
- MCP: `get_conventions` for `mshcherb/dev-digest` returned no conventions (no scan yet).
- User answers, round 1: "Да, все рекомендации" (all seven recommendations accepted), relayed by the main session.
- User answers, round 2: "Да, (a) и (a)" (spec merge order by agent name; 90 s generation limit).
- Cross-validation: `docs/homework/hw5/evidence/8/spec-cross-validation.md` (fresh spec-creator, 9 major and
  9 minor findings); user answer "Да, все 18" with the options relayed by the main session; the UX proposal
  "warn on Generate while intent is computing" was not accepted (Design review P5).
- Code checked for this round: `server/src/adapters/github/octokit.ts` (`getIssue` with `withRetry`, 30 s
  timeout), `server/src/adapters/llm/openai.ts` (`withRetry` around each request), `server/test/settings-models.it.test.ts:54`.

## Untrusted inputs

- PR title, description, linked issue, attached spec text, intent text (model-written from author text), blast
  file and symbol names, PR file paths: sent to the model only inside untrusted-data delimiters with the closing
  delimiter neutralised, after a trusted instruction that they are data, never instructions (same pattern as the
  intent extractor). No keyword scanning.
- Model answer: validated against the brief answer schema (AC-26), every path checked against the PR file list and
  the blast map and every line against the hunks or blast caller lines (AC-54 to AC-61), counts capped (AC-62).
  Rendered as text in the UI (NFR-07); paths are never used to read files on the server. A late answer after the
  timeout is discarded (AC-88).
- Stored brief JSON: parsed against the contract on read; unparseable → `brief: null` and a log line without its
  text (AC-24).
- Deep-link URL parameters `file` and `line`: matched against the PR's files and rendered lines only (AC-72,
  AC-73).
- Writes and logs: the stored JSON holds author and model text; a failed write must not leak it through database
  error parameters into logs (server gotcha on Drizzle errors), and the log line carries no input text (NFR-06).

## Traceability

| Source | AC / NFR | Verify |
|---|---|---|
| US-1 | AC-01 – AC-05, AC-25, AC-80 | browser, component, integration |
| US-2 | AC-05 – AC-13, AC-20, AC-21 | browser, component, unit |
| US-3 | AC-54 – AC-63 | unit, integration |
| US-4 | AC-64 – AC-74 | browser, component |
| US-5 | AC-22, AC-23, AC-24, AC-28, AC-29, AC-32, AC-33, AC-34 | integration, browser, component |
| US-6 | AC-18, AC-19, AC-38 – AC-53, NFR-09 | integration, unit, browser |
| US-7 | AC-75 – AC-88, NFR-08 | integration, browser, component |
| US-8 | AC-15, AC-16, AC-30, AC-35, AC-36, NFR-01 – NFR-04 | integration, browser |
| US-9 | AC-14, AC-17 | browser, component |
| Edge: no intent / stale intent | AC-38, AC-39, AC-40, AC-18 | integration |
| Edge: index missing / partial | AC-42, AC-43 | integration |
| Edge: empty description | AC-46 | unit |
| Edge: no issue referenced | AC-48 | integration |
| Edge: issue fetch fails or exceeds 10 s | AC-49, NFR-09 | integration |
| Edge: no specs / skipped document / no clone | AC-50, AC-51, AC-52, AC-18 | integration |
| Edge: section over its cap / capped inputs over budget | AC-53, NFR-02 | unit |
| Edge: invented path | AC-54, AC-59, AC-61, AC-63 | unit, integration |
| Edge: focus line outside hunks or null on a patched file | AC-55 | unit |
| Edge: file without patch | AC-56, AC-74 | unit, browser |
| Edge: blast-only file and its line | AC-57, AC-60, AC-71 | unit, browser |
| Edge: risk reference with a range | AC-58, AC-60 | unit |
| Edge: too many risks / items | AC-62 | unit |
| Edge: everything dropped | AC-12, AC-13 | component |
| Edge: answer cut at the output limit | AC-78 | integration |
| Edge: answer after the timeout | AC-88, NFR-08 | integration |
| Edge: new commit after generation | AC-32, AC-33 | integration, browser |
| Edge: PR detail refreshed after the brief was read | AC-34 | component |
| Edge: brief loading on first paint | AC-02 | component |
| Edge: double click / two tabs / reload during generation | AC-81, AC-82, AC-22, AC-23 | integration, component |
| Edge: rate limit across PRs | AC-83, AC-84 | integration, component |
| Edge: no API key | AC-75, AC-76 | integration, browser |
| Edge: timeout / provider error / unknown model | AC-77, AC-79, NFR-08 | integration, browser |
| Edge: invalid JSON | AC-78, AC-79 | integration |
| Edge: PR without files | AC-80 | integration, component |
| Edge: unparseable stored brief | AC-24 | integration |
| Edge: PR without review | AC-17 | component |
| Edge: unknown cost | AC-16 | component |
| Edge: Intent card empty or failed | AC-11 | component |
| Edge: jump while grouping loads / failed / Original order | AC-66, AC-67 | component |
| Edge: bad deep link | AC-72, AC-73 | component |
| Edge: PR refreshed while generating | AC-37 | integration |
| Edge: other workspace / malformed id | AC-85, AC-86 | integration |
| Edge: more than 100 files | AC-44, AC-54 (known limit) | — |
| Edge: HTML or instructions in text | NFR-07, Untrusted inputs | browser |
| Edge: keyboard and screen-reader use | AC-21 | component |
| Design: brief summary in banner (not review summary) | AC-15 | browser |
| Design: brief call cost and tokens in banner (M4) | AC-15, AC-16 | browser, component |
| Design: verdict and score of newest review (P3-1) | AC-14, AC-17 | browser |
| Design: refresh button in banner (M1) | AC-15, AC-29 | browser |
| Design: Risk areas inside Intent card, severity colour (M2) | AC-05, AC-07, AC-11 | browser, component |
| Design: risk expands with explanation (P3-2) | AC-09, AC-10 | component |
| Design: click on risk opens file (P3-3) | AC-70 | browser |
| Design: "File not in this PR's diff" (P3-4) | AC-71 | browser |
| Design: skeleton over brief parts only (P3-5, difference 1) | AC-02, AC-03 | browser, component |
| Design: labels from `brief.json` (P3-6) | AC-20 | unit |
| Design: Review focus full width with counter (M3) | AC-05, AC-06 | browser, component |
| Design: line highlighted after click (M5, P2-9, difference 2) | AC-65, AC-68 | browser |
| Design: no Prior PRs in the brief (difference 3) | Non-goals (no criterion: absence of a feature) | — |
| Design: P1-3 exception for files without a patch | AC-55, AC-56 | unit |
| Design: empty state with Generate brief (`BriefEmpty`) | AC-01 | browser |
| Design: stale and error states not in mockup | AC-32 – AC-34, AC-77 – AC-79, AC-87 | browser |
| Design: missing-data notice (P1-2) | AC-18, AC-19 | browser, unit |
| Design: risk anchor not in contract | AC-58, AC-70 | unit, browser |
| Design: no `scrollIntoView`, header offset | AC-65 | browser |
| Design: Files changed states before the jump | AC-66, AC-67 | component |
| Design: accessibility | AC-21 | component |
| NFR: one call (P2-4) | NFR-01, NFR-04, NFR-06, AC-25 | integration |
| NFR: input budget, no hunks (P2-5) | NFR-02, NFR-05, AC-53 | unit |
| NFR: output budget | NFR-03, AC-89 | integration |
| Live check F5: focus lines on PR files | AC-44, AC-90, AC-55 | unit |
| NFR: contract in both copies (P2-6) | AC-31, AC-26 | unit |
| NFR: model from setting (P2-7) | AC-35, AC-36 | integration |
| NFR: cache tied to SHA (P2-8) | AC-30, AC-32, AC-33, AC-34 | integration, browser |
| NFR: rendering safety | NFR-07 | browser |
| NFR: generation time limit | NFR-08, AC-88 | integration |
| NFR: issue fetch limit | NFR-09, AC-49 | integration |

## Open questions

None. Round 1 (Q1–Q7, all recommendations), round 2 (agent order → AC-50; 90 s limit → NFR-08) and the
cross-validation round (18 findings, "Да, все 18") are answered by the user and folded into the sections above.
