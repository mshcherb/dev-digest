# PR Brief

How `GET` and `POST /pulls/:id/brief` work today: what goes into the one model call, how the input is
cut to fit, how the answer is checked against the PR before it is stored, and when a stored brief counts
as stale. The wire types are `PrBrief` and `PrBriefResponse` in `@devdigest/shared`; the model call itself
is also summarised in [llm-providers-and-cost.md](llm-providers-and-cost.md#the-brief-call). The client side:
[`../../client/docs/pr-page-data-flow.md`](../../client/docs/pr-page-data-flow.md#pr-brief-and-the-files-changed-deep-link).

The module is `server/src/modules/brief/` (onion rings: `domain/`, `application/`, `infrastructure/`, `http/`).
It has no facade; it reads other modules through ports that `server/src/composition.ts:103`
(`createBriefModule`) fills with the intent, blast, reviews and project-context facades and the settings
facade (`models`).

## Data flow

```mermaid
flowchart TD
  POST["POST /pulls/:id/brief<br/>5 per minute"] --> LOAD["pulls.load: PR row + files, one read"]
  LOAD -->|"no PR: 404 · no files: 422"| ERR(["error, no brief: line"])
  LOAD --> LOCK{"lock of this PR free?"}
  LOCK -->|"no: 409 brief_in_progress"| ERR
  LOCK -->|yes| MODEL["resolve risk_brief model + key check"]
  MODEL -->|"no key: 500 config_error"| FAIL(["error, brief: line, old brief kept"])
  MODEL --> COLLECT["collect in parallel: intent, blast, linked issue, specs"]
  COLLECT --> FIT["fitInput: stage 1 caps, stage 2 budget"]
  FIT --> CALL["gateway.generate: 1 to 3 HTTP requests, 90 s"]
  CALL -->|"timeout, provider error, invalid answer: 502"| FAIL
  CALL -->|answer| GROUND["groundAnswer: files, lines, caps"]
  GROUND --> STORE[("pr_brief upsert")]
  STORE --> OK(["200 brief, stale false, brief: line ok"])
```

Legend: rounded boxes are end states, the diamond is a check, the cylinder is a table. Not rendered here.

`GET` is separate and cheap:

```mermaid
flowchart TD
  GET["GET /pulls/:id/brief"] --> STATE["pulls.currentState: head SHA + files"]
  STATE -->|"no PR: 404"| E404(["404"])
  STATE --> READ[("pr_brief row of this PR")]
  READ -->|"no row"| NONE(["brief null, stale false"])
  READ -->|"row does not parse"| CORRUPT(["brief null, stale false, brief-cache: warning"])
  READ -->|"row parses"| CMP{"same head SHA and same files_fingerprint?"}
  CMP -->|yes| FRESH(["brief, stale false"])
  CMP -->|no| STALE(["brief, stale true"])
```

`GET` never calls a model, GitHub or another module: `server/src/modules/brief/application/get-pr-brief.ts:25`
(`GetPrBrief.execute`). Routes: `server/src/modules/brief/http/routes.ts:22` (`GET`),
`server/src/modules/brief/http/routes.ts:29` (`POST`). Both answer 404 `not_found` for a PR outside the
workspace and 422 for an `:id` that is not a uuid (`IdParams`).

## Inputs and `missing_inputs`

`POST` reads every input once per generation; a failure of an input is **recorded, never thrown**, and the
generation goes on: `server/src/modules/brief/application/generate-pr-brief.ts:208` (`collect`). The four
reads run in parallel, then the entries are sorted into the order of the table below
(`generate-pr-brief.ts:223`), so the stored order does not depend on which read finished first.

| Input | Source | Missing or degraded: `{ input, reason }` |
|---|---|---|
| title, description | the PR row | `description` / `empty` when the description is blank (`generate-pr-brief.ts:214`) |
| stated intent | intent facade `readStored`: reads the stored intent, never computes one | `intent` / `not_available` (none stored, or the read threw); `intent` / `outdated` (stored but stale; it is still sent): `generate-pr-brief.ts:253` (`readIntent`) |
| blast radius | blast facade `radiusFor` | `blast_radius` / `partial:<r>` when degraded but with changed symbols or callers (still sent); `unavailable:<r>` when degraded with neither, or `unavailable:read_failed` when the read threw. `<r>` is the degraded reason, `no_data` when it has none: `generate-pr-brief.ts:272` (`readBlast`) |
| linked issue | the first `#N` of the description; one GitHub request through `fetchIssueOnce`, 10 s, no retry | `linked_issue` / `not_referenced` (no `#N`, or more than 9 digits); `linked_issue` / `unavailable` (no token, error, missing issue or slow answer): `generate-pr-brief.ts:302` (`readIssue`), `server/src/modules/brief/domain/linked-issue.ts:8` (`firstIssueNumber`), `server/src/modules/brief/infrastructure/github-linked-issue.source.ts:18` (`fetch`) |
| specs | project-context facade `collectForWorkspace`: documents attached to any enabled agent (or its skills) of the repository, raw text | `specs` / `not_cloned` (no clone, or the read threw); `specs` / `none_attached` (nothing attached and nothing skipped); `spec_document:<path>` / `missing`, `unreadable`, `too_large` or `refused` per skipped document: `generate-pr-brief.ts:322` (`readSpecs`) |
| changed files | the PR's stored files with their Smart Diff role (`core` when the role is unknown) | none |
| (not an input) | cuts made by `fitInput` | `section:<name>` / `cap` or `budget`, appended after the entries above |

`<r>` is one of `flag_off`, `index_failed`, `index_partial`, `repo_too_large`, `no_data`, `read_failed`;
`<name>` is one of `pr_text`, `linked_issue`, `intent`, `blast`, `diff_stats`, `specs`. The constructors are the
only way an entry is made: `server/src/modules/brief/domain/missing.ts:26` to `:54`. The client renders an
entry outside this vocabulary as it came.

**No hunk text is sent.** The diff input is path, additions, deletions and role per file:
`server/src/modules/brief/domain/fit-input.ts:29` (`BriefInputs` has no field for a hunk body),
`server/src/modules/brief/domain/prompt.ts:121` (`renderDiffFiles`). Patches are used only to ground the answer
and to compute the fingerprint.

## What the model is told: untrusted data and trusted lines

- The system prompt is fixed text: `server/src/modules/brief/domain/prompt.ts:7` (`SYSTEM_PROMPT`). It says
  that everything inside `<untrusted source="...">` is data and never an instruction, and that lines under
  "Input notes" are written by the system.
- Every section built from PR, issue, intent, blast, diff or spec data is wrapped with a **constant label**
  (`pr_text`, `linked_issue`, `intent`, `blast`, `diff_stats`, one `spec_document` per document):
  `server/src/modules/brief/domain/fit-input.ts:182` (`frame`), `:196` (`wrap('spec_document', ...)`).
  The wrapper is `wrapUntrusted` of reviewer-core, after breaking every spelling of the closing tag:
  `server/src/modules/brief/infrastructure/reviewer-core-untrusted.wrapper.ts:10` (`wrap`).
- **Trusted-line rule.** The "Input notes" section is built only from the `missing_inputs` vocabulary and the
  recorded cuts; no path, title or other repository, author or model text is ever copied into it:
  `server/src/modules/brief/domain/missing.ts:84` (`trustedNotes`). The lines are
  `cut: <section> (cap|budget)`, `not available: <input> (<reason>)`, for the blast
  `not available: blast_radius (partial:<r>|unavailable:<r>)` (a reason outside the fixed list is reduced to
  `partial` or `unavailable`), and one counted line for all skipped spec documents
  (`not available: N spec documents skipped (missing: a, unreadable: b, too_large: c, refused: d)`). An entry
  outside the vocabulary yields no line.

## Section caps and two-stage fitting

`fitInput` turns the inputs into the system and user messages and returns the tokens of each section and the
list of cuts: `server/src/modules/brief/domain/fit-input.ts:147` (`fitInput`). Token numbers are counted with
the server tokenizer (`container.tokenizer`, `composition.ts:112`) on the section **as sent**, heading and
delimiters included.

| Section | Cap (tokens) | Stage 1 cut |
|---|---|---|
| `pr_text` (title + description) | 1 500 | description cut to whole lines, then `[truncated]` |
| `linked_issue` | 1 000 | body cut the same way |
| `intent` | 600 | cut the same way |
| `blast` | 1 000 | lowest-ranked caller lines dropped first; if the summary alone is over, its text is cut |
| `diff_stats` | 1 500 | file lines cut |
| `specs` | 2 400 | whole documents dropped from the end |

Values: `server/src/modules/brief/domain/constants.ts:16` (`SECTION_CAPS`). The input budget is 8 000 tokens for
system plus user message (`constants.ts:29`), the output limit 1 500 (`constants.ts:32`).

1. **Stage 1, caps** (`fit-input.ts:239`): each section over its cap is cut on its own and recorded as
   `section:<name>` / `cap`. The caps add up to 8 000 before the system prompt and the notes, so the total can
   still be over the budget.
2. **Stage 2, budget** (`fit-input.ts:287`): only while the total is still over 8 000, in this order, each step
   only if still over and each recorded as `section:<name>` / `budget`:
   1. spec documents, last first, down to none;
   2. the linked-issue body, down to the title;
   3. the PR description, down to the title;
   4. blast caller lines, lowest rank first, down to the summary and changed-symbol files;
   5. per-file diff statistics replaced by file counts per role.

   The code stops after step 5; nothing else (system prompt, title, intent, notes) is cut.

Two guards keep the tokenizer cheap on author text: a text longer than `cap × 8` characters is clipped before it
is counted (`constants.ts:51`, `MAX_CHARS_PER_TOKEN`), and `boundedCount` counts a run of more than 32
non-space characters in slices, because the BPE tokenizer is quadratic on one long run:
`server/src/modules/brief/domain/fit-input.ts:123` (`boundedCount`).

## Grounding

The answer is validated, then checked against the PR before storing: only references to the PR's own files and
to the blast files of this generation survive, and a line survives only if it is one the diff or the blast
shows: `server/src/modules/brief/domain/grounding.ts:71` (`groundAnswer`). A "hunk line" is a new-side added or
context line of a hunk: `server/src/modules/brief/domain/hunks.ts:9` (`hunkNewLines`).

| Reference | Rule |
|---|---|
| `review_focus` item, file not in the PR and not a blast file | dropped |
| `review_focus` item, PR file with a patch | kept only with a line that is a hunk line; a `null` or other line drops the item |
| `review_focus` item, PR file without a patch (binary, too large) | kept with `line: null` |
| `review_focus` item, blast-only file | kept; the line stays only if it is a caller line of that file, else `null` |
| risk `file_refs` entry, unknown file | removed |
| risk `file_refs` entry, no line, or file without a patch | kept as the bare path |
| risk `file_refs` entry with a line or range | kept as given if any line of it is a hunk line (PR file) or caller line (blast file); otherwise the bare path |
| a risk left with no `file_refs` | dropped |

Then the lists are cut to 6 risks and 8 review-focus items in the model's order (`constants.ts:34`).
`meta.dropped` holds how many each list lost to grounding **plus** the caps. A reference is
`path`, `path:line` or `path:start-end`: `server/src/modules/brief/domain/file-ref.ts:16` (`parseFileRef`).

## Model transport and the retry rule

The brief does not use `container.llm(id)`: it has its own gateway, built to be countable and bounded:
`server/src/modules/brief/infrastructure/sdk-brief-model.gateway.ts:79` (`SdkBriefModelGateway`).

- A fresh SDK client per call with `maxRetries: 0`, and every HTTP request goes through a wrapping `fetch`
  that counts it (`sdk-brief-model.gateway.ts:37`, `Transport`). The count is `meta.attempts` and the `attempts`
  log field.
- **At most 3 requests** (`constants.ts:42`, `MAX_HTTP_REQUESTS`). A request is repeated **only when it was
  sent and no response headers arrived** (a network failure), the call was not aborted, and fewer than 3
  were made. Pauses before the second and third request: 500 ms and 1 500 ms:
  `sdk-brief-model.gateway.ts:142` (`run`), `:22` (`BACKOFF_MS`).
- Any answer from the provider, including 4xx and 5xx, is **not** retried: it ends as `provider_error`, with the
  HTTP status in the log line when there is one.
- **No reprompt.** A bad answer (finish reason `length` / `max_tokens`, text that does not parse, or a schema
  mismatch) ends as `invalid_answer`. For OpenAI-compatible providers only a local repair (code fences,
  surrounding prose) is tried, never a second request: `sdk-brief-model.gateway.ts:237`
  (`parseWithRepair`). Together this makes exactly one model call per generation.
- OpenAI and OpenRouter: chat completions with a strict JSON schema; OpenRouter also asks for `usage.cost` and
  only providers that honour the schema and limits. Anthropic: a forced tool call `submit_brief`.
  `sdk-brief-model.gateway.ts:180` (`callOpenAiCompatible`), `:244` (`callAnthropic`).
- Cost is `usage.cost` when OpenRouter reports one, otherwise the price book / static table estimate, and
  `null` when the model is not priced: `sdk-brief-model.gateway.ts:217`, `server/src/composition.ts:113`.

The provider and model come from the workspace's Risk Brief setting (`risk_brief`, default `openrouter` /
`deepseek/deepseek-v4-flash`: `server/src/vendor/shared/contracts/platform.ts:60`). A missing key is a 500
`config_error` naming the provider, raised before any input is read:
`server/src/modules/brief/domain/errors.ts:26` (`providerKeyMissing`), `generate-pr-brief.ts:148`.

## Deadlines

| Limit | Value | Where |
|---|---|---|
| whole model call (retries and a slow body included) | 90 s | `constants.ts:38` (`CALL_DEADLINE_MS`); race in `sdk-brief-model.gateway.ts:123` |
| SDK's own timeout | 120 s, deliberately above 90 s so the SDK never ends a call first | `sdk-brief-model.gateway.ts:20` |
| linked-issue fetch | 10 s, one request | `constants.ts:40` (`ISSUE_DEADLINE_MS`); `server/src/modules/brief/infrastructure/deadline.ts:13` (`withDeadline`) |

On the 90 s deadline the call is aborted and the result is `cause: timeout` with 0 tokens and a `null` cost;
`attempts` keeps the requests made so far. A late answer is ignored: nothing is stored, and there is no second
log line. Timers go through the `Timer` port (`after(ms, signal)` resolves `true` when the time elapsed and
`false` when the signal aborted first), so tests drive them with a fake: `generate` in
`sdk-brief-model.gateway.ts:93`, `server/src/modules/brief/infrastructure/set-timeout.timer.ts:4`.

## Lock and rate limit

- **Lock.** One generation per PR at a time, held in memory: `server/src/modules/brief/infrastructure/in-memory-generation-locks.ts:7`
  (`tryAcquire`). It is taken after the PR is loaded and checked for files, so a 404 or 422 never holds it,
  and released in `finally` on every outcome (`generate-pr-brief.ts:112`, `:133`). A second `POST` for the same PR answers 409
  `brief_in_progress`. One API instance per database is assumed; the lock is not shared between processes.
- **Rate limit.** `POST` allows 5 requests per minute (`routes.ts:31`), on top of the global 120 per minute. The
  limit is on the route, so it counts across all PRs. The limiter runs before the handler, so a request that
  ends in 409 counts too (confirmed by the integration suite, per the implementer's report). The plugin is
  not registered when `nodeEnv` is `test`: `server/src/app.ts:117`. The extra requests answer 429
  `rate_limited` (`server/src/http/error-status.ts:47`, `codeForClientStatus`).

## Errors

| Status | Code | When |
|---|---|---|
| 404 | `not_found` | the PR is not in this workspace |
| 422 | `validation_error` | `:id` is not a uuid, or the PR has no stored changed files |
| 409 | `brief_in_progress` | another generation of this PR is running |
| 500 | `config_error` | no API key for the provider of the Risk Brief setting (`details.provider`) |
| 502 | `brief_generation_failed` | `details.cause` is `timeout`, `provider_error` or `invalid_answer` |
| 429 | `rate_limited` | more than 5 `POST` in a minute |

Codes and statuses: `server/src/http/error-status.ts:34`, `server/src/modules/brief/domain/errors.ts:6`.
A failed generation stores nothing and keeps the previous brief.

## The `brief:` log line

Every generation that got past the lock writes **exactly one** line, whatever the outcome (`info` on `ok`,
`warn` otherwise), with the message `brief: generation <outcome>`:
`server/src/modules/brief/application/generate-pr-brief.ts:343` (`log`). 404, 422, 409 and 429 are not
generations and write no `brief:` line.

| Field | Content |
|---|---|
| `prId` | the PR uuid |
| `provider`, `model` | the resolved setting; `null` if it failed before resolution |
| `tokensIn`, `tokensOut`, `costUsd` | provider usage; `0`, `0`, `null` when there was no usage (for example a timeout) |
| `attempts` | HTTP requests sent to the provider |
| `sectionTokens` | tokens of each section as sent; `null` if the failure came before fitting |
| `cuts` | `[{ section, stage }]` made by `fitInput` |
| `dropped` | `{ risks, reviewFocus }` removed by grounding and caps; `0`, `0` on a failure |
| `outcome` | `ok`, `timeout`, `provider_error`, `invalid_answer`, `config_error` or `error` (anything else, such as a storage failure) |
| `status` (optional) | HTTP status of a provider error answer |
| `finishReason` (optional) | the model's stop reason on an unusable answer |

The line carries no PR, issue, document or model text, and the gateway's errors carry no provider text.
`status` and `finishReason` are an addition to the fields the spec's NFR-06 lists. The separate warning
`brief-cache: stored brief does not parse` (PR id and zod paths and codes only) is not a generation line:
`server/src/modules/brief/application/get-pr-brief.ts:35`.

## Cache and staleness

- **One brief per PR.** It lives in `pr_brief` as one JSON document in the `PrBrief` contract shape
  (`server/src/db/schema/reviews.ts:93`, `prBrief`). A successful generation replaces it with one upsert by
  `pr_id`; the PR's ownership by the workspace is checked first:
  `server/src/modules/brief/infrastructure/drizzle-pr-brief.repository.ts:25` (`upsert`). A storage error is
  wrapped before it can reach a log, because the raw error carries the parameters (the model answer).
- **Stored with the brief** (`meta`): `head_sha`, `files_fingerprint`, `generated_at`, provider, model, tokens,
  `cost_usd`, `attempts`, `missing_inputs` and `dropped`: `server/src/modules/brief/domain/brief.ts:61`
  (`BriefMeta`).
- **Stale** means the PR moved on since the brief was made: the stored `head_sha` differs from the PR's current
  head SHA, **or** the stored `files_fingerprint` differs from the fingerprint of the current files:
  `get-pr-brief.ts:39`. `GET` still returns the brief with `stale: true`; nothing regenerates it. `POST` always
  answers `stale: false`.
- **`files_fingerprint`** is the SHA-256 of the files sorted by path, one JSON line each (`path`, additions,
  deletions, patch or empty string). It catches a changed file list when the head SHA did not move:
  `server/src/modules/brief/domain/fingerprint.ts:11` (`filesFingerprint`).
- **One consistent read.** The PR row and its files are read together in one repeatable-read, read-only
  transaction, so the inputs, the stored head SHA and the fingerprint come from one PR state; the blast and the
  intent are read separately and a mismatch is accepted:
  `server/src/modules/brief/infrastructure/drizzle-pull-snapshot.reader.ts:22` (`read`).
- `GET` computes staleness from the same full read, so it loads every patch of the PR (no model, no network).
- A stored row that does not parse answers `brief: null`, `stale: false`.

## Pitfalls

- `server/src/modules/brief/domain/constants.ts` holds the limits, except the 120 s SDK timeout and the retry
  pauses, which are private to the gateway.
- Never log the answer, the inputs or a raw Drizzle error from this module.
