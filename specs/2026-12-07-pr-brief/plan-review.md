# Plan review: SPEC-02 PR Why + Risk Brief

Plan: `plan.md` (21 steps, G1–G8), spec: `spec.md` (approved, 57c3d89).
Reviewer: a fresh-context read-only subagent on **Claude Opus** (Plan agent type), with the prompt of
`docs/homework/hw5/evidence/5/plan-review-prompt.md` adapted to SPEC-02. **Not a model of another family:** the user
chose this option (2026-12-08). Read-only, checked plan claims against the code (openai 4.104.0,
@anthropic-ai/sdk 0.33.1 accept `fetch` and `maxRetries`; `withRetry` wraps the SDK retries; `GetPrIntent` and
`GetPrBlastRadius` call no model; old default asserted at `settings-models.it.test.ts:54`; rate-limit test precedent
at `intent.it.test.ts:525`).

Verdict: approve with changes.

## Findings

| # | Sev. | Where | Finding | Proposed fix |
|---|---|---|---|---|
| 1 | major | steps 14/15 / AC-37, AC-32 | repeatable-read does not tie head SHA to files: repo sync (`polling/routes.ts:41-55`) upserts `head_sha` without touching `pr_files`, so a brief built from old files is stored under the new SHA and never shows Outdated | store a fingerprint of the files used (path, +/−, patch) and treat a mismatch as stale, or document as a known limit; test: head moves, `pr_files` unchanged |
| 2 | major | step 12 (`trustedNotes`) / security | trusted "not available" line for a skipped document carries a repo-chosen `<path>` outside the untrusted wrapper; `wrapUntrusted` puts the label in `source="…"` (`reviewer-core/src/prompt.ts:34`) | trusted lines use fixed vocabulary only ("N spec documents skipped"); paths inside the wrapped block; every `wrap()` label a constant |
| 3 | major | step 18 / AC-38, AC-41, NFR-01 | "1 request in total" counted only on the brief's own `fetch`; an intent computed via `container.llm(...)` would not be counted | inject counting, throwing `overrides.llm` doubles (openai, anthropic, openrouter); assert 0 calls on GET, POST input reads |
| 4 | major | step 16 / AC-80 | invalid JSON → `invalid_answer` with no local repair; fenced JSON likely from deepseek on OpenRouter | parse with `parseWithRepair` (`platform/structured.ts`, local, not a re-ask); OpenRouter `provider: { require_parameters: true }`; test: fenced JSON → 1 request, success |
| 5 | minor | step 16 / NFR-04, NFR-08 | own SDK clients justified and layering-safe, but duplicate key mapping (`container.ts:169-184`), reasoning-model check (`openai.ts:23`), cost estimate | export and reuse `isReasoningModel`, `toJsonSchema`; use `container.priceBook.estimate`; SDK `timeout` explicitly > 90 s; fetch doubles reject on abort |
| 6 | minor | step 16 / AC-77, NFR-06 | "headers then body error" has no cause; provider error body could reach message or log | map to `provider_error`, no retry; fixed message text, never copy provider body |
| 7 | minor | steps 16/18/19 / NFR-08, NFR-09 | `ManualTimer.advance()` right after `inject()` can run before the deadline is set → flaky | `ManualTimer.waitForPending(n)` before advancing (10 s, 90 s, backoff) |
| 8 | minor | step 12 / AC-53 | line-boundary truncation leaves nothing for a one-line long description | fall back to a cut inside the line, still `[truncated]`; unit case |
| 9 | minor | step 16 | uses `ManualTimer` / `Timer` from step 15 but depends only on 2, 14 | add 15 to dependencies |
| 10 | minor | step 3 | `readStored`, `radiusFor` facades committed in G2 without a direct test | one unit test each in `intent-use-cases.test.ts`, `blast-use-case.test.ts` |
| 11 | minor | step 1 | shared fixture in `client/src/test/fixtures` read by a server test; `server-unit.yml` path filter misses it; copy identity only a one-off diff | fixture under `server/test/fixtures`; permanent test that both `brief.ts` copies are byte-identical |
| 12 | minor | step 7 / AC-15 | plan uses `K` (as `RunCostBadge`), spec says `<in>k→<out>k` | follow the spec or record a deviation |
| 13 | minor | step 4 / AC-50 | no case for a document via a linked enabled skill or a disabled skill | add both cases |
| 14 | minor | step 6 | "counted like ReviewRunAccordion" but accordion prefers `run?.blockers` (`ReviewRunAccordion.tsx:54`) | pass the run summary in, or describe as "CRITICAL findings not dismissed" |
| 15 | minor | scope | no feature creep; `fetchIssueOnce` also in the client `adapters.ts` copy (two-copy rule); edits to other modules are the facades the spec asks for | none |

## Accepted deviations (reviewer)
Browser-only Verify lines proven in jsdom, on condition that the manual live check (scroll below header, highlight,
Back, HTML as text) is recorded in `verification.md`; AC-37 via a reader double (finding 1 still applies); a path in
both PR and blast follows PR-file rules; budget step 4 cut by symbol-group rank (`blast-map.ts` keeps no per-caller
rank); `brief:` line also on `config_error` and `brief-cache:` prefix; banner counts like ReviewRunAccordion (with
finding 14); tab switch drops `file`/`line`; in-memory per-PR lock (one API instance); rate limit keyed by client IP,
tested with `nodeEnv: 'production'`.

## Decisions (user, 2026-12-08: «Да, все с рекомендациями»)
- Applied by implementation-planner: 1–14 as proposed.
- 1: files fingerprint stored with the brief; a mismatch counts as stale (realises AC-37 / AC-32, no spec change).
- 12: follow the spec, lower-case `k`.
