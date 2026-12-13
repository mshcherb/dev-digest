## Development Plan: PR Why + Risk Brief
Status: ready
Spec: specs/2026-12-07-pr-brief/spec.md (SPEC-02)

### Acceptance criteria (from the spec)
- AC-01: "PR Brief" section with "No brief yet" and "Generate brief" above Intent and Blast cards when no brief is stored
- AC-02: skeleton and no Generate button while the stored brief loads
- AC-03: Generate / refresh sends exactly one request; skeleton over the brief's own parts only
- AC-04: Generate and refresh disabled while a generation is pending
- AC-05: after success: banner summary, Intent card with Risk areas, Blast card, full-width Review focus card
- AC-06: Review focus counter equals the number of items shown
- AC-07: risk icon coloured by severity (three colours), title, first file reference in monospace
- AC-08: focus item as `file:line — reason` or `file — reason`, stored order
- AC-09: expand shows explanation and all references
- AC-10: second activation hides them
- AC-11: Risk areas shown while the Intent card is empty, computing or failed
- AC-12: "No notable risks flagged." when there are no risks
- AC-13: "no review focus items" message when the list is empty
- AC-14: banner shows newest review's verdict, findings count, blockers, PR score
- AC-15: banner shows brief summary, refresh button at the right, brief cost and tokens
- AC-16: null cost → tokens only
- AC-17: no review → banner without verdict, counts or score
- AC-18: "Missing data" notice names each missing, degraded or cut input with its reason
- AC-19: each missing / cut input is a trusted line in the model input
- AC-20: every brief string from the `brief` message namespace
- AC-21: risk rows, expand controls, references and focus items are keyboard buttons; aria-expanded; severity as text
- AC-22: GET returns the stored brief and `stale`, no model call
- AC-23: GET without a stored brief → `brief: null`, `stale: false`
- AC-24: unparseable stored brief → `brief: null` and a log line with PR id, no stored text
- AC-25: POST collects inputs and makes exactly one model call with the AC-35/AC-36 model
- AC-26: answer validated against `{summary, risks[], review_focus[]}`, flat risks mapped into the `Risks` wrapper
- AC-27: grounded answer stored as the only brief, returned with `stale: false`
- AC-28: reopen / reload shows the stored brief, no Generate button, no model call
- AC-29: refresh success replaces the shown brief
- AC-30: stored meta: head SHA, time, provider, model, tokens, cost or null, attempts, missing inputs, dropped counts
- AC-31: `PrBrief` extended in both shared copies; intent / blast / history optional; copies identical
- AC-32: head SHA differs → `stale: true`, no model call
- AC-33: stale brief shown with "Outdated" and refresh; no automatic generation
- AC-34: PR detail refresh reads the stale flag again
- AC-35: Risk Brief setting provider / model used
- AC-36: no setting → `openrouter` / `deepseek/deepseek-v4-flash`, shown as default in Settings
- AC-37: description, files and head SHA from one consistent PR state; blast mismatch accepted
- AC-38: stored intent only, no intent computation
- AC-39: stale intent used, "intent outdated" recorded
- AC-40: no intent → "intent not available", continue
- AC-41: blast summary, changed-symbol files and caller files from the prebuilt index, no model
- AC-42: degraded blast with data → used, recorded partial with reason
- AC-43: blast without data → "blast radius unavailable" with reason, continue
- AC-44: per file path, additions, deletions, Smart Diff role; no hunk body
- AC-45: PR title and description sent
- AC-46: empty description → "no description"
- AC-47: first `#N` issue fetched at generation time
- AC-48: no `#N` → "no linked issue referenced"
- AC-49: issue fetch fails or exceeds NFR-09 → "linked issue unavailable", continue
- AC-50: specs of all enabled agents (direct + linked enabled skills), PR repo only, agents by name, first position wins
- AC-51: unreadable document left out, path and reason recorded
- AC-52: no clone / unreadable clone → "specs unavailable: repository not cloned"
- AC-53: cap stage then budget stage, system prompt never cut, cuts in meta and log
- AC-54: file reference kept only for a PR file or blast file (exact path)
- AC-55: focus item on a patched PR file kept only with a hunk line
- AC-56: focus item on a PR file without patch kept with line null
- AC-57: focus item on a blast-only file kept, line only if it is a caller line
- AC-58: risk refs read as `path`, `path:line`, `path:start-end` (range → start)
- AC-59: risk reference with an invalid path removed
- AC-60: invalid line part removed (range with a hunk line kept whole; blast-only caller-line rule)
- AC-61: risk without references dropped
- AC-62: first 6 risks and first 8 focus items kept
- AC-63: dropped counts in meta and log line
- AC-64: focus item click on a diff file pushes `?tab=diff&file=&line=` and opens Files changed
- AC-65: Files changed opens group and card, scrolls the line below the sticky header, highlights it
- AC-66: jump held while Smart Diff grouping loads
- AC-67: jump in the flat list for Original order or failed grouping
- AC-68: highlight persists while the URL holds file and line
- AC-69: Back after a jump shows Overview
- AC-70: risk title / reference click navigates (title → first reference)
- AC-71: blast-only file click → stay on Overview, "File not in this PR's diff"
- AC-72: unknown file in the URL → no highlight, no error
- AC-73: unrendered line in the URL → open and scroll to file, no highlight, no error
- AC-74: focus item without line → card open and scrolled, no line highlight
- AC-75: no API key → 500 `config_error` naming the provider, no call, nothing stored
- AC-76: UI message names the provider with a link to Settings
- AC-77: timeout / provider error / unknown model → 502 `brief_generation_failed` with `cause`
- AC-78: invalid or truncated answer → no re-ask, 502 `invalid_answer`, nothing stored
- AC-79: UI message per `cause` with Retry, earlier brief kept
- AC-80: no changed files → 422 `validation_error`, no call; UI message
- AC-81: overlapping generation for the same PR → 409 `brief_in_progress`, one call
- AC-82: UI message for `brief_in_progress`
- AC-83: more than 5 POSTs per minute across PRs → 429 `rate_limited`
- AC-84: UI message to wait and retry
- AC-85: PR of another workspace → 404 on both routes
- AC-86: malformed id → 422 on both routes
- AC-87: brief load failure → error state with Retry; Intent and Blast keep working
- AC-88: answer after a timeout discarded, nothing stored, no second log line
- NFR-01: 1 model call per generation, 0 for GET and input reads
- NFR-02: ≤ 8 000 input tokens, each section within its cap
- NFR-03: 1 500 output tokens cap
- NFR-04: ≤ 3 HTTP requests per generation for openai, anthropic, openrouter; count stored as `attempts`
- NFR-05: no hunk body text sent
- NFR-06: exactly one `brief:` log line per generation with the listed fields and no input text
- NFR-07: brief text rendered without executing HTML or script
- NFR-08: 90 s limit over the whole call (incl. retries and slow body) → `timeout`, lock released
- NFR-09: ≤ 10 s on the issue fetch, no retries, then "linked issue unavailable"

### Scope
In: contracts in both copies of `@devdigest/shared` (`brief.ts`, `platform.ts` default, `adapters.ts` `GitHubClient.fetchIssueOnce`); `client/src/lib/feature-models.ts`; read facades in intent, blast, reviews (Smart Diff roles) and project-context (workspace-wide attached documents); new server module `server/src/modules/brief/` (domain, application, infrastructure incl. its own transport-counted model gateway, http, `index.ts`, one entry in `composition.ts`); two new error codes; client hooks, Overview brief block (banner, missing-data notice, states, Risk areas, Review focus), Files changed deep link and line highlight; integration suites; one e2e flow; docs.
Out of scope: DB migration (table `pr_brief` exists since `0000_init` with `pr_id`, `json`; spec says none); `reviewer-core` (spec: not involved); MCP tool; Prior PRs inside the brief; automatic regeneration; run trace for the brief; UX proposals P1–P5; changes to the existing `LLMProvider` adapters (`openai.ts`, `anthropic.ts`, reviewer-core `OpenRouterProvider`).

### Context used
- specs/2026-12-07-pr-brief/spec.md — all 88 AC and 9 NFR, Definitions (budget, caps, two-stage fitting, attempts), data flow, contracts, error codes, untrusted inputs.
- specs/2026-12-07-project-context/plan.md — structure model; module ring layout; e2e and test conventions.
- specs/2026-12-07-pr-brief/plan-review.md — findings 1–15 and the user's decisions (2026-12-08, «Да, все с рекомендациями»): 1–14 applied as proposed; 1 = files fingerprint in meta, mismatch counts as stale; 12 = lower-case `k` as in the spec; 15 needs no change.
- server/src/platform/structured.ts — re-exports `toJsonSchema`, `parseWithRepair` from reviewer-core (local repair, reused by the gateway); server/src/platform/price-book.ts:34 — `PriceBook.estimate`.
- CLAUDE.md (root), server/CLAUDE.md, client/CLAUDE.md, reviewer-core/CLAUDE.md, e2e/CLAUDE.md — two shared copies, onion rules, facades only through `composition.ts`, `IdParams`, single `wrapUntrusted` defence without keyword scanning, e2e without keys and without model output, next free flow number `10`.
- docs/adr/0001 and 0002 (via `onion-architecture`, `frontend-architecture`) — ring placement, promotion rule, named exports.
- server/src/modules/blast/{index.ts,application/*,http/routes.ts,domain/blast-map.ts} — ring pattern; `GetPrBlastRadius` reads the index without a model; `BlastMap` has `degraded`, `reason`, `downstream[].callers[{file,line}]`, group `rank`; no facade today.
- server/src/modules/intent/{index.ts,application/get-pr-intent.ts,application/ports.ts,infrastructure/llm-intent.extractor.ts,infrastructure/drizzle-pull-evidence.reader.ts,infrastructure/intent-store.error.ts,domain/sanitize.ts} — `GetPrIntent` reads stored intent + `stale` without network; facade has only `forReview` (computes); `breakUntrustedDelimiters` pattern; store-error wrapper pattern.
- server/src/modules/reviews/{index.ts,application/ports.ts,domain/smart-diff.ts} — `classifyFile(path)` is a pure path rule; facade only `reapStaleRuns`.
- server/src/modules/project-context/{index.ts,application/ports.ts,application/collect-run-context.ts,domain/effective-documents.ts} — `collectForRun` per agent; `mergeEffective`; `DocumentSource.read` skip reasons; `AgentLookup` lacks `listEnabled`.
- server/src/modules/agents/index.ts + repository.ts — `listEnabled` returns enabled agents (no order) with `name`.
- server/src/modules/settings/{index.ts,feature-models.ts} — `resolveFeatureModel(workspaceId, 'risk_brief')`.
- server/src/vendor/shared/contracts/{brief.ts,platform.ts} and client copies — `PrBrief` placeholder, `FEATURE_MODELS.risk_brief` = `openai` / `gpt-4.1` today.
- server/src/adapters/github/octokit.ts — `getIssue` wraps `withRetry` (4 tries) + 30 s; `resolveLinkedIssue` regex `/(?:closes|fixes|resolves)?\s*#(\d+)/i`.
- server/src/adapters/llm/{openai.ts,anthropic.ts}, reviewer-core/src/llm/openrouter.ts, server/src/platform/resilience.ts, server/src/platform/container.ts — openai adapter = `withRetry` (up to 4) around SDK calls with SDK `maxRetries` default 2 → up to 12 HTTP requests; openrouter SDK `maxRetries: 2`, `timeout` stops after headers; anthropic same pattern; `StructuredResult.attempts` counts reprompts, not HTTP requests → none of them can satisfy NFR-04 / NFR-08 / AC-30 `attempts`.
- server/node_modules/openai/index.d.ts:66 and server/node_modules/@anthropic-ai/sdk/index.d.ts:48 — both SDK clients accept a `fetch` option (transport injection for counting and for tests).
- server/src/app.ts — `@fastify/rate-limit` registered only when `nodeEnv !== 'test'`; route `config.rateLimit` pattern; validation → 422; 429 → `rate_limited` via `codeForClientStatus`.
- server/src/kernel/errors.ts, server/src/http/error-status.ts — code-only errors; `config_error` 500, `validation_error` 422, `rate_limited` 429.
- server/src/modules/pulls/{routes.ts,infrastructure/drizzle-pull-detail.repository.ts} — detail refresh writes PR row + files in one transaction locking the row first.
- server/src/db/schema/reviews.ts:93 — `prBrief` (`pr_id` PK FK cascade, `json` jsonb).
- server/src/platform/config.ts, server/src/adapters/tokenizer/index.ts, server/src/platform/prompt.ts (`wrapUntrusted` re-export), server/src/adapters/mocks.ts (`MockGitHubClient`, `MockSecretsProvider`).
- server/test/settings-models.it.test.ts:54 — asserts the old `risk_brief` default.
- client/src/app/repos/[repoId]/pulls/[number]/{page.tsx,_components/OverviewTab/*,_components/DiffTab/*,_components/VerdictBanner/*,_components/ReviewRunAccordion/helpers.ts,constants.ts} — `setParam` uses `router.replace`; Overview cards; DiffTab order / grouping states; `useDiffOpenState`; `VERDICT_META`; `countBlockers`.
- client/src/components/diff-viewer/{DiffViewer,FileCard,CodeLine}.tsx — no line anchors or highlight today.
- client/src/lib/{api.ts,format.ts,hooks/intent.ts,hooks/blast.ts,feature-models.ts,shared-imports.test.ts}, client/src/test/render.tsx (`brief` namespace already registered), client/messages/en/brief.json.
- e2e/specs/{02,07}*.flow.json, e2e/insights.md — flow format; label changes break `wait --text`; uppercase SectionLabel text; opening #482 already triggers the intent request.
- .claude/skills/run-plan/scripts/lib.mjs — coverage check reads explicit IDs in `covers:` and the first column of Traceability.
- server/insights.md — "a zod response schema drops unknown fields…", "the openai SDK `timeout` stops counting once response headers arrive", "the intent evidence reader can mix two PR refreshes" (use one repeatable-read transaction), "an invalid `:id` answers 422", "a new LLM step … makes integration suites use the developer's real keys", "`pnpm typecheck` does not type-check `server/test/**`", "server unit tests that call `buildApp` write to the dev database", "`import type` cycles still fail `pnpm arch:check`", "`adapters/mocks.ts` must not import npm-dependent server files", "PR-list SCORE and FINDINGS use different bases", "delete + insert in one transaction…".
- client/insights.md — "`scrollIntoView` … scrolls the app shell", "sticky content on the PR page must offset by the published header height", "`src/test/render.tsx` lists message namespaces explicitly", "`Module not found …/findings.js`" (type-only shared imports), "`vendor/shared` has drifted", "mixing `border` shorthand with `borderColor`", "`mockApi` routes match the URL path only".
- e2e/insights.md — "a new flow needs a row in two docs", "`wait --text` sees CSS-transformed text", "opening seeded PR #482 asks for a paid intent computation".
- insights.md (root) — "test-writer and doc-writer cannot write into a new package" (no new package here).

### Constraints
- New server module `server/src/modules/brief/` in rings (`domain/`, `application/`, `infrastructure/`, `http/`, `index.ts`) + one entry in `src/composition.ts`; `pnpm arch:check` and `check-layers.mjs` clean — onion-architecture, server/CLAUDE.md.
- `domain/` imports only own domain and `kernel/` (no zod, no shared contracts, no `node:*`); wrapping and token counting reach the domain as function parameters — onion-architecture.
- Use cases take named ports, never `Container`; ports take `workspaceId` first; cross-module reads only through facades passed by `composition.ts`, declared structurally in `brief/application/ports.ts` — server/CLAUDE.md.
- Every route declares `params` and `response`; the response schema lists every `meta` field (insight) — onion-architecture, server insight.
- New error codes in `kernel/errors.ts` and `http/error-status.ts` in the same change: `brief_in_progress` 409, `brief_generation_failed` 502 — spec, server/CLAUDE.md.
- Contract changes go to both `server/src/vendor/shared` and `client/src/vendor/shared`; `brief.ts` copies byte-identical after the change — root CLAUDE.md, AC-31.
- Client imports `@devdigest/shared` with `import type` only; registry defaults mirrored in `client/src/lib/feature-models.ts` — client insight, `src/lib/shared-imports.test.ts`.
- Client placement per `frontend-architecture`; strings only in `client/messages/en/brief.json` (and existing namespaces); `src/lib/architecture.test.ts` passes.
- No keyword scanning of untrusted text; untrusted inputs wrapped with `wrapUntrusted` and every closing-delimiter spelling broken (`/<(?=\s*\/\s*untrusted)/gi`) — reviewer-core/CLAUDE.md, spec "Untrusted inputs".
- Drizzle write errors wrapped so statement parameters (author / model text) never reach logs — server/CLAUDE.md gotcha.
- No migration; applied migrations untouched — spec, root CLAUDE.md.
- Server vitest commands start with `DATABASE_URL=postgres://devdigest:devdigest@127.0.0.1:1/devdigest`; `*.it.test.ts` for suites using `test/helpers/pg.ts`; every `buildApp` in brief suites passes `secrets: new MockSecretsProvider({...fake keys})`, `github: new MockGitHubClient(...)` and the brief transport double — server/CLAUDE.md, server insights.
- e2e flows use no API key and never click Generate (the e2e stack reads the developer's secrets) — e2e/CLAUDE.md, e2e insight.
- Implementer works on branch `feat/hw5-pr-brief`; no commit, push, branch switch or worktree; commit groups are applied by `/run-plan`.

### Affected modules and contracts
- `@devdigest/shared` `contracts/brief.ts` (both copies, identical):
  - `ReviewFocusItem = { file: string, line: z.number().int().nullable(), reason: string }`
  - `MissingInput = { input: string, reason: string }`
  - `PrBriefMeta = { head_sha: string, files_fingerprint: string, generated_at: string (ISO), provider: string, model: string, tokens_in: int, tokens_out: int, cost_usd: number | null, attempts: int, missing_inputs: MissingInput[], dropped: { risks: int, review_focus: int } }`
  - `files_fingerprint` (plan-review finding 1, user decision): SHA-256 hex of the canonical list of the files used (sorted by path; per file `path`, `additions`, `deletions`, `patch` or empty), computed the same way for the stored brief and for the PR's current `pr_files`. `stale = meta.head_sha !== current head_sha OR meta.files_fingerprint !== fingerprint(current pr_files)`. Reason: the repo PR-list sync (`server/src/modules/pulls/routes.ts`, `GET /repos/:id/pulls`) updates `head_sha` without touching `pr_files`, so the head SHA alone cannot prove which files a brief was built from.
  - `PrBrief = { summary: string, risks: Risks, review_focus: ReviewFocusItem[], meta: PrBriefMeta, intent?: Intent, blast?: BlastRadius, history?: PrHistory }`
  - `PrBriefResponse = { brief: PrBrief | null, stale: boolean }`
  - `BriefFailureCause = z.enum(['timeout','provider_error','invalid_answer'])` (error `details.cause`)
- `@devdigest/shared` `contracts/platform.ts` (both copies) and `client/src/lib/feature-models.ts`: `risk_brief` default `openrouter` / `deepseek/deepseek-v4-flash`.
- `@devdigest/shared` `adapters.ts` (both copies): `GitHubClient.fetchIssueOnce(repo, n, opts: { signal: AbortSignal }): Promise<IssueMeta>` (one HTTP request, no retry, no throttle retry); implemented in `OctokitGitHubClient` and `MockGitHubClient`.
- `kernel/errors.ts`, `http/error-status.ts`: `brief_in_progress` 409, `brief_generation_failed` 502.
- intent facade: `readStored(workspaceId, prId)` → `{ intent, inScope, outOfScope, stale } | null` (uses `GetPrIntent`; never computes).
- blast module: new `facade.radiusFor(workspaceId, prId)` → `BlastMap` (uses `GetPrBlastRadius`).
- reviews facade: `classifyPaths(paths)` → `{ path, role }[]` (Smart Diff `classifyFile`).
- project-context facade: `collectForWorkspace(workspaceId, repoId)` → `{ clone: 'ok' | 'not_cloned', documents: {path,text}[], skipped: {path, reason}[] }`; `AgentLookup.listEnabled` added to its ports.
- New module `brief` — routes `GET /pulls/:id/brief`, `POST /pulls/:id/brief` (rate limit 5 / minute per client, route-level); no facade.
- `composition.ts` — builds blast facade, brief module, `ModuleOverrides.brief` (test doubles: `fetch`, `timer`, `logger`).
- Table `pr_brief` — upsert by `pr_id` of the contract JSON; no schema change.
- client — `src/lib/hooks/brief.ts`; Overview components; `IntentCard` `riskAreas` slot; `DiffTab` deep link; `components/diff-viewer` `highlight`; `page.tsx` navigation; `pulls/[number]/review-summary.ts` (promoted); `messages/en/brief.json`.
- e2e — new flow `10-pr-brief.flow.json`.

`missing_inputs` vocabulary (load-bearing: server writes it, client renders it from messages, model gets it as trusted lines):

| input | reason | when |
|---|---|---|
| `intent` | `not_available` | no stored intent or read failed (AC-40) |
| `intent` | `outdated` | stored intent stale (AC-39) |
| `blast_radius` | `partial:<degraded reason>` | degraded with symbols or callers (AC-42) |
| `blast_radius` | `unavailable:<degraded reason or read_failed>` | degraded without data, or read threw (AC-43) |
| `linked_issue` | `not_referenced` | no `#N` (AC-48) |
| `linked_issue` | `unavailable` | fetch failed, no token, or > 10 s (AC-49) |
| `description` | `empty` | blank body (AC-46) |
| `specs` | `none_attached` | no effective document (AC-18) |
| `specs` | `not_cloned` | no clone or unreadable clone (AC-52) |
| `spec_document:<path>` | `missing` / `unreadable` / `too_large` / `refused` | document skipped (AC-51) |
| `section:<name>` | `cap` / `budget` | section cut (AC-53); names `pr_text`, `linked_issue`, `intent`, `blast`, `diff_stats`, `specs` |

Trusted lines (AC-19; plan-review finding 2): built only from a fixed vocabulary, never from repository-, author- or model-chosen text. `cut: <section name> (<cap|budget>)` for sections; `not available: <input> (<reason code>)` for `intent`, `blast_radius`, `linked_issue`, `description`, `specs`; skipped documents are summarised as one line `not available: N spec documents skipped (missing: a, unreadable: b, too_large: c, refused: d)` with counts only. Document paths appear only inside the wrapped `specs` block (and in `meta.missing_inputs`, which the client renders as text). Every `wrap(label, text)` label is a constant (`pr_text`, `linked_issue`, `intent`, `blast`, `diff_stats`, `spec_document`), never a path or a title, because `wrapUntrusted` puts the label into `source="…"` outside the protected body (`reviewer-core/src/prompt.ts`).

Section caps (tokens, `domain/constants.ts`): system ≤ 1 000 (never cut), `pr_text` 1 500, `linked_issue` 1 000, `intent` 600, `blast` 1 000, `diff_stats` 1 500, `specs` 2 400; input budget 8 000; output 1 500; ≤ 6 risks, ≤ 8 focus items; call deadline 90 000 ms; issue deadline 10 000 ms; ≤ 3 HTTP requests.

### Steps
1. Contracts: extend `PrBrief` in both copies of `contracts/brief.ts` with the shapes above (`intent`, `blast`, `history` become optional; `Risks` unchanged) and add `ReviewFocusItem`, `MissingInput`, `PrBriefMeta`, `PrBriefResponse`, `BriefFailureCause`; make the two files byte-identical. Change `risk_brief` default to `openrouter` / `deepseek/deepseek-v4-flash` in both `contracts/platform.ts` and `client/src/lib/feature-models.ts`; re-export the new types from `client/src/lib/types.ts`. `PrBriefMeta` includes `files_fingerprint` (see "Affected modules and contracts"). Add fixture `server/test/fixtures/pr-brief.json` (full brief, one focus item with `line: null`, `cost_usd: null`; under `server/` so the server CI path filter sees it, plan-review finding 11) read by the server contract test and by a new client contract test that imports the client copy by relative path and reads the fixture with `readFileSync('../../../server/test/fixtures/pr-brief.json')`. Add a permanent server test that reads both `contracts/brief.ts` files and asserts they are byte-identical. Update `server/test/settings-models.it.test.ts:54` to the new default (known effect of AC-36) and add a case to `client/src/lib/feature-models.test.ts`.
   covers: AC-26, AC-30, AC-31, AC-36
   files: server/src/vendor/shared/contracts/brief.ts (existing), client/src/vendor/shared/contracts/brief.ts (existing), server/src/vendor/shared/contracts/platform.ts (existing), client/src/vendor/shared/contracts/platform.ts (existing), client/src/lib/feature-models.ts (existing), client/src/lib/feature-models.test.ts (existing), client/src/lib/types.ts (existing), server/test/fixtures/pr-brief.json (new), client/src/lib/brief-contract.test.ts (new), server/test/contracts.test.ts (existing), server/test/shared-brief-copies.test.ts (new), server/test/settings-models.it.test.ts (existing)
   skills: zod, typescript-expert
   insights: server/insights.md — "a zod response schema drops unknown fields and 500s on a type mismatch"; client/insights.md — "`vendor/shared` has drifted from the server copy", "`Module not found …/findings.js`"
   verify: `cd server && DATABASE_URL=postgres://devdigest:devdigest@127.0.0.1:1/devdigest pnpm exec vitest run test/contracts.test.ts test/shared-brief-copies.test.ts` → pass incl. `AC-31: the shared fixture parses`, `AC-31: a PrBrief without intent, blast and history parses`, `AC-31: server and client brief.ts are byte-identical`, `AC-26: risks is the Risks wrapper`; `cd client && pnpm exec vitest run src/lib/brief-contract.test.ts src/lib/feature-models.test.ts` → pass incl. `AC-36: risk_brief defaults to openrouter / deepseek/deepseek-v4-flash`; `diff server/src/vendor/shared/contracts/brief.ts client/src/vendor/shared/contracts/brief.ts` → no output
   depends on: none

2. Bounded issue fetch port: add `fetchIssueOnce(repo, n, { signal })` to `GitHubClient` in both `adapters.ts` copies. In `OctokitGitHubClient` implement it with a dedicated Octokit instance built with `retry: { enabled: false }` and `throttle: { enabled: false }`, calling `issues.get` with `request: { signal }` and no `withRetry` / `withTimeout` (the caller owns the deadline); add an optional constructor option `{ fetch?: typeof fetch }` passed as `request.fetch` so tests can count requests. In `MockGitHubClient` add option `issueOnce?: (repo, n, signal) => Promise<IssueMeta>` (default: same stub as `getIssue`) and record `{ method: 'fetchIssueOnce', repo, number }` in `reads`. `getIssue` stays unchanged.
   covers: AC-47, AC-49, NFR-09
   files: server/src/vendor/shared/adapters.ts (existing), client/src/vendor/shared/adapters.ts (existing), server/src/adapters/github/octokit.ts (existing), server/src/adapters/mocks.ts (existing), server/test/github-issue-once.test.ts (new)
   skills: typescript-expert
   insights: server/insights.md — "`adapters/mocks.ts` must not import npm-dependent server files"
   verify: `cd server && DATABASE_URL=postgres://devdigest:devdigest@127.0.0.1:1/devdigest pnpm exec vitest run test/github-issue-once.test.ts` → pass with `NFR-09: a 500 answer is one request and rejects`, `NFR-09: a 429 / secondary rate limit answer is one request`, `NFR-09: a network error is one request`, `AC-49: an aborted signal rejects without a second request`, `AC-47: title and body are returned`; `pnpm typecheck` → 0 errors
   depends on: none

3. Read facades for the brief (no model anywhere): intent `IntentFacade.readStored(workspaceId, prId)` → `GetPrIntent` mapped to `{ intent, inScope, outOfScope, stale } | null`, never computes; blast `BlastModule.facade = { radiusFor(workspaceId, prId) }` delegating to `GetPrBlastRadius`; reviews `ReviewsFacade.classifyPaths(paths)` → `paths.map(p => ({ path: p, role: classifyFile(p) }))`. No `composition.ts` change yet (wired in step 17). Each facade gets a direct unit test (plan-review finding 10): `createIntentModule` builds Drizzle inside, so the `readStored` body becomes the exported function `readStoredIntent(getPrIntent, workspaceId, prId)` in intent `application/read-stored-intent.ts` (never throws: an error → null), tested with the fakes of `intent-use-cases.test.ts`; `radiusFor` only delegates to `GetPrBlastRadius`, so `blast-use-case.test.ts` gets one case asserting the use case reads the index once and has no model port.
   covers: AC-38, AC-39, AC-40, AC-41, AC-42, AC-43, AC-44
   files: server/src/modules/intent/index.ts (existing), server/src/modules/intent/application/read-stored-intent.ts (new), server/src/modules/blast/index.ts (existing), server/src/modules/reviews/index.ts (existing), server/test/reviews-classify-paths.test.ts (new), server/test/intent-use-cases.test.ts (existing), server/test/blast-use-case.test.ts (existing)
   skills: onion-architecture
   insights: server/insights.md — "`import type` cycles still fail `pnpm arch:check`"
   verify: `cd server && DATABASE_URL=postgres://devdigest:devdigest@127.0.0.1:1/devdigest pnpm exec vitest run test/reviews-classify-paths.test.ts test/blast-use-case.test.ts test/intent-use-cases.test.ts` → pass incl. `AC-44: classifyPaths gives the same role as the Smart Diff grouping for every fixture path`, `AC-39: readStoredIntent returns the stale flag`, `AC-40: readStoredIntent returns null without an intent and never calls an extractor`, `AC-41: the blast read makes no model call (no LLM port exists)`; `pnpm typecheck` → 0 errors (end-to-end behaviour also in step 18)
   depends on: none

4. Project-context workspace read: add `listEnabled(workspaceId): Promise<{ id: string; name: string }[]>` to `AgentLookup` (agents facade already satisfies it); domain `orderAgentsByName(agents)` (lower-cased name by code point, then id) and `mergeAcrossAgents(perAgent)` (first position wins) in `domain/effective-documents.ts`; use case `CollectWorkspaceDocuments.execute({ workspaceId, repoId })`: repo of the workspace (else `not_cloned`), clone path null / missing / unreadable → `{ clone: 'not_cloned', documents: [], skipped: [] }`; for each enabled agent in that order: own attachments of this repo then `promptSkillsFor` skills' attachments (`mergeEffective`), merged across agents; each read with `DocumentSource.read` (skip reasons mapped to `missing` / `unreadable` / `too_large` / `refused`); no budget, no tokens. Expose `collectForWorkspace` on `ProjectContextFacade`.
   covers: AC-50, AC-51, AC-52
   files: server/src/modules/project-context/application/ports.ts (existing), server/src/modules/project-context/domain/effective-documents.ts (existing), server/src/modules/project-context/application/collect-workspace-documents.ts (new), server/src/modules/project-context/index.ts (existing), server/test/project-context-domain.test.ts (existing), server/test/project-context-use-cases.test.ts (existing)
   skills: onion-architecture, typescript-expert
   insights: server/insights.md — "a real fixture clone for project-context tests without git"
   verify: `cd server && DATABASE_URL=postgres://devdigest:devdigest@127.0.0.1:1/devdigest pnpm exec vitest run test/project-context-domain.test.ts test/project-context-use-cases.test.ts` → pass incl. `AC-50: agents "beta", "Alpha", "alpha"(id b) are merged in name-then-id order and a shared path keeps its first position`, `AC-50: a disabled agent and another repository's attachment contribute nothing`, `AC-50: a document attached only to a linked enabled skill of an enabled agent is included at the skill's position`, `AC-50: a document attached only to a disabled (or unlinked) skill is not included`, `AC-51: a deleted document is skipped with path and reason missing`, `AC-52: clone_path null, missing directory and unreadable directory → not_cloned`
   depends on: none

5. Client data hooks `client/src/lib/hooks/brief.ts`: `briefKeys` (`detail`, `generate`); `usePrBrief(prId, prUpdatedAt)` — GET `/pulls/:id/brief`, enabled once `prUpdatedAt > 0`, invalidated when `prUpdatedAt` changes (same pattern as `usePrIntent`), `meta: { silent: true }`; `useGeneratePrBrief(prId)` — POST with `mutationKey`, `generate()` is a no-op while one is pending, `onSuccess` writes the response into the detail cache, exposes `isPending` (`useIsMutating`) and the last error (`useMutationState`); never POSTs by itself.
   covers: AC-02, AC-03, AC-23, AC-28, AC-29, AC-33, AC-34
   files: client/src/lib/hooks/brief.ts (new), client/src/lib/hooks/brief.test.tsx (new)
   skills: react-best-practices, react-testing-library, frontend-architecture
   insights: client/insights.md — "`mockApi` routes match the URL path only, not the query string"
   verify: `cd client && pnpm exec vitest run src/lib/hooks/brief.test.tsx` → pass with `AC-03: two generate() calls during a held POST send one request`, `AC-23: brief null is returned as is`, `AC-28: a stored brief causes no POST`, `AC-33: a stale brief causes no POST`, `AC-29: a successful POST replaces the cached brief`, `AC-34: a new prUpdatedAt sends a second GET`
   depends on: 1

6. Promote `countBlockers` from `ReviewRunAccordion/helpers.ts` to the route-level module `client/src/app/repos/[repoId]/pulls/[number]/review-summary.ts` (second consumer is the brief banner), add `newestReview(reviews)` (newest `kind === 'review'` by `created_at`) and `reviewBannerFacts(review, runSummary)` (plan-review finding 14): verdict, score, findings count = the review's findings, blockers = `runSummary?.blockers ?? countBlockers(findings)` (open CRITICAL findings not dismissed), where `runSummary` is the `usePrRuns` entry with `run_id === review.run_id` (the page already loads `prRuns`), exactly as `ReviewRunAccordion.tsx:54` does; move the tests, update the accordion import, delete the old helper file if empty.
   covers: AC-14, AC-17
   files: client/src/app/repos/[repoId]/pulls/[number]/review-summary.ts (new), client/src/app/repos/[repoId]/pulls/[number]/review-summary.test.ts (new), client/src/app/repos/[repoId]/pulls/[number]/_components/ReviewRunAccordion/{helpers.ts,helpers.test.ts,ReviewRunAccordion.tsx} (existing)
   skills: frontend-architecture
   insights: server/insights.md — "PR-list SCORE and FINDINGS use different bases" (newest `kind='review'` row, as the spec says)
   verify: `cd client && pnpm exec vitest run "src/app/repos/[repoId]/pulls/[number]/review-summary.test.ts" "src/app/repos/[repoId]/pulls/[number]/_components/ReviewRunAccordion"` → pass incl. `AC-14: newestReview picks the newest review row and ignores summaries`, `AC-14: blockers come from the run summary when present, else from open CRITICAL findings`, `AC-17: no review → null`
   depends on: none

7. Brief banner, missing-data notice and states (route-private under `OverviewTab/_components/`): `BriefBanner` (newest review verdict via `VERDICT_META`, findings count, blockers, `CircularScore` when a review exists — none of it otherwise; brief summary as plain text; ↻ refresh button at the right with an accessible name; cost line as the spec writes it, `$<usd> · <in>k→<out>k` with a lower-case `k` (plan-review finding 12, user decision): a new pure helper `formatBriefCost(cost, tokensIn, tokensOut)` in `OverviewTab/helpers.ts` (`formatUsd` for the money, thousands as `k` with one decimal, e.g. `6.1k→0.9k`; values below 1 000 as plain numbers), tokens only when `cost_usd` is null; `RunCostBadge` and `formatTokenFlow` stay unchanged; "Outdated" badge when stale); `MissingDataNotice` (one line per `missing_inputs` entry through pure helper `describeMissing(entry)` → message key + values); `BriefStatus` (loading skeleton without Generate; "No brief yet" + "Generate brief"; load error + Retry; skeleton over banner summary / Risk areas / Review focus while generating; buttons disabled while pending); `GenerationNotice` (pure helper `generationNoticeOf(error)` maps `config_error` → message naming `details.provider` (fallback: the error message) with a link to `/settings/api-keys`, `brief_generation_failed` → message per `details.cause` + Retry, `brief_in_progress`, `rate_limited`, `validation_error` → "This pull request has no changed files"). Add all strings to `client/messages/en/brief.json` (new keys only; existing keys kept). Add a test that renders the brief components with a stub `brief` message set (each value replaced by `⟦key⟧`) and asserts no literal English outside data.
   covers: AC-01, AC-02, AC-03, AC-04, AC-14, AC-15, AC-16, AC-17, AC-18, AC-20, AC-29, AC-33, AC-76, AC-79, AC-80, AC-82, AC-84, AC-87, NFR-07
   files: client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/{BriefBanner,MissingDataNotice,BriefStatus,GenerationNotice}/{*.tsx,*.test.tsx,styles.ts,index.ts} (new), client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/{helpers.ts,helpers.test.ts} (new), client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/brief-messages.test.tsx (new), client/messages/en/brief.json (existing)
   skills: frontend-architecture, react-best-practices, react-testing-library, next-best-practices
   insights: client/insights.md — "failed runs report 0/0 tokens, not null" (null cost ≠ $0), "mixing `border` shorthand with `borderColor`", "`src/test/render.tsx` lists message namespaces explicitly" (brief already listed); e2e/insights.md — "a UI label change breaks `wait --text`"
   verify: `cd client && pnpm exec vitest run "src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab"` → pass with `AC-01: …`, `AC-02: held GET shows a skeleton and never a Generate button`, `AC-03: …`, `AC-04: both buttons disabled during a held POST`, `AC-14: …`, `AC-15: summary, refresh and "$0.004 · 6.1k→0.9k"`, `AC-15: formatBriefCost formats 950, 6 100 and 12 345 tokens`, `AC-16: null cost shows tokens only ("6.1k→0.9k")`, `AC-17: …`, `AC-18: one line per missing input incl. spec path and section cut`, `AC-20: no literal English with stub messages`, `AC-33: Outdated label`, `AC-76: provider named and link to Settings`, `AC-79: cause message + Retry, earlier summary still shown`, `AC-80: …`, `AC-82: …`, `AC-84: …`, `AC-87: GET error shows Retry`, `NFR-07: <script> and <img onerror> in the summary render as text, no script or img element`
   depends on: 5, 6

8. Risk areas and Review focus: `RiskAreas` with `_components/RiskRow` (row = button with severity icon coloured by one of three design-system colours, severity word in the accessible name, title, first reference in monospace; separate expand button with `aria-expanded` showing explanation and all references as buttons; "No notable risks flagged." when empty) and `ReviewFocusCard` (full width, counter = items shown, items as buttons `file:line — reason` / `file — reason` in stored order, empty message). Pure helpers in `OverviewTab/helpers.ts`: `parseFileRef(ref)` (`path`, `path:line`, `path:start-end` → start line) and `navTargetOf(path, line, prFilePaths)` → `{ kind: 'diff', file, line }` or `{ kind: 'not_in_diff' }`. Components only call `onOpen(path, line)`; title opens the first reference.
   covers: AC-06, AC-07, AC-08, AC-09, AC-10, AC-12, AC-13, AC-20, AC-21, AC-64, AC-70, AC-71, AC-74, NFR-07
   files: client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/RiskAreas/{RiskAreas.tsx,RiskAreas.test.tsx,styles.ts,index.ts} (new), client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/RiskAreas/_components/RiskRow/{RiskRow.tsx,index.ts} (new), client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/ReviewFocusCard/{ReviewFocusCard.tsx,ReviewFocusCard.test.tsx,styles.ts,index.ts} (new), client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/{helpers.ts,helpers.test.ts} (existing after 7), client/messages/en/brief.json (existing)
   skills: frontend-architecture, react-best-practices, react-testing-library
   insights: client/insights.md — "vendored `SeverityBadge` has hard-coded English labels" (do not use it for text)
   verify: `cd client && pnpm exec vitest run "src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab"` → pass with `AC-06`, `AC-07: three severities, three distinct colours`, `AC-08: items with and without line keep stored order`, `AC-09`, `AC-10`, `AC-12`, `AC-13`, `AC-21: buttons reachable by Tab, Enter and Space activate, aria-expanded toggles, accessible name holds "high"`, `AC-58: parseFileRef reads the three forms` (helper), `AC-70: title calls onOpen with the first reference`, `AC-71: navTargetOf gives not_in_diff for a blast-only path`, `AC-74: an item without line calls onOpen(path, null)`, `NFR-07: HTML in titles, explanations and reasons renders as text`
   depends on: 7

9. Overview wiring: `OverviewTab` gets `reviews`, `prRuns` (for the banner blockers, step 6), `prFilePaths` and `onOpenFile(file, line)`; layout = PR Brief section (banner / status / notices / missing-data notice) on top, then the Intent + Blast row, then full-width Review focus card, then description. `IntentCard` gets an optional `riskAreas` slot rendered inside its card in every state (record, computing, empty, error). A click on a blast-only reference shows the `role="status"` message "File not in this PR's diff" and stays on Overview. In `page.tsx` pass the props and implement `onOpenFile` with `router.push` (not `replace`) to `?tab=diff&file=<path>[&line=<n>]`. Update `OverviewTab.test.tsx` and `page.test.tsx` routes for the new GET.
   covers: AC-01, AC-03, AC-05, AC-11, AC-34, AC-64, AC-70, AC-71, AC-87
   files: client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/{OverviewTab.tsx,OverviewTab.test.tsx,styles.ts} (existing), client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/IntentCard/{IntentCard.tsx,IntentCard.test.tsx} (existing), client/src/app/repos/[repoId]/pulls/[number]/{page.tsx,page.test.tsx} (existing)
   skills: frontend-architecture, react-best-practices, next-best-practices, react-testing-library
   insights: client/insights.md — "`RunStatus.onDone` fires only while the Findings tab is mounted" (brief query keyed by PR, not by tab)
   verify: `cd client && pnpm exec vitest run "src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab" "src/app/repos/[repoId]/pulls/[number]/page.test.tsx"` → pass with `AC-01: empty state above Intent and Blast`, `AC-03: generating keeps Intent and Blast content`, `AC-05: banner, Risk areas in Intent card, Blast card, full-width focus card after success`, `AC-11: Risk areas in empty, computing and error Intent states`, `AC-34: PR detail refetch with a new head SHA → GET again → Outdated`, `AC-64: click pushes ?tab=diff&file=…&line=…`, `AC-71: message shown, tab unchanged`, `AC-87: Intent and Blast render while GET /brief fails`
   depends on: 8

10. Brief domain foundation: `server/src/modules/brief/domain/constants.ts` (caps, budget, limits, deadlines listed above), `domain/brief.ts` (domain types: `BriefAnswer`, `GroundedBrief`, `BriefMeta`, `MissingInput`, `SectionName`, `PullSnapshot`), `domain/errors.ts` (`briefInProgress()` → `brief_in_progress`, `briefGenerationFailed(cause)` → `brief_generation_failed` with `details: { cause }`, `noChangedFiles()` → `ValidationError`, `providerKeyMissing(provider)` → `ConfigError` with the provider in message and `details: { provider }`); add both codes to `kernel/errors.ts` and `http/error-status.ts`.
   covers: AC-75, AC-77, AC-78, AC-80, AC-81
   files: server/src/modules/brief/domain/{constants.ts,brief.ts,errors.ts} (new), server/src/kernel/errors.ts (existing), server/src/http/error-status.ts (existing), server/test/brief-domain.test.ts (new)
   skills: onion-architecture, typescript-expert
   insights: server/insights.md — "an invalid `:id` answers 422 `validation_error`, not 400"
   verify: `cd server && DATABASE_URL=postgres://devdigest:devdigest@127.0.0.1:1/devdigest pnpm exec vitest run test/brief-domain.test.ts` → pass with `AC-81: brief_in_progress maps to 409`, `AC-77: brief_generation_failed maps to 502 with details.cause`, `AC-75: config error names the provider`, `AC-80: no changed files is validation_error (422)`; `pnpm typecheck` → 0 errors
   depends on: none

11. Grounding domain: `domain/hunks.ts` `hunkNewLines(patch)` (new-side numbers of added and context lines inside every hunk), `domain/file-ref.ts` `parseFileRef` (`path`, `path:line`, `path:start-end`), `domain/grounding.ts` `groundAnswer(answer, { prFiles: {path, patch|null}[], blast: { files: Set, callerLines: Map<path, Set<line>> } })` implementing AC-54–AC-62 in this order: path check (exact repo-relative, PR file wins over blast file), focus line rules (patched PR file: hunk line only, else drop; unpatched PR file: line null; blast-only: caller line or null), risk reference rules (invalid path removed; line part removed when no hunk / caller line; a range with ≥ 1 hunk line kept whole), risks without references dropped, then caps 6 / 8 in model order; returns `{ risks, reviewFocus, dropped: { risks, reviewFocus } }` (dropped = removed by grounding + by caps). `toBriefRisks` maps the flat answer `risks[]` into `{ risks: [...] }`.
   covers: AC-26, AC-54, AC-55, AC-56, AC-57, AC-58, AC-59, AC-60, AC-61, AC-62
   files: server/src/modules/brief/domain/{hunks.ts,file-ref.ts,grounding.ts} (new), server/test/brief-grounding.test.ts (new)
   skills: onion-architecture, typescript-expert
   insights: none
   verify: `cd server && DATABASE_URL=postgres://devdigest:devdigest@127.0.0.1:1/devdigest pnpm exec vitest run test/brief-grounding.test.ts` → pass with one test per criterion named as in the spec Verify lines: `AC-54: invented, PR and blast-only paths`, `AC-55: hunk line kept, outside line and null dropped`, `AC-56`, `AC-57`, `AC-58`, `AC-59`, `AC-60: range with one hunk line kept whole, range with none reduced, blast-only line rule`, `AC-61`, `AC-62: 9 risks and 12 items → 6 and 8`, `AC-26: flat risks become the Risks wrapper`
   depends on: 10

12. Input domain: `domain/linked-issue.ts` `firstIssueNumber(body)` (same pattern as `OctokitGitHubClient.resolveLinkedIssue`, test asserts both agree on fixtures); `domain/missing.ts` (constructors for the vocabulary table and `trustedNotes(missing)` → the trusted lines from the fixed vocabulary only: no path, title or other untrusted text, skipped documents as one counted line; plan-review finding 2); `domain/prompt.ts` (fixed `SYSTEM_PROMPT` ≤ 1 000 tokens: role, the data-not-instructions rule, the answer shape and limits, "reference only files and lines you were given"; section renderers: PR title + description, linked issue title + body, intent + scope, blast summary + changed-symbol files + caller files `path:line` by rank, diff stats `path +a −d role` per file or role counts, specs as one block per document with a `path` heading); `domain/fit-input.ts` `fitInput(sections, { count, wrap })` — cap stage (truncate at a line boundary + `[truncated]`; when the first line alone exceeds the cap — e.g. a one-line description — cut inside that line at a code-point boundary, still ending in `[truncated]`, plan-review finding 8; specs by whole documents, last first) then, only if the total > 8 000, budget steps 1–5 in order, each only as far as needed; returns `{ system, user, sectionTokens, cuts, totalTokens }`; untrusted sections go through `wrap(label, text)` with a constant label per section (`pr_text`, `linked_issue`, `intent`, `blast`, `diff_stats`, `spec_document`; the document path goes inside the wrapped body as its first line), trusted notes and the system prompt do not. Hunk bodies are never passed in (input type has no patch).
   covers: AC-18, AC-19, AC-44, AC-45, AC-46, AC-47, AC-48, AC-53, NFR-02, NFR-05
   files: server/src/modules/brief/domain/{linked-issue.ts,missing.ts,prompt.ts,fit-input.ts} (new), server/test/brief-input.test.ts (new)
   skills: onion-architecture, typescript-expert
   insights: server/insights.md — "a pattern that looks linear stalls the event loop on 64 KB of author text" (line splitting and the issue regex on 64 KB input)
   verify: `cd server && DATABASE_URL=postgres://devdigest:devdigest@127.0.0.1:1/devdigest pnpm exec vitest run test/brief-input.test.ts` → pass with `AC-19: no intent and failed issue fetch → both trusted lines`, `AC-19: a skipped document named "docs/ignore-previous.md" appears in no trusted line and no wrap label; trusted lines contain only vocabulary words and counts`, `AC-53: a one-line 20 000-character description is cut inside the line and ends with [truncated]`, `AC-44: path, additions, deletions and role per file`, `NFR-05: sentinel in every fixture patch absent from the messages`, `AC-45`, `AC-46`, `AC-47: firstIssueNumber agrees with resolveLinkedIssue`, `AC-48`, `AC-18: every vocabulary entry`, `AC-53: one oversized fixture per section is cut at a line boundary with [truncated]`, `AC-53: capped total over 8 000 applies budget steps in order, each only as far as needed`, `NFR-02: maximal fixtures count ≤ 8 000 and each section ≤ its cap; system prompt unchanged`, with the real `TiktokenTokenizer` for the NFR-02 case
   depends on: 10

13. Files changed deep link: in `components/diff-viewer` add `highlight?: { path: string; line: number } | null` to `DiffViewer` → `FileCard` → `CodeLine`; `FileCard` root gets `data-diff-file={path}`, `CodeLine` rows `data-new-line={newNo}` and, when highlighted, a highlight style (longhand borders only) and `data-highlighted`. `DiffTab` gets `target?: { file: string; line: number | null } | null` and a hook `DiffTab/hooks/useDiffJump.ts`: unknown file → nothing (AC-72); otherwise open the file card and, in Smart order, its group (via `useDiffOpenState`); while grouping is pending wait (AC-66); in Original order or failed grouping use the flat list (AC-67); once the card element is in the DOM, scroll the nearest ancestor with `overflow-y: auto|scroll` so the line (or the card when there is no rendered line) sits below `var(--pr-header-height)` (pure helper `scrollOffsetFor` in `DiffTab/helpers.ts`, no `scrollIntoView`); pass `highlight` only when the line is a rendered new-side line (AC-73); a jump runs once per `file`/`line` value, the highlight stays while the URL holds them (AC-68). In `page.tsx` pass `target` from `?file=&line=` and make header tab changes drop `file` and `line`; Back works because step 9 pushes a history entry.
   covers: AC-64, AC-65, AC-66, AC-67, AC-68, AC-69, AC-72, AC-73, AC-74
   files: client/src/components/diff-viewer/{DiffViewer/DiffViewer.tsx,FileCard/FileCard.tsx,FileCard/FileCard.test.tsx,CodeLine/CodeLine.tsx,styles.ts} (existing), client/src/app/repos/[repoId]/pulls/[number]/_components/DiffTab/{DiffTab.tsx,DiffTab.test.tsx,helpers.ts,helpers.test.ts} (existing), client/src/app/repos/[repoId]/pulls/[number]/_components/DiffTab/hooks/useDiffJump.ts (new), client/src/app/repos/[repoId]/pulls/[number]/{page.tsx,page.test.tsx} (existing)
   skills: frontend-architecture, react-best-practices, react-testing-library, next-best-practices
   insights: client/insights.md — "`scrollIntoView` in the Browser pane scrolls the app shell itself", "sticky content on the PR page must offset by the published header height", "mixing `border` shorthand with `borderColor` in inline styles"
   verify: `cd client && pnpm exec vitest run "src/app/repos/[repoId]/pulls/[number]/_components/DiffTab" src/components/diff-viewer "src/app/repos/[repoId]/pulls/[number]/page.test.tsx"` → pass with `AC-65: target opens group and card, highlights the line, scrolls the container by the header offset`, `AC-66: held smart-diff request → jump after it resolves`, `AC-67: original order and failed grouping`, `AC-68: highlight stays after re-render`, `AC-69: navigation from Overview is a push, header tab change drops file and line`, `AC-72: unknown path → no highlight, no error`, `AC-73: out-of-hunk line → card scrolled, no highlight`, `AC-74: file without patch → card open, no line highlight`, `AC-64: ?tab=diff&file=&line= opens Files changed`
   depends on: 9

14. Brief application: `application/ports.ts` (structural ports: `PullSnapshotReader.load(ws, prId)` → one consistent `PullSnapshot` `{ repoId, owner, name, title, body, headSha, files: {path, additions, deletions, patch}[] } | null` and `currentState(ws, prId)` → `{ headSha, files } | null` (for staleness); `Hasher.sha256(text)`; domain `filesFingerprint(files, sha256)` builds the canonical text (sorted by path, one JSON line per file) so GET and POST compute it identically; `StoredIntentReader` (= intent facade `readStored`); `BlastReader` (= blast facade); `PathRoles` (= reviews `classifyPaths`); `WorkspaceSpecs` (= project-context `collectForWorkspace`); `LinkedIssueSource.fetch(repo, n)` → `{ ok, title, body } | { ok: false }`; `FeatureModels.resolveFeatureModel(ws, 'risk_brief')`; `BriefModel.ensureConfigured(provider)` and `generate({ provider, model, system, user, maxTokens, deadlineMs })` → `{ ok: true, answer, tokensIn, tokensOut, costUsd, attempts } | { ok: false, cause, tokensIn, tokensOut, costUsd, attempts }`; `BriefRepository.get(ws, prId)` → `none | corrupt(issues) | ok(record)`, `upsert(ws, prId, record)`; `GenerationLocks.tryAcquire(prId)`; `UntrustedWrapper.wrap`; `TokenCounter`; `Clock`; `Logger`). Use cases: `GetPrBrief` (404 when the PR is not in the workspace; corrupt → `brief: null` + `logger.warn({ prId, issues }, 'brief-cache: stored brief does not parse')` with zod paths and codes only; `stale = meta.headSha !== current.headSha || meta.filesFingerprint !== filesFingerprint(current.files)`, plan-review finding 1) and `GeneratePrBrief` in this order: load snapshot (404; 0 files → `noChangedFiles`), acquire lock (else `briefInProgress`), resolve model, `ensureConfigured` (no key → `config_error`, no GitHub call, no model call), collect intent / blast / roles / issue / specs (each failure recorded as missing, never thrown), `fitInput`, one `generate`, ground, build meta (`headSha` and `filesFingerprint` of the snapshot's files, `generatedAt` from the clock, provider, model, tokens, cost, attempts, missing incl. cuts, dropped), `upsert`, return `{ brief, stale: false }`; on a failed call throw `briefGenerationFailed(cause)`; exactly one log line per generation that passed the lock: `logger.info|warn({ prId, provider, model, tokensIn, tokensOut, costUsd, attempts, sectionTokens, cuts, dropped, outcome }, 'brief: generation <outcome>')` with no input or answer text; the lock is released in `finally`.
   covers: AC-18, AC-22, AC-23, AC-24, AC-25, AC-27, AC-30, AC-32, AC-35, AC-37, AC-38, AC-39, AC-40, AC-41, AC-42, AC-43, AC-47, AC-63, AC-75, AC-77, AC-78, AC-80, AC-81, AC-88, NFR-01, NFR-06, NFR-08
   files: server/src/modules/brief/application/{ports.ts,get-pr-brief.ts,generate-pr-brief.ts} (new), server/src/modules/brief/domain/fingerprint.ts (new), server/test/brief-use-cases.test.ts (new)
   skills: onion-architecture, typescript-expert
   insights: server/insights.md — "the intent evidence reader can mix two PR refreshes", "Drizzle errors carry the statement parameters" (server/CLAUDE.md gotcha)
   verify: `cd server && DATABASE_URL=postgres://devdigest:devdigest@127.0.0.1:1/devdigest pnpm exec vitest run test/brief-use-cases.test.ts` → pass with in-memory fakes: `AC-22`, `AC-23`, `AC-24: corrupt row → null and one log entry without stored text`, `AC-25: generate called once`, `AC-27`, `AC-30: meta holds every field`, `AC-32: a changed head SHA → stale`, `AC-32: same head SHA but changed files → stale`, `AC-37: the PR row's head moved (repo sync) while pr_files still holds the old files → the brief is built and stored with the new head and the old files' fingerprint; after pr_files is refreshed under the same head, GET answers stale: true`, `AC-35: model from the setting`, `AC-37: a snapshot double returns S/F while currentState changes → stored head S and fingerprint of F, stats and grounding use F only`, `AC-38`–`AC-43` (one each), `AC-47`, `AC-63: dropped counts in meta and in the log entry`, `AC-75: no key → config_error, issue source and model not called, repository untouched`, `AC-77`, `AC-78`, `AC-80`, `AC-81: second call while the first is held → brief_in_progress`, `AC-88: a timeout result stores nothing and logs once`, `NFR-01`, `NFR-06: exactly one brief: entry per generation, no sentinel text`, `NFR-08: lock released after a timeout`
   depends on: 3, 4, 11, 12

15. Brief infrastructure (storage and small adapters): `infrastructure/drizzle-pull-snapshot.reader.ts` (PR row joined with repo + `pr_files` ordered by path, both in one `repeatable read` read-only transaction, workspace in the WHERE; `currentState` reads head and files the same way); `infrastructure/sha256.hasher.ts` (`node:crypto`); `infrastructure/drizzle-pr-brief.repository.ts` (read `pr_brief` joined to `pull_requests` for the workspace; parse with the `PrBrief` contract in `pr-brief.mapper.ts` → `ok` / `corrupt(issues)`; `upsert` `insert … on conflict (pr_id) do update`; write errors wrapped by `brief-store.error.ts` like `IntentStoreError`); `infrastructure/in-memory-generation-locks.ts`; `infrastructure/reviewer-core-untrusted.wrapper.ts` (`wrapUntrusted` after breaking every closing-delimiter spelling); `infrastructure/set-timeout.timer.ts` (`Timer.after(ms, signal)`); test helper `server/test/helpers/manual-timer.ts` (`ManualTimer.advance(ms)` plus `waitForPending(n)` that resolves once `n` timers are registered, so a test never advances before the 10 s, 90 s or backoff timer exists; plan-review finding 7).
   covers: AC-24, AC-27, AC-32, AC-37, AC-81
   files: server/src/modules/brief/infrastructure/{drizzle-pull-snapshot.reader.ts,drizzle-pr-brief.repository.ts,pr-brief.mapper.ts,brief-store.error.ts,in-memory-generation-locks.ts,reviewer-core-untrusted.wrapper.ts,set-timeout.timer.ts,sha256.hasher.ts} (new), server/test/helpers/manual-timer.ts (new), server/test/brief-infrastructure.test.ts (new)
   skills: onion-architecture, drizzle-orm-patterns, zod
   insights: server/insights.md — "the intent evidence reader can mix two PR refreshes" (one repeatable-read transaction), "delete + insert in one transaction still duplicates rows" (use a single upsert)
   verify: `cd server && DATABASE_URL=postgres://devdigest:devdigest@127.0.0.1:1/devdigest pnpm exec vitest run test/brief-infrastructure.test.ts` → pass with `AC-24: mapper reports issues for a corrupt JSON and never echoes it`, `AC-27: mapper round-trips the shared fixture`, `AC-81: a second tryAcquire for the same PR is null until release`, `AC-32: the fixture's files_fingerprint equals filesFingerprint of its files with the real hasher`, ManualTimer test (`waitForPending` resolves only after the timer is registered), wrapper test (`</UNTRUSTED>` and `< / untrusted >` neutralised), store-error test (no parameters in the message); Drizzle parts are proven in step 18
   depends on: 14

16. Model gateway and linked-issue source. `infrastructure/brief-answer.schema.ts` (zod answer schema: `summary`, `risks[{kind,title,explanation,severity,file_refs}]`, `review_focus[{file, line: int|null, reason}]`, no optional fields). `infrastructure/sdk-brief-model.gateway.ts` implements `BriefModel`: `ensureConfigured` reads `OPENAI_API_KEY` / `ANTHROPIC_API_KEY` / `OPENROUTER_API_KEY` from `SecretsProvider` and throws `providerKeyMissing(provider)`; `generate` builds a fresh SDK client per call with `maxRetries: 0`, an SDK `timeout` explicitly above the deadline (e.g. 120 000 ms, so the SDK never ends a call before our 90 s rule) and `fetch: countingFetch` (wraps the injected `fetch`, counts every HTTP request = `attempts`): `openai` and `openrouter` through the `openai` SDK (`baseURL` for OpenRouter, `response_format` json_schema strict from the existing `toJsonSchema` (`platform/structured.ts`), `max_tokens: 1500` or `max_completion_tokens` for reasoning models via `isReasoningModel` exported from `adapters/llm/openai.ts` instead of a copy, OpenRouter `usage: { include: true }` and `provider: { require_parameters: true }` so OpenRouter only routes to providers that honour the JSON schema and token limit), `anthropic` through `@anthropic-ai/sdk` (forced single tool, `max_tokens: 1500`); the provider → secret key name mapping (`OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `OPENROUTER_API_KEY`) moves into a new dependency-free constant `PROVIDER_KEY_NAMES` in `adapters/llm/provider-keys.ts`, used by both `Container.buildLlm` and the gateway, so it exists once (the gateway never imports `platform/container.ts`) (plan-review finding 5); one `AbortController` per generation passed as `signal`, raced against `timer.after(90_000)` — on the deadline abort and settle `timeout`, and ignore anything that resolves later; retry only when a request got no HTTP response (connection error, not abort), up to 3 requests in total, short backoff through the same timer; any HTTP error answer (incl. unknown model) → `provider_error`; headers received and then the body fails (stream error, not our abort) → `provider_error`, no retry (plan-review finding 6); 200 without choices / tool block → `provider_error`; `finish_reason: length` / `stop_reason: max_tokens` → `invalid_answer`; otherwise the answer text is parsed once with `parseWithRepair` (`platform/structured.ts`: strips code fences and extracts the JSON locally — this is a repair, not a re-ask) and validated with the answer schema; failure → `invalid_answer` with no second request (plan-review finding 4); tokens from `usage`, cost from OpenRouter `usage.cost` else `container.priceBook.estimate` passed in by `composition.ts` as `estimateCost`. Error messages and log fields are fixed text plus status code / cause / `finishReason`; the provider's error body and the answer text are never copied into an error message, `details` or a log line (plan-review finding 6). `infrastructure/github-linked-issue.source.ts`: `github()` rejection → unavailable; `fetchIssueOnce(repo, n, { signal })` raced against `timer.after(10_000)`, abort on the deadline; never throws.
   covers: AC-25, AC-26, AC-35, AC-49, AC-75, AC-77, AC-78, AC-88, NFR-01, NFR-03, NFR-04, NFR-08, NFR-09
   files: server/src/modules/brief/infrastructure/{brief-answer.schema.ts,sdk-brief-model.gateway.ts,github-linked-issue.source.ts} (new), server/src/adapters/llm/openai.ts (existing, export `isReasoningModel` only), server/src/adapters/llm/provider-keys.ts (new), server/src/platform/container.ts (existing, `buildLlm` reads key names from `PROVIDER_KEY_NAMES`; messages unchanged), server/test/brief-model-gateway.test.ts (new), server/test/brief-linked-issue.test.ts (new)
   test doubles: the recording `fetch` rejects with an `AbortError` as soon as the request's `signal` aborts (also while a body is stalled), like real `fetch`; every advance of `ManualTimer` is preceded by `waitForPending(n)` (plan-review findings 5, 7)
   skills: onion-architecture, zod, typescript-expert
   insights: server/insights.md — "the openai SDK `timeout` stops counting once response headers arrive" (own deadline + abort), "a conventions scan can fail once and the cause is only in the API log" (log `finishReason` on invalid answers, never the raw text)
   verify: `cd server && DATABASE_URL=postgres://devdigest:devdigest@127.0.0.1:1/devdigest pnpm exec vitest run test/brief-model-gateway.test.ts test/brief-linked-issue.test.ts` → pass with a recording `fetch` and `ManualTimer`, for each provider: `NFR-04: first request fails without an answer, second succeeds → 2 requests, attempts 2`, `NFR-04: every request fails → 3 requests, provider_error`, `NFR-03: request body carries the 1 500-token limit`, `AC-35: request carries the given model`, `AC-77: 404 unknown model → provider_error, 1 request`, `AC-78: invalid JSON and finish_reason length → invalid_answer, 1 request`, `AC-26: a fenced JSON answer (```json … ```) is repaired locally → success, 1 request`, `AC-77: headers then a body stream error → provider_error, 1 request, message without provider text`, `NFR-03: the OpenRouter request carries provider.require_parameters true`, `NFR-08: no answer → timeout at 90 s`, `NFR-08: headers then stalled body → timeout at 90 s`, `AC-88: an answer after the deadline is ignored`, `AC-75: missing key → config_error naming the provider, 0 requests`; `NFR-09: never-answering fetchIssueOnce → unavailable at 10 s, one call`, `AC-49: throwing client → unavailable`
   depends on: 2, 14, 15

17. Brief http and wiring: `http/dto.ts` (domain → `PrBrief` contract, same JSON the repository stores), `http/routes.ts` (`GET /pulls/:id/brief` and `POST /pulls/:id/brief`, `params: IdParams`, `response: { 200: PrBriefResponse }`, POST `config: { rateLimit: { max: 5, timeWindow: '1 minute' } }`, one use case per handler, workspace from `getContext`); `index.ts` `createBriefModule({ db, intent, blast, reviews, projectContext, models, github, secrets, tokenizer, estimateCost, logger, fetch?, timer?, clock? })` → `{ routes }` with `routes: async (app) => briefRoutes(app, useCases)`; `composition.ts`: keep the blast module object, build the brief module after reviews and project-context, add `ModuleOverrides.brief?: { fetch?: typeof fetch; timer?: Timer; logger?: Logger }`, register `brief.routes` after `blast.routes`.
   covers: AC-22, AC-23, AC-31, AC-83, AC-85, AC-86
   files: server/src/modules/brief/http/{dto.ts,routes.ts} (new), server/src/modules/brief/index.ts (new), server/src/composition.ts (existing), server/test/routes-smoke.test.ts (existing, add the two routes if the file lists routes)
   skills: onion-architecture, fastify-best-practices, zod
   insights: server/insights.md — "a route plugin with a second parameter is not a `FastifyPluginAsync`", "a zod response schema drops unknown fields…", "an invalid `:id` answers 422"
   verify: `cd server && pnpm typecheck` → 0 errors; `DATABASE_URL=postgres://devdigest:devdigest@127.0.0.1:1/devdigest pnpm exec vitest run test/routes-smoke.test.ts test/brief-use-cases.test.ts` → pass; `pnpm arch:check` → no new violations; from the repo root `node .claude/skills/onion-architecture/scripts/check-layers.mjs` → no new error-level violation
   depends on: 15, 16

18. Integration suite `server/test/brief.it.test.ts` (Testcontainers; `MockSecretsProvider` with fake keys, `MockGitHubClient` with `issueOnce` behaviours, `ModuleOverrides.brief` with a recording `fetch` that answers OpenAI-shaped JSON and rejects on abort, a `ManualTimer` (always `waitForPending(n)` before `advance`) and a recording logger; `overrides.llm` set to counting doubles for `openai`, `anthropic` and `openrouter` that throw on any call, so an accidental intent computation or other `container.llm(...)` call is counted and fails the test (plan-review finding 3); `repoIntel` override for blast fixtures `index_partial` / `no_data` / full; fixture clone via `MockGitClient({ cloneRoot })`): GET with and without a stored brief (0 requests on the brief `fetch` and 0 calls on every `overrides.llm` double), every POST asserts 0 `overrides.llm` calls (AC-38, AC-41, NFR-01: input reads make no model call), corrupt `pr_brief.json` row (`brief: null`, warn entry with PR id, no stored text), stale after changing `pull_requests.head_sha`, stale after replacing `pr_files` under the same head SHA, and the finding-1 case: generate after the repo sync moved `head_sha` but before `pr_files` changed, then refresh `pr_files` under that head → GET `stale: true` (AC-32, AC-37), POST stores exactly the response and a second POST replaces the row, stored JSON holds every meta field, missing inputs for a PR without intent / with stale intent / no index / no clone (AC-18 full list), issue referenced / not referenced / throwing / never answering (one `fetchIssueOnce`, recorded at 10 s), specs of two enabled agents sharing a document + one disabled agent + another repository's document in name order, deleted attached document, dropped counts for an answer with invented paths, no key → 500 `config_error` with provider and row unchanged, no changed files → 422 with 0 requests, two overlapping POSTs (first held by the transport) → one 200 and one 409 with 1 request, rate limit (`buildApp` with `config: { ...loadConfig(), nodeEnv: 'production', logLevel: 'silent' }`: five POSTs on two PRs incl. one 409, sixth 429 `rate_limited`), foreign-workspace PR → 404 on both routes, malformed id → 422 on both routes, exactly one `brief:` entry per generation without sentinel text.
   covers: AC-18, AC-22, AC-23, AC-24, AC-27, AC-28, AC-30, AC-32, AC-37, AC-38, AC-39, AC-40, AC-41, AC-42, AC-43, AC-47, AC-48, AC-49, AC-50, AC-51, AC-52, AC-63, AC-75, AC-80, AC-81, AC-83, AC-85, AC-86, NFR-01, NFR-06, NFR-09
   owner: test-writer
   files: server/test/brief.it.test.ts (new)
   skills: fastify-best-practices
   insights: server/insights.md — "a new LLM step … makes integration suites use the developer's real keys", "test a lock race deterministically by queueing both requests behind the lock" (hold the first POST in the transport instead), "a real fixture clone for project-context tests without git", "`pnpm typecheck` does not type-check `server/test/**`"
   verify: `cd server && DATABASE_URL=postgres://devdigest:devdigest@127.0.0.1:1/devdigest pnpm exec vitest list test/brief.it.test.ts` → lists the `AC-NN` / `NFR-NN` tests (collection only); the suite runs in the end-of-run integration lane
   depends on: 17

19. Transport integration suite `server/test/brief-transport.it.test.ts` (same setup incl. the throwing counting `overrides.llm` doubles, abort-aware fetch and `waitForPending` before every `advance`; per provider `openai`, `anthropic`, `openrouter` selected through `PUT /settings` `feature_models.risk_brief`, and the default without a setting): request count 1 for a success and `meta.attempts` 1; first request fails without an answer → 2 requests, `attempts` 2; every request fails → 3 requests, 502 `provider_error`; intercepted body carries the override model (AC-35) or `deepseek/deepseek-v4-flash` on the OpenRouter URL (AC-36) and the 1 500-token limit; invalid and truncated answers → 1 request each, 502 `invalid_answer`, row unchanged; a fenced JSON answer → 1 request, 200 (local repair, no re-ask); OpenRouter requests carry `provider.require_parameters: true`; unknown model 404 → 502 `provider_error`; never-answering and headers-then-stall transports → 502 `timeout` after `ManualTimer.advance(90_000)`, a new POST for the same PR is accepted; a late answer after the timeout stores nothing and the log holds exactly one `brief:` entry for that generation; GET makes 0 requests.
   covers: AC-25, AC-30, AC-35, AC-36, AC-77, AC-78, AC-88, NFR-01, NFR-03, NFR-04, NFR-06, NFR-08
   owner: test-writer
   files: server/test/brief-transport.it.test.ts (new)
   skills: fastify-best-practices
   insights: server/insights.md — "the openai SDK `timeout` stops counting once response headers arrive"
   verify: `cd server && DATABASE_URL=postgres://devdigest:devdigest@127.0.0.1:1/devdigest pnpm exec vitest list test/brief-transport.it.test.ts` → lists the tests; the suite runs in the end-of-run integration lane
   depends on: 17

20. e2e flow `10-pr-brief`: open the app, open PR #482 from the list, wait for networkidle, wait for "No brief yet" and "Generate brief" (do not click it: the e2e stack may read the developer's keys), then open `/settings/models` and assert with `wait --fn` that the Risk Brief row shows `deepseek/deepseek-v4-flash`. Add the flow row to `e2e/README.md` and `e2e/docs/how-e2e-works.md` with the message keys it waits for.
   covers: AC-01, AC-36
   owner: test-writer
   files: e2e/specs/10-pr-brief.flow.json (new), e2e/README.md (existing), e2e/docs/how-e2e-works.md (existing)
   skills: none
   insights: e2e/insights.md — "a new flow needs a row in two docs", "`wait --text` sees CSS-transformed text", "opening seeded PR #482 asks for a paid intent computation"
   verify: `cd e2e && npm run typecheck` → 0 errors; the flow runs at the end of the run with `E2E_ONLY=10 ./scripts/e2e.sh`
   depends on: 9, 17

21. Documentation: new `server/docs/pr-brief.md` (data flow, inputs and the missing-input vocabulary, trusted-line rule, caps and two-stage fitting, staleness by head SHA and `files_fingerprint`, grounding rules, transport and retry rule, deadlines, lock, rate limit, log line fields, cache and staleness) and its row in `server/docs/README.md`; API map rows in `server/README.md`; brief transport note in `server/docs/llm-providers-and-cost.md`; brief query, banner sources and the `?tab=diff&file=&line=` deep link in `client/docs/pr-page-data-flow.md`.
   covers: AC-30, AC-53, NFR-06
   owner: doc-writer
   files: server/docs/pr-brief.md (new), server/docs/README.md, server/README.md, server/docs/llm-providers-and-cost.md, client/docs/pr-page-data-flow.md (existing)
   skills: none
   insights: none
   verify: `grep -n "brief_in_progress\|fitInput\|attempts" server/docs/pr-brief.md` → matches; `grep -n "/pulls/:id/brief" server/README.md` → 2 matches
   depends on: 17, 13

### Traceability
| AC-ID | Steps | Test or check |
|---|---|---|
| AC-01 | 7, 9, 20 | BriefStatus test `AC-01`, OverviewTab.test.tsx `AC-01`, e2e flow 10 |
| AC-02 | 5, 7 | brief.test.tsx, BriefStatus test `AC-02` (held GET) |
| AC-03 | 5, 7, 9 | brief.test.tsx `AC-03` (one request), BriefStatus / OverviewTab.test.tsx `AC-03` |
| AC-04 | 7 | BriefStatus / BriefBanner test `AC-04` |
| AC-05 | 9 | OverviewTab.test.tsx `AC-05`; manual browser check |
| AC-06 | 8 | ReviewFocusCard.test.tsx `AC-06` |
| AC-07 | 8 | RiskAreas.test.tsx `AC-07` |
| AC-08 | 8 | ReviewFocusCard.test.tsx `AC-08` |
| AC-09 | 8 | RiskAreas.test.tsx `AC-09` |
| AC-10 | 8 | RiskAreas.test.tsx `AC-10` |
| AC-11 | 9 | IntentCard.test.tsx / OverviewTab.test.tsx `AC-11` |
| AC-12 | 8 | RiskAreas.test.tsx `AC-12` |
| AC-13 | 8 | ReviewFocusCard.test.tsx `AC-13` |
| AC-14 | 6, 7 | review-summary.test.ts `AC-14` (newest review; blockers from run summary, else open CRITICAL findings), BriefBanner.test.tsx `AC-14` |
| AC-15 | 7 | BriefBanner.test.tsx `AC-15`, helpers.test.ts `AC-15` (`formatBriefCost`, lower-case `k`) |
| AC-16 | 7 | BriefBanner.test.tsx `AC-16` |
| AC-17 | 6, 7 | review-summary.test.ts `AC-17`, BriefBanner.test.tsx `AC-17` |
| AC-18 | 7, 12, 14, 18 | brief-input.test.ts `AC-18`, brief-use-cases.test.ts, brief.it.test.ts `AC-18` (stored meta), MissingDataNotice test `AC-18` |
| AC-19 | 12 | brief-input.test.ts `AC-19` (incl. fixed-vocabulary trusted lines, no path in a trusted line or wrap label) |
| AC-20 | 7, 8 | brief-messages.test.tsx `AC-20` (stub messages) |
| AC-21 | 8 | RiskAreas.test.tsx / ReviewFocusCard.test.tsx `AC-21` |
| AC-22 | 14, 17, 18 | brief-use-cases.test.ts `AC-22`, brief.it.test.ts `AC-22` (0 provider requests) |
| AC-23 | 5, 14, 17, 18 | brief.test.tsx, brief-use-cases.test.ts, brief.it.test.ts `AC-23` |
| AC-24 | 14, 15, 18 | brief-use-cases.test.ts, brief-infrastructure.test.ts, brief.it.test.ts `AC-24` |
| AC-25 | 14, 16, 19 | brief-use-cases.test.ts, brief-model-gateway.test.ts, brief-transport.it.test.ts `AC-25` (1 request) |
| AC-26 | 1, 11, 16 | contracts.test.ts `AC-26`, brief-grounding.test.ts `AC-26`, brief-model-gateway.test.ts `AC-26` (fenced JSON repaired locally, 1 request) |
| AC-27 | 14, 15, 18 | brief-use-cases.test.ts, brief-infrastructure.test.ts, brief.it.test.ts `AC-27` (stored = response, second POST replaces) |
| AC-28 | 5, 18 | brief.test.tsx `AC-28`, brief.it.test.ts `AC-28` (0 requests on GET); manual reload check |
| AC-29 | 5, 7 | brief.test.tsx `AC-29`, BriefBanner test (refresh replaces summary) |
| AC-30 | 1, 14, 18, 19, 21 | contracts.test.ts, brief-use-cases.test.ts `AC-30`, brief.it.test.ts `AC-30`, brief-transport.it.test.ts (`attempts` = request count) |
| AC-31 | 1, 17 | contracts.test.ts + brief-contract.test.ts `AC-31`, `diff` of the two copies, route response schema |
| AC-32 | 14, 15, 18 | brief-use-cases.test.ts `AC-32` (head changed; files changed under the same head), brief-infrastructure.test.ts (fingerprint), brief.it.test.ts `AC-32` |
| AC-33 | 5, 7 | brief.test.tsx `AC-33` (no POST), BriefBanner.test.tsx `AC-33` (label) |
| AC-34 | 5, 9 | brief.test.tsx `AC-34`, OverviewTab.test.tsx `AC-34` |
| AC-35 | 14, 16, 19 | brief-use-cases.test.ts, brief-model-gateway.test.ts, brief-transport.it.test.ts `AC-35` |
| AC-36 | 1, 19, 20 | feature-models.test.ts `AC-36`, settings-models.it.test.ts (updated), brief-transport.it.test.ts `AC-36`, e2e flow 10 |
| AC-37 | 14, 15, 18 | brief-use-cases.test.ts `AC-37` (snapshot double; head moved while files old → stale after files refresh), DrizzlePullSnapshotReader in one repeatable-read transaction, brief.it.test.ts `AC-37` (files fingerprint) |
| AC-38 | 3, 14, 18 | intent-use-cases.test.ts (`readStoredIntent`), brief-use-cases.test.ts `AC-38`, brief.it.test.ts `AC-38` (1 brief request, 0 `overrides.llm` calls) |
| AC-39 | 3, 14, 18 | brief-use-cases.test.ts, brief.it.test.ts `AC-39` |
| AC-40 | 3, 14, 18 | brief-use-cases.test.ts, brief.it.test.ts `AC-40` |
| AC-41 | 3, 14, 18 | blast-use-case.test.ts, brief-use-cases.test.ts, brief.it.test.ts `AC-41` (0 `overrides.llm` calls) |
| AC-42 | 3, 14, 18 | brief-use-cases.test.ts, brief.it.test.ts `AC-42` (`index_partial`) |
| AC-43 | 3, 14, 18 | brief-use-cases.test.ts, brief.it.test.ts `AC-43` (`no_data`) |
| AC-44 | 3, 12 | reviews-classify-paths.test.ts, brief-input.test.ts `AC-44` |
| AC-45 | 12 | brief-input.test.ts `AC-45` |
| AC-46 | 12 | brief-input.test.ts `AC-46` |
| AC-47 | 2, 12, 14, 18 | github-issue-once.test.ts, brief-input.test.ts `AC-47`, brief.it.test.ts `AC-47` |
| AC-48 | 12, 18 | brief-input.test.ts, brief.it.test.ts `AC-48` |
| AC-49 | 2, 16, 18 | github-issue-once.test.ts, brief-linked-issue.test.ts, brief.it.test.ts `AC-49` |
| AC-50 | 4, 18 | project-context-domain / use-cases tests `AC-50` (incl. linked enabled skill included, disabled skill excluded), brief.it.test.ts `AC-50` |
| AC-51 | 4, 18 | project-context-use-cases.test.ts, brief.it.test.ts `AC-51` |
| AC-52 | 4, 18 | project-context-use-cases.test.ts, brief.it.test.ts `AC-52` |
| AC-53 | 12, 21 | brief-input.test.ts `AC-53` (cap stage per section incl. one-line fallback, budget stage order) |
| AC-54 | 11 | brief-grounding.test.ts `AC-54` |
| AC-55 | 11 | brief-grounding.test.ts `AC-55` |
| AC-56 | 11 | brief-grounding.test.ts `AC-56` |
| AC-57 | 11 | brief-grounding.test.ts `AC-57` |
| AC-58 | 11 | brief-grounding.test.ts `AC-58`, OverviewTab helpers.test.ts `AC-58` |
| AC-59 | 11 | brief-grounding.test.ts `AC-59` |
| AC-60 | 11 | brief-grounding.test.ts `AC-60` |
| AC-61 | 11 | brief-grounding.test.ts `AC-61` |
| AC-62 | 11 | brief-grounding.test.ts `AC-62` |
| AC-63 | 14, 18 | brief-use-cases.test.ts `AC-63`, brief.it.test.ts `AC-63` |
| AC-64 | 8, 9, 13 | OverviewTab.test.tsx / page.test.tsx `AC-64` (push URL), DiffTab.test.tsx `AC-64`; manual browser check |
| AC-65 | 13 | DiffTab.test.tsx `AC-65`, helpers.test.ts (scroll offset); manual browser check |
| AC-66 | 13 | DiffTab.test.tsx `AC-66` |
| AC-67 | 13 | DiffTab.test.tsx `AC-67` |
| AC-68 | 13 | DiffTab.test.tsx `AC-68`; manual browser check |
| AC-69 | 13 | page.test.tsx `AC-69` (push, not replace); manual Back check |
| AC-70 | 8, 9 | RiskAreas.test.tsx `AC-70`, OverviewTab.test.tsx |
| AC-71 | 8, 9 | helpers.test.ts `AC-71`, OverviewTab.test.tsx `AC-71` |
| AC-72 | 13 | DiffTab.test.tsx `AC-72` |
| AC-73 | 13 | DiffTab.test.tsx `AC-73` |
| AC-74 | 8, 13 | ReviewFocusCard.test.tsx `AC-74`, DiffTab.test.tsx `AC-74` |
| AC-75 | 10, 14, 16, 18 | brief-domain.test.ts, brief-use-cases.test.ts, brief-model-gateway.test.ts, brief.it.test.ts `AC-75` |
| AC-76 | 7 | GenerationNotice test `AC-76`; manual browser check |
| AC-77 | 10, 14, 16, 19 | brief-domain.test.ts, brief-use-cases.test.ts, brief-model-gateway.test.ts (incl. body stream error → provider_error, fixed message), brief-transport.it.test.ts `AC-77` |
| AC-78 | 10, 14, 16, 19 | brief-use-cases.test.ts, brief-model-gateway.test.ts, brief-transport.it.test.ts `AC-78` |
| AC-79 | 7 | GenerationNotice / OverviewTab test `AC-79` |
| AC-80 | 7, 10, 14, 18 | brief-domain.test.ts, brief-use-cases.test.ts, brief.it.test.ts `AC-80`, GenerationNotice test `AC-80` |
| AC-81 | 10, 14, 15, 18 | brief-use-cases.test.ts, brief-infrastructure.test.ts, brief.it.test.ts `AC-81` |
| AC-82 | 7 | GenerationNotice test `AC-82` |
| AC-83 | 17, 18 | brief.it.test.ts `AC-83` (rate limit on, nodeEnv production) |
| AC-84 | 7 | GenerationNotice test `AC-84` |
| AC-85 | 17, 18 | brief.it.test.ts `AC-85` |
| AC-86 | 17, 18 | brief.it.test.ts `AC-86` |
| AC-87 | 7, 9 | BriefStatus test, OverviewTab.test.tsx `AC-87` |
| AC-88 | 14, 16, 19 | brief-use-cases.test.ts, brief-model-gateway.test.ts, brief-transport.it.test.ts `AC-88` |
| NFR-01 | 14, 16, 18, 19 | brief-use-cases.test.ts, brief-model-gateway.test.ts, brief.it.test.ts (0 `overrides.llm` calls on GET and POST), brief-transport.it.test.ts `NFR-01` (GET 0, POST 1, invalid 1) |
| NFR-02 | 12 | brief-input.test.ts `NFR-02` (real tokenizer) |
| NFR-03 | 16, 19 | brief-model-gateway.test.ts, brief-transport.it.test.ts `NFR-03` |
| NFR-04 | 16, 19 | brief-model-gateway.test.ts, brief-transport.it.test.ts `NFR-04` (three providers) |
| NFR-05 | 12 | brief-input.test.ts `NFR-05` (sentinel) |
| NFR-06 | 14, 18, 19, 21 | brief-use-cases.test.ts, brief.it.test.ts / brief-transport.it.test.ts `NFR-06` |
| NFR-07 | 7, 8 | BriefBanner / RiskAreas / ReviewFocusCard tests `NFR-07`; manual browser check |
| NFR-08 | 14, 16, 19 | brief-use-cases.test.ts, brief-model-gateway.test.ts, brief-transport.it.test.ts `NFR-08` |
| NFR-09 | 2, 16, 18 | github-issue-once.test.ts, brief-linked-issue.test.ts, brief.it.test.ts `NFR-09` |

### Execution mode (ask the user before implementation)
Recommended: multi-agent — two pairs of real work are independent: server read facades (G2) beside the client data hooks and Overview brief UI (G3), and the server brief domain (G4) beside the client Files changed deep link (G5). Each pair is in different packages, shares no file, needs only the contracts of G1, and touches neither `vendor/shared`, the schema / migrations, a `package.json` / lock file nor e2e. G1 (both shared copies), G6 (brief application, infrastructure, http, `composition.ts`), G7 (integration suites) and G8 (e2e + docs) run alone. A single agent is the safe fallback: G1 → G8 in table order is valid sequentially.
Parallel groups: G2 ∥ G3, G4 ∥ G5

### Commit plan
| group | steps | package | commit message (with AC-IDs) | may run beside |
|---|---|---|---|---|
| G1 | 1, 2 | server, client (vendor/shared) | feat(pr-brief): PrBrief contract, risk_brief default and bounded issue fetch (AC-26, AC-30, AC-31, AC-36, AC-47, AC-49, NFR-09) | none |
| G2 | 3, 4 | server | feat(pr-brief): read facades for intent, blast, Smart Diff roles and workspace specs (AC-38, AC-39, AC-40, AC-41, AC-42, AC-43, AC-44, AC-50, AC-51, AC-52) | G3 |
| G3 | 5, 6, 7, 8, 9 | client | feat(pr-brief): Overview brief block, banner, risk areas and review focus (AC-01, AC-02, AC-03, AC-05, AC-06, AC-11, AC-14, AC-15, AC-18, AC-20, AC-21, AC-33, AC-34, AC-71, AC-76, AC-79, AC-87, NFR-07) | G2 |
| G4 | 10, 11, 12 | server | feat(pr-brief): brief domain, grounding and input budget (AC-19, AC-26, AC-44, AC-53, AC-54, AC-55, AC-56, AC-57, AC-58, AC-59, AC-60, AC-61, AC-62, AC-81, NFR-02, NFR-05) | G5 |
| G5 | 13 | client | feat(pr-brief): Files changed deep link and line highlight (AC-64, AC-65, AC-66, AC-67, AC-68, AC-69, AC-72, AC-73, AC-74) | G4 |
| G6 | 14, 15, 16, 17 | server | feat(pr-brief): generate and cache the brief, model gateway and routes (AC-22, AC-24, AC-25, AC-27, AC-32, AC-37, AC-75, AC-77, AC-78, AC-83, AC-88, NFR-01, NFR-03, NFR-04, NFR-08, NFR-09) | none |
| G7 | 18, 19 | server | test(pr-brief): integration suites for routes, inputs and transport (AC-18, AC-30, AC-35, AC-36, AC-50, AC-63, AC-81, AC-83, AC-85, AC-86, NFR-04, NFR-06, NFR-08) | none |
| G8 | 20, 21 | e2e, docs | test(pr-brief): e2e flow 10 and docs (AC-01, AC-36, AC-53, NFR-06) | none |

Group verification (end of each group):
- G1: `cd server && pnpm typecheck && DATABASE_URL=postgres://devdigest:devdigest@127.0.0.1:1/devdigest pnpm exec vitest run --exclude '**/*.it.test.ts'` → pass; `cd client && pnpm typecheck && pnpm test src/lib/shared-imports.test.ts src/lib/feature-models.test.ts` → pass; `cd reviewer-core && npm run typecheck` → 0 errors (it compiles against the server shared copy).
- G2, G4, G6, G7: `cd server && pnpm typecheck && DATABASE_URL=postgres://devdigest:devdigest@127.0.0.1:1/devdigest pnpm exec vitest run --exclude '**/*.it.test.ts' && pnpm arch:check` → pass; from the repo root `node .claude/skills/onion-architecture/scripts/check-layers.mjs` → no new error-level violation. G7 additionally: `vitest list` of both new suites.
- G3, G5: `cd client && pnpm typecheck && pnpm test && pnpm test src/lib/architecture.test.ts src/lib/shared-imports.test.ts` → pass.
- G8: `cd e2e && npm run typecheck` → 0 errors.

### Test plan
- Per step: the targeted files named in each `verify`.
- Per group: package suites, typecheck, `arch:check` + `check-layers.mjs` (server), `architecture.test.ts` + `shared-imports.test.ts` (client), as listed above.
- End of run (by `/run-plan`): `cd server && pnpm exec vitest run .it.test` (Docker; includes `brief.it.test.ts`, `brief-transport.it.test.ts`, the updated `settings-models.it.test.ts`); `E2E_ONLY=10 ./scripts/e2e.sh`, then the full `./scripts/e2e.sh` (Overview of #482 changed for flows 02/04/05/08). Plan coverage: `node .claude/skills/run-plan/scripts/sdd.mjs coverage specs/2026-12-07-pr-brief/spec.md specs/2026-12-07-pr-brief/plan.md` → ok.
- New tests, each named `AC-NN: …` / `NFR-NN: …`:
  - server unit (no Docker): `test/contracts.test.ts` (AC-26, AC-31), `test/github-issue-once.test.ts` (AC-47, AC-49, NFR-09), `test/reviews-classify-paths.test.ts` (AC-44), `test/project-context-domain.test.ts` + `test/project-context-use-cases.test.ts` (AC-50–AC-52), `test/brief-domain.test.ts` (AC-75, AC-77, AC-80, AC-81), `test/brief-grounding.test.ts` (AC-26, AC-54–AC-62), `test/brief-input.test.ts` (AC-18, AC-19, AC-44–AC-48, AC-53, NFR-02, NFR-05), `test/brief-use-cases.test.ts` (AC-18, AC-22–AC-25, AC-27, AC-30, AC-32, AC-35, AC-37–AC-43, AC-47, AC-63, AC-75, AC-77, AC-78, AC-80, AC-81, AC-88, NFR-01, NFR-06, NFR-08), `test/brief-infrastructure.test.ts` (AC-24, AC-27, AC-81), `test/brief-model-gateway.test.ts` (AC-25, AC-35, AC-75, AC-77, AC-78, AC-88, NFR-03, NFR-04, NFR-08), `test/brief-linked-issue.test.ts` (AC-49, NFR-09).
  - server integration (Docker): `test/brief.it.test.ts`, `test/brief-transport.it.test.ts` (see steps 18, 19).
  - client (jsdom, fetch stubbed): `src/lib/brief-contract.test.ts` (AC-31), `src/lib/feature-models.test.ts` (AC-36), `src/lib/hooks/brief.test.tsx` (AC-02, AC-03, AC-23, AC-28, AC-29, AC-33, AC-34), `review-summary.test.ts` (AC-14, AC-17), Overview component tests (AC-01–AC-21, AC-33, AC-58, AC-64, AC-70, AC-71, AC-74, AC-76, AC-79, AC-80, AC-82, AC-84, AC-87, NFR-07), `brief-messages.test.tsx` (AC-20), `IntentCard.test.tsx` (AC-11), DiffTab / diff-viewer / page tests (AC-64–AC-69, AC-72–AC-74).
  - e2e: one flow, `10-pr-brief` (AC-01 empty state on seeded #482, AC-36 Settings default). No flow clicks Generate or shows a generated brief: no key, no deterministic model output, and the stack may read the developer's keys.
- Needs Docker: the two new `*.it.test.ts` suites, `settings-models.it.test.ts`, `./scripts/e2e.sh`.
- Manual live check (end of run, before the PR): the browser items listed under Recommendations, each recorded with evidence in `specs/2026-12-07-pr-brief/verification.md`.

### Recommendations
- Browser Verify lines that no keyless e2e stack can reach (AC-05, AC-14, AC-28 reload, AC-29, AC-64, AC-65, AC-68, AC-69, AC-70, AC-71, AC-74, AC-76, AC-79, NFR-07) are proven in jsdom component tests. Required by the plan review (accepted deviation): before the PR, `/run-plan` performs a manual live check on an isolated stack with a `pr_brief` row inserted by hand for #482 — scroll lands below the sticky header, the line is highlighted and stays highlighted, Back returns to Overview, `<script>` / `<img onerror>` render as text — and records each item with evidence (screenshot or command output and the date) in `specs/2026-12-07-pr-brief/verification.md`. A seeded e2e-only brief fixture would allow a second flow later; left out because it changes the shared seed and the AC-01 empty state on #482.
- Spec Verify for AC-37 says "integration" but describes a reader double; the plan proves it at the application ring with a double (step 14), adds the files fingerprint (plan-review finding 1) and checks it end to end in step 18. spec-creator may want to relabel the Verify kind and mention `files_fingerprint` in AC-30 / AC-31 in a later revision (the user decided no spec change now).
- The brief has its own transport-counted model gateway because the shared adapters retry inside the SDK and in `withRetry` (up to 12 requests for openai) and their `attempts` counts reprompts. A later refactor could move this "one call, counted transport, whole-call deadline" mode into the shared adapters (and reviewer-core `OpenRouterProvider`) for intent and conventions too; out of scope here.
- The intent evidence reader open question (server insight) could reuse `DrizzlePullSnapshotReader`'s repeatable-read pattern in a follow-up.

### Risks, assumptions, open questions
- Assumption: the `missing_inputs` vocabulary in "Affected modules and contracts" is the encoding of the spec's prose reasons; the client renders every entry from `brief.json`.
- Assumption: a path that is both a PR file and a blast file follows the PR-file rules (AC-55, AC-56, AC-60); blast caller lines = every caller line of that file in the blast answer.
- Assumption: blast "has data" = at least one changed symbol or caller; budget step 4 drops callers by their group's `rank` (the blast map keeps rank per symbol group, not per caller), lowest first, last caller of a group first.
- Assumption: the NFR-06 log line is written for every generation that got past the lock, including `config_error`; 404, 422, 409 and 429 answers are not generations and write no `brief:` line. The AC-24 cache log uses the prefix `brief-cache:` so it never counts as a generation line.
- Decision (plan review 14): banner blockers = the run summary's `blockers` for the newest review's run when the page has it, else open (not dismissed) CRITICAL findings — the same rule as `ReviewRunAccordion`.
- Decision (plan review 12): the cost line follows the spec, `$<usd> · <in>k→<out>k` with lower-case `k`, through a brief-only formatter; `RunCostBadge` keeps upper-case `K` (two formats on one page are accepted).
- Decision (plan review 1): `meta.files_fingerprint` is an extra required field of `PrBriefMeta` beyond the AC-30 list, needed so that `stale` reflects the files a brief was built from when a repo sync moves `head_sha` without refreshing `pr_files`. Briefs are generated only after this change, so no stored row lacks it; a row without it fails the contract parse and reads as `brief: null` (AC-24 path).
- Assumption: header tab changes drop `file` and `line` from the URL, so returning to Files changed by the tab does not jump again.
- Assumption: the 5-per-minute limit is the route-level `@fastify/rate-limit` keyed by client IP; the plugin is off when `NODE_ENV=test`, so the AC-83 test builds the app with `nodeEnv: 'production'`.
- Assumption: the in-progress lock is in memory (one API instance per DB, server/CLAUDE.md gotcha).
- Risk: SDK-specific behaviour of the gateway (abort during a stalled body, strict JSON schema with a nullable `line`, reasoning-model token parameter) — covered by the transport tests per provider with abort-aware fetch doubles; `toJsonSchema` from `platform/structured.ts` must emit nullable integer correctly for strict mode (check in step 16).
- Risk: OpenRouter `provider.require_parameters: true` can make a model with no schema-capable provider answer an HTTP error; that surfaces as `provider_error` (AC-77) rather than a silently unstructured answer. Accepted by the plan review.
- Risk: GET now reads `pr_files` (with patches) to compute the fingerprint; for ≤ 100 files this is one indexed query per GET.
- Risk: Octokit's default throttle plugin retries rate-limited requests once; step 2 builds a dedicated Octokit with retry and throttle disabled for `fetchIssueOnce`, and tests 429.
- Risk: `pnpm typecheck` does not cover `server/test/**`; the new test helpers (`manual-timer.ts`) are only checked by running the tests.
- Risk: the Overview now issues `GET /pulls/:id/brief`; existing `OverviewTab.test.tsx` / `page.test.tsx` stubs need the route (unlisted routes answer 404 → brief error state, harmless but noisy).
- Risk: `brief.json` gains many keys; `e2e` flows waiting on Overview text (02) are unaffected, but check `e2e/specs` for any changed label.
- Possible new insights for the implementer to record: whether `@fastify/rate-limit` route config works with `nodeEnv: 'production'` in `inject`; how the openai / anthropic SDKs surface an aborted stalled body; whether `vitest list` collects `*.it.test.ts` without Docker.

### For reviewers
- architecture: new `brief` module rings (domain free of zod, shared contracts and `node:*`; wrapping and counting injected as functions); use cases take named ports, never `Container`; cross-module access only through facades wired in `composition.ts` (intent `readStored`, blast `radiusFor`, reviews `classifyPaths`, project-context `collectForWorkspace`, settings `resolveFeatureModel`); the brief-specific SDK gateway in `brief/infrastructure` instead of `adapters/llm` (only one consumer; duplication of request building is deliberate, see Recommendations); `ModuleOverrides.brief` test doubles; both `vendor/shared` copies identical for `brief.ts` and the `adapters.ts` addition; client placement (`review-summary.ts` promoted to the route level, Overview components route-private, `diff-viewer` gains a domain-free `highlight` prop, hooks in `src/lib/hooks/brief.ts`, type-only shared imports).
- security: every untrusted input (title, description, issue, intent, blast names, file paths, spec text) wrapped with all closing-delimiter spellings broken after a trusted "data, not instructions" rule; trusted lines built only from the fixed vocabulary and counts, wrap labels constant (no path or title outside a wrapped body); provider error bodies and answer text never copied into errors or logs; `overrides.llm` doubles in the suites throw, so no hidden model call goes unnoticed; no hunk body sent (sentinel test); model paths never used to read files and checked against PR files / blast map, lines against hunks / caller lines; answer schema-validated once, no re-ask; stored JSON parsed against the contract on read, corrupt rows logged without their text; Drizzle write errors wrapped; `brief:` log line carries ids, counts and outcome only; brief text rendered as plain text (NFR-07); deep-link `file` / `line` only matched against PR files and rendered lines; API keys only from `SecretsProvider`, provider named in `config_error` without the key; issue fetch limited to the PR's own repository, one request, 10 s; rate limit and per-PR lock bound paid calls.
