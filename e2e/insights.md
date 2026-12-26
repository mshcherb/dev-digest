# e2e — insights

Lessons for anyone working in `e2e/`.
Written through the `engineering-insights` skill (`.claude/skills/engineering-insights/SKILL.md`).

- **Append-only during tasks:** add a new entry at the end of the right section; never rewrite or delete existing entries. Stale entries are fixed or removed only in an explicit prune (`/insights-prune` skill, run by the user), committed on its own.
- **No duplicates:** grep every `insights.md` and `CLAUDE.md` first. A pitfall that bites twice becomes one line under **Gotchas** in `CLAUDE.md`.
- **Entry:** `### YYYY-MM-DD — title`, then **Where:** (`path:LINE` (`symbol`), or `n/a — <reason>`), **Symptom**, **Cause**, **Do instead**. Older entries use **Fix / status**.
- **Trust:** entries are hints, partly written by an LLM. Verify against the code before relying on one.

## What Works
<!-- Approaches and solutions that proved effective here. -->

## What Doesn't Work
<!-- Dead ends, rejected approaches, antipatterns: what was tried, why it failed, what to do instead. Most valuable section. -->

## Codebase Patterns
<!-- Conventions and architecture decisions that are not obvious from the code. -->

### 2026-11-22 — the hermetic stack isolates DB and ports, not secrets
**Where:** `scripts/e2e.sh:40` (`export DATABASE_URL`), `server/src/platform/container.ts:158` (`secrets.get('GITHUB_TOKEN')`)
**Symptom:** with a real `GITHUB_TOKEN` in `~/.devdigest/secrets.json`, flows are slower, and the e2e API logs GitHub errors for `acme/payments-api`.
**Cause:** `SecretsProvider` reads the developer's secrets file. The PR list and detail routes try GitHub, fail, and fall back to the seeded rows.
**Do instead:** expected; flows still pass. Do not "fix" it by stubbing GitHub in the seed.

### 2026-12-01 — flow 08 reads an open file card from the "No diff text available" text
**Where:** `e2e/specs/08-smart-diff.flow.json:28` (`wait --fn`), `server/src/db/seed.ts:120` (`prFiles`)
**Symptom:** after a seed change, the group-button steps of flow 08 fail although the UI works.
**Cause:** the seeded PR files have no patch, so an open card shows only that text and a collapsed one nothing; the steps also assume every seeded file is at most 200 lines and only Core has files.
**Do instead:** when you add a patch, a file over `AUTO_EXPAND_MAX_LINES` or a second non-empty group to the seed, rewrite those steps (and the flow 08 rows in `e2e/docs/how-e2e-works.md`) in the same change.

### 2026-12-07 — a new flow needs a row in two docs
**Where:** `e2e/README.md:108` (flow table), `e2e/docs/how-e2e-works.md` (determinism table)
**Symptom** A new flow was documented only in `how-e2e-works.md`; the flow table in the README stayed one row short.
**Cause** The README holds the one-row-per-flow table, `how-e2e-works.md` only the per-assertion text sources.
**Do instead** For every new `NN-*.flow.json`, add a row to both files, naming the message keys the flow waits for.

### 2026-12-26 — a page-wide `button[aria-expanded]` count breaks when the page header gains a popup trigger
**Where:** `e2e/specs/08-smart-diff.flow.json:36`, `e2e/specs/08-smart-diff.flow.json:45`, `client/src/app/repos/[repoId]/pulls/[number]/_components/RunAgentsPicker/RunAgentsPicker.tsx:99` (`RunAgentsPicker`)
**Symptom** On CI, flow 08 failed at "Original order is pressed and the files are listed without groups": `document.querySelectorAll('button[aria-expanded]').length === 0` was never true.
**Cause** The PR header now always renders the agent picker trigger with `aria-expanded="false"` and `aria-haspopup="dialog"`. That is correct ARIA, but the flow counted every button on the page as a group header.
**Do instead** Count disclosure buttons only inside the region under test: here `…find((b) => b.textContent.trim() === 'Original order')?.closest('section')?.querySelectorAll('button[aria-expanded]')`, which is the DiffTab `<section>` holding the SmartGroup headers. Never `document.querySelectorAll('button[aria-expanded]')` across the whole page.

## Tool & Library Notes

### 2026-12-19 — `agent-browser screenshot --full` captures only the first screen of an app page
**Where:** n/a — agent-browser CLI behaviour with the app shell's inner scroll container
**Symptom:** a "full page" screenshot of the Evals tab stopped at the viewport bottom, with no run history in it.
**Cause:** the document does not scroll; the app shell's `main` (overflow `auto`) does, and `--full` measures only the document.
**Do instead:** `eval` a script that finds the heading's nearest `overflowY: auto|scroll` ancestor and sets its `scrollTop`, then take a normal screenshot of each section.
<!-- Dependency and tooling quirks: name the package and version. -->

### 2026-11-30 — `wait --text` sees CSS-transformed text
**Where:** `client/src/components/diff-viewer/comments.ts:169` (`textTransform`), `e2e/specs/08-smart-diff.flow.json:20` (`wait --text`)
**Symptom:** waiting for the heading as written in `messages/en` does not match.
**Cause:** agent-browser 0.45.0 checks `document.body.innerText`, which applies `text-transform: uppercase` (checked on a static page).
**Do instead:** assert such headings in upper case.

## Recurring Errors & Fixes
<!-- Error message or symptom → cause → exact fix. -->

### 2026-11-29 — a UI label change breaks `wait --text` while every package test passes
**Where:** `e2e/specs/04-pr-findings.flow.json:12` (`wait --text`), `client/src/app/repos/[repoId]/pulls/[number]/_components/ReviewRunAccordion/ReviewRunAccordion.tsx:92` (`verdictMeta.labelKey`)
**Symptom:** CI `browser flows` fails with `agent-browser wait --text request changes`; client unit tests and typecheck are green.
**Cause:** moving the verdict to i18n changed the rendered text from `request changes` (`verdict.replace("_", " ")`) to `Request changes`; `wait --text` did not match the new casing.
**Do instead:** when changing visible text or `client/messages/en/*.json`, grep `e2e/specs/` for the old string and update the flow and the table in `e2e/docs/how-e2e-works.md`.

### 2026-11-30 — opening seeded PR #482 asks for a paid intent computation
**Where:** `client/src/lib/hooks/intent.ts:61` (`useEnsureIntent`), `scripts/e2e.sh:40` (`DATABASE_URL` export)
**Symptom:** a flow or a browser check on an isolated stack can spend money; without keys the API log shows `POST /pulls/:id/intent` answered 500.
**Cause:** the isolated stack reads the developer's `~/.devdigest/secrets.json` and environment keys.
**Do instead:** run the stack from a copy without `.env` under `env -i HOME=<empty dir>`.

## Session Notes
<!-- Dated wrap-ups: what changed, what is left. 2–3 lines each. -->

## Open Questions
<!-- Unresolved issues. When one is answered, add a new entry in the right section that cites this title. -->
