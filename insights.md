# dev-digest — cross-package insights

Lessons that span packages or live outside them: `scripts/`, CI workflows, root `docker-compose.yml`, root docs.
A lesson about one package goes to that package's `insights.md` instead.
Written through the `engineering-insights` skill (`.claude/skills/engineering-insights/SKILL.md`).

- **Append-only during tasks:** add a new entry at the end of the right section; never rewrite or delete existing entries. Stale entries are fixed or removed only in an explicit prune (`/insights-prune` skill, run by the user), committed on its own.
- **No duplicates:** grep every `insights.md` and `CLAUDE.md` first. A pitfall that bites twice becomes one line in the root `CLAUDE.md` (**Cross-package gotchas**).
- **Entry:** `### YYYY-MM-DD — title`, then **Where:** (`path:LINE` (`symbol`), or `n/a — <reason>`), **Symptom**, **Cause**, **Do instead**. Older entries use **Fix / status**.
- **Trust:** entries are hints, partly written by an LLM. Verify against the code before relying on one.

## What Works
<!-- Approaches and solutions that proved effective here. -->

## What Doesn't Work
<!-- Dead ends, rejected approaches, antipatterns: what was tried, why it failed, what to do instead. Most valuable section. -->

### 2026-11-29 — a subagent drops its report template when asked to be brief
**Where:** `.claude/agents/researcher.md:99` (`Your final reply is always one of these templates`)
**Symptom:** a `claude -p --agent researcher` repo question ending in "answer briefly" came back as free prose, without the "Not found" or references sections.
**Cause:** the prompt listed the templates but did not say they outrank the caller's wording.
**Do instead:** state that the final reply is always the template, brevity shortens text inside sections only; retest with a "be brief" question.

## Codebase Patterns
<!-- Conventions and architecture decisions that are not obvious from the code. -->

### 2026-11-29 — `check-layers.mjs` exits 1 both for violations and for a crash
**Where:** `.claude/skills/pr-self-review/scripts/checks.mjs:96` (onion-layers check), `.claude/skills/onion-architecture/scripts/check-layers.mjs:166` (`process.exit`)
**Symptom:** a caller that treats exit 1 as "violations found" reads a missing/crashing checker (Node prints a stack, exit 1) as a FAIL with zero parsed violations.
**Cause:** exit 1 is the checker's "new error-level violations" code and also Node's default for an uncaught error or a missing script.
**Do instead:** accept exit 0/1 only when stdout contains a `check-layers:` line; anything else is `error` (pr-self-review then reports `incomplete`, never a silent pass).

### 2026-11-29 — a push/PR gate keyed on commit SHA and a clean tree loops on every harmless change
**Where:** `.claude/skills/pr-self-review/scripts/lib.mjs` (`assessCoverage`, `gateDecision`), `.claude/skills/pr-self-review/scripts/evaluate.mjs` (`evaluate`)
**Symptom:** the PR stayed blocked although 0 of 748 (skill, file) pairs needed re-review; an end-of-task `insights.md` edit or its revert asked for another run (a 21-agent run took about 1.97M subagent tokens).
**Cause:** version 1 compared the review's HEAD SHA and dirty flag, while the per-file content cache was ignored by the gate.
**Do instead:** judge HEAD by blob id against the cache; keep the gate independent of commits, the working tree and files no blocking skill owns.

### 2026-12-03 — a new agent in `agent-guard.mjs` is not guarded until `settings.json` names it too
**Where:** `.claude/settings.json:50` (agent-guard `case` pattern), `.claude/hooks/agent-guard.mjs:18` (`IN_PLACE`)
**Symptom:** the hook's `verdict` tests pass for an agent that the live session never sends to the hook (read from the wiring, not reproduced).
**Cause:** the hook command is a shell `case` that starts `node` only when the input contains one of the listed agent names.
**Do instead:** add the name to the `case` pattern and to `GUARDED` in `.claude/hooks/agent-guard.test.mjs`, whose `wiring` test checks the pattern only for the names in that list.

### 2026-12-06 — test-writer and doc-writer cannot write into a new package
**Where:** `.claude/hooks/agent-guard.mjs:26` (`TEST_PATHS`), `.claude/hooks/agent-guard.mjs:39` (`DOC_PATHS`, `DOC_DENIED`)
**Symptom:** for `mcp-server/` the test-writer is refused on `mcp-server/test/**` and the doc-writer on `mcp-server/README.md`; both lists name only `server|client|reviewer-core|e2e`, and `CLAUDE.md`/`insights.md` are denied to the doc-writer everywhere.
**Cause:** the guard allow-lists paths per known package; a new package is outside every list.
**Do instead:** when a plan adds a package, give its tests and package docs to the implementer (or ask the user to extend the guard lists in a separate change); never route them to test-writer/doc-writer until the lists name the package.

### 2026-12-16 — pr-self-review passes a new package that no routing rule names
**Where:** `.claude/skills/pr-self-review/references/routing.json:193` (`security` rules)
**Symptom:** `evals/` (60 new files, with `spawn` and API-key handling) got a PASS with 0 findings; the security reviewer saw only `.github/workflows/` and `scripts/`.
**Cause:** the globs name `server|client|reviewer-core|e2e`; files of another package appear only under "Not covered by any skill" and do not affect the verdict.
**Do instead:** read that list before trusting a PASS; when a package is added, add its globs to the `security` rules in the same change.

### 2026-12-24 — test-writer cannot link `node_modules` into a scratch copy, so its red proof stops at "module missing"
**Where:** `.claude/hooks/agent-guard.mjs:502` (`ln` operands), `.claude/agents/test-writer.md` (red/green proof)
**Symptom:** in HW7 stage I1, groups G2 and G3 got the same refusal for `ln -s <repo>/server/node_modules <scratch>/red/server/node_modules`, so the test-writer did no mutation proof. Its red was only "Failed to load url" or a missing export. Write targets given as `$VAR/...` are refused too.
**Cause:** agent-guard treats the `ln` source operand as a write target outside the allowed test paths.
**Do instead:** accept import-level red for a new module and check green after the implementer. When a real mutation proof matters, prepare the scratch copy with linked `node_modules` in the main session before starting the test-writer, and give it literal absolute paths.

## Tool & Library Notes
<!-- Dependency and tooling quirks: name the package and version. -->

### 2026-11-21 — Claude Code shell check blocks `cd`/`cat` into `[repoId]` route folders
**Where:** n/a — Claude Code harness behavior; the affected paths are the `client/src/app/repos/[repoId]/` folders, no specific line
**Symptom:** Bash calls touching `client/src/app/repos/[repoId]/...` are refused ("cd whose target cannot be resolved", or "could not be checked for dangerous rm") even with no `rm`.
**Cause:** the bracketed Next.js dynamic-segment paths confuse the harness's command parser.
**Do instead:** use Read/Edit/Write with absolute paths, or a script in the scratchpad that takes the client root as an argument.

### 2026-11-29 — skill-creator `run_eval` reads ~0% triggers for code-placement skills
**Where:** n/a — external tool (skill-creator `scripts/run_eval.py`, `run_single_query`), not repo code
**Symptom:** `trigger-evals.json` for `frontend-architecture` scored 0/10, then 1/10 should-trigger hits, even with a "load it FIRST" description.
**Cause:** `run_eval` returns False at the first tool call that is not `Skill`/`Read` of the skill. Here, `engineering-insights` ("call at the START of every task") fires first, and for "where should this code go" queries Claude runs `Bash`/`Glob` on the code before loading any skill. Also, `run_eval` writes temp files into `<project>/.claude/commands/`.
**Do instead:** run it in a scratch copy of `.claude/skills` without `engineering-insights`, never in the shared checkout. Read the score as "skill loaded before any exploration", not as "skill used". For real usage, run `claude plugin eval` on the case folders. Details: `.claude/skills/frontend-architecture/evals/RESULTS.md`.

### 2026-11-29 — Node 22 `node --test <directory>` fails with MODULE_NOT_FOUND
**Where:** n/a — Node v22.23.5 test runner CLI, not repo code (affects `.claude/skills/pr-self-review/scripts/pr-self-review.test.mjs`)
**Symptom:** `node --test .claude/skills/pr-self-review/scripts/` → `Cannot find module '…/scripts'`, 1 failing pseudo-test.
**Cause:** in Node 22 the positional args of `--test` are files/globs; a bare directory is loaded as a module.
**Do instead:** pass the file (`node --test …/pr-self-review.test.mjs`) or a glob (`node --test '…/*.test.mjs'`).

### 2026-11-29 — PreToolUse hook `if: "Bash(git push*)"` also fires for compound commands
**Where:** `.claude/settings.json` (`hooks.PreToolUse`, pr-self-review gate)
**Symptom:** worry that `cd repo && git push` slips past an `if`-filtered hook.
**Cause:** the `if` rule is matched per subcommand like permission rules; verified live: `cd … && git push --dry-run` was blocked by the gate.
**Do instead:** keep `if` filters (they avoid spawning node on every Bash call and make `onFailure: "block"` safe), plus a regex in the script for forms `if` can't see (`git -C path push`).

### 2026-11-29 — check a branch in the browser without touching the dev DB or `client/.next`
**Where:** `scripts/e2e.sh:148` (`next dev -p "$WEB_PORT"`)
**Symptom:** `e2e.sh` starts a second `next dev` in `client/`, which shares `.next` with a dev server already on :3000 (risk read from the script, breakage not reproduced); it also needs `agent-browser`.
**Cause:** the script isolates ports and Postgres, not the build directory.
**Do instead:** rsync `server client reviewer-core e2e` (no `node_modules`, `.next`, `.env`, clones) to a scratch dir, symlink each `node_modules`, run a throwaway Postgres on :5433, then migrate, seed and start API :3101 and web :3100 from the copy. This worked with the Browser pane.

### 2026-11-29 — pr-self-review can need more reviewers than can run at once
**Where:** `.claude/skills/pr-self-review/SKILL.md:62` (`all in one message`)
**Symptom:** with 33 reviewer groups, only 20 Agent calls started; the rest failed with `Concurrent subagent limit reached`.
**Cause:** Claude Code caps concurrent subagents (`CLAUDE_CODE_MAX_CONCURRENT_SUBAGENTS`, 20 in that session).
**Do instead:** launch the failed groups in waves as slots free up, then check `run/findings/` against `run/prompts/` before finalize.

### 2026-11-29 — Claude Code 2.1.302 subagents get Grep/Glob without Bash when `tools` lists them
**Where:** `.claude/agents/researcher.md:4` (`tools`)
**Symptom:** native Linux/macOS builds have no Grep/Glob by default, so a no-shell search agent looks impossible.
**Cause:** searches normally go through Bash; naming `Grep, Glob` in an agent's `tools` without `Bash` restores them for that agent.
**Do instead:** for a read-only agent list `Read, Grep, Glob` and omit `Bash` (and `Skill`, so it cannot invoke skills); check the `init` event of `--output-format stream-json`.

### 2026-11-29 — a subagent that has `Bash` silently loses the `Grep, Glob` named in its `tools`
**Where:** `.claude/agents/implementer.md:4` (`tools`)
**Symptom:** in a headless trial run on 2.1.302 the `implementer` listed only Read, Edit, Write, Bash and Skill, while the read-only `planner` had Read, Grep and Glob.
**Cause:** on native builds searches go through Bash, so the two names are dropped without an error once `Bash` is in the list.
**Do instead:** word search steps in a Bash agent's prompt so that `grep` through Bash also satisfies them, and ask a trial run to list its tools.

### 2026-11-29 — headless `claude -p` in an untrusted clone runs settings hooks but ignores allow rules
**Where:** `.claude/settings.json` (`hooks.PreToolUse`, `permissions.allow`)
**Symptom:** a trial run in a fresh clone printed `Ignoring 12 permissions.allow entries … workspace has not been trusted`, while `agent-guard` still refused Edit, Write, Bash and Agent calls (Claude Code 2.1.302).
**Cause:** on this version the trust dialog gates the project allow list, not the project's settings hooks.
**Do instead:** test hooks and agents in a disposable clone with `--agent`, passing the needed commands through `--allowedTools`; do not mark the clone as trusted just for that.

### 2026-11-30 — agent-browser fails under a deep `HOME`
**Where:** n/a — external CLI (agent-browser 0.45.0)
**Symptom:** every flow fails at `agent-browser open`; the direct command says `Session name 'default' is too long. Socket path would be 133 bytes (max 103)`.
**Cause:** the daemon socket lives under `HOME`, and a scratch `HOME` for a keyless `./scripts/e2e.sh` run is long.
**Do instead:** also set `AGENT_BROWSER_SOCKET_DIR` to a short directory, such as one under `/run/user/<uid>/`.

### 2026-12-06 — the PR gate judges the main checkout, so Claude cannot open a PR for a side test branch
**Where:** `.claude/skills/pr-self-review/scripts/gate.mjs` (`$CLAUDE_PROJECT_DIR` HEAD), `.claude/settings.json` (`hooks.PreToolUse`)
**Symptom:** opening a 1-file test PR from a temporary `git worktree` is blocked with the main branch's numbers (31 files, 2025 lines); `cd <worktree> && …` does not help, and even a `printf`/heredoc whose text contains the PR-create command is blocked.
**Cause:** the gate evaluates the HEAD of `$CLAUDE_PROJECT_DIR`, not the cwd or `--head` branch, and matches the command text.
**Do instead:** push the test branch (push from the worktree passes), then ask the user to run the PR-create command in their own terminal; write files that mention the command with the Write tool, not Bash.

### 2026-12-06 — `gh pr edit` fails on this fork with a Projects (classic) GraphQL error
**Where:** n/a — external CLI (`gh`, GitHub GraphQL `repository.pullRequest.projectCards`)
**Symptom:** `gh pr edit 6 --body …` exits 1: "Projects (classic) is being deprecated … (repository.pullRequest.projectCards)".
**Cause:** `gh pr edit` still queries `projectCards`, which GitHub now rejects.
**Do instead:** `gh api -X PATCH repos/<owner>/<repo>/pulls/<n> -f body="…"` (or `-f title=…`).

### 2026-12-07 — a side session in a shared checkout cannot Write or Edit files under `.claude/`
**Where:** n/a — Claude desktop app harness (PreToolUse hook on sessions started from another session)
**Symptom:** stage 1b (rename `planner` → `implementation-planner`) got "is in this folder's .claude folder … This session only shares the folder, so it can't edit them" on Write; `git mv` through Bash had already passed, leaving a half-done rename in the index.
**Cause:** the app reserves `.claude/` (agents, hooks, settings) to the session that owns the folder.
**Do instead:** plan agent, hook and settings changes for the owning (dispatcher) session; a side session writes the new files and a `git apply`-able patch into its evidence folder, checks it with `git apply --check` and runs hook tests on a scratch copy of `.claude/`.

### 2026-12-07 — Claude Code session logs: count usage per message id, find launches anywhere in the file
**Where:** `.claude/skills/workflow-retro/scripts/lib.mjs:69` (`analyzeRecords`), `.claude/skills/workflow-retro/scripts/lib.mjs:212` (`launchedBy`), `.claude/skills/workflow-retro/scripts/retro.mjs:116` (`nestedSpawn`)
**Symptom:** summing `message.usage` over assistant records nearly doubled the tokens (stage 2: 257 records, 138 requests); taking `derived-from` from the first line missed most launched sessions, and a "btw" chat was counted with a copy of its parent's history; nested subagents had no description.
**Cause:** (Claude Code 2.1.335) streaming writes one record per content block with the same `message.id` and usage; `derived-from` records sit anywhere and list several relations (`fork`, `compact`, `clear`, `resume`, `launch` with `started`), and a btw fork has both `fork` and `launch`; `subagents/agent-*.meta.json` of depth 2+ has `parentAgentId` but no `toolUseId`, and a skill with a forked context (e.g. `code-review`) spawns one from a `Skill` call; an Agent result's `totalTokens` is the last request's size, not the subagent's total.
**Do instead:** dedupe requests by `message.id` (also across logs), take `via: launch` whose `started` is the file's own id and skip it when the same parent is a `fork`, match nested agents to the parent's last Agent/Skill call before their start, and use `retro.mjs` instead of reading the jsonl by hand.

### 2026-12-07 — a PR meant for the fork landed in the course upstream; closing it deleted the head branch
**Where:** n/a — `gh` CLI and GitHub UI with remotes `origin` = `mshcherb/dev-digest`, `upstream` = `ai-agentic-engineering-neo/dev-digest`
**Symptom:** a demo PR for `demo/spec-violation` appeared as upstream PR #336 (896 files, visible to the whole course) instead of in the fork; after it was closed, `gh pr create --repo mshcherb/dev-digest …` failed with "Head sha can't be blank … Head ref must be a branch".
**Cause:** `gh` / the GitHub compare page default to the parent repository of a fork; closing the PR with "Delete branch" removed the pushed head branch.
**Do instead:** every `gh pr …` command, yours or one handed to the user, carries `--repo mshcherb/dev-digest --base main`; never open PRs upstream. Check with `gh pr list --repo mshcherb/dev-digest` right after; if the head branch is gone, re-push it (`git ls-remote origin 'refs/heads/<branch>'`).

### 2026-12-15 — a "without skill" subagent still sees the installed skill's description
**Where:** `scripts/skill-eval/run.mjs:32` (`runOne`)
**Symptom:** subagent baselines for `unit-testing` commented nearly every `expect` (50 of 53), a project-only rule; isolated baselines on another fixture commented 0 of 35.
**Cause:** (likely, fixtures differed) the skill is in `.claude/skills/`, so its description with all six rules is in every subagent's skill list, even when the prompt forbids using skills.
**Do instead:** run both configurations with `scripts/skill-eval/run.mjs` in a workspace outside the repo, and check `skills: []` in the `init` event of `transcript.jsonl`.

### 2026-12-15 — an LLM grader of the form "each X is good" passes a file that has no X
**Where:** `.claude/skills/unit-testing/evals/pr-summary-llm/graders/09-comments-state-behaviour.md:7` (grader text), `scripts/skill-eval/judge.mjs:24` (`SYSTEM`)
**Symptom:** Haiku passed 9 of 9 baseline test files that had no comments at all, 3/3 votes ("no violations"); the negative control with bad comments had not shown it.
**Cause:** a universal statement is vacuously true; the earlier baseline had comments only because it saw the skill description.
**Do instead:** word the grader as "the file has X, and each X ..." and include a file without any X in the judge's negative control.

### 2026-12-16 — `eval:delta` prints n/a for series taken in another checkout path
**Where:** `evals/src/records/record.ts:45` (`nodeid`), `evals/src/delta.ts:85`
**Symptom:** a side session may not write `.claude/`, so the changed agent was measured in a scratch copy; `pnpm eval:delta v1 v2` then listed every practice twice with `n/a`.
**Cause:** `nodeid` starts with the absolute test path, and delta matches tests by it.
**Do instead:** replace the copy's root with the repository root in `evals/results/repeat-<label>.json` (`sed`) before `eval:delta`.

### 2026-12-17 — `sdd.mjs coverage` does not see an AC whose id is followed by a priority tag
**Where:** `.claude/skills/run-plan/scripts/lib.mjs:30` (`ID_DEF`)
**Symptom:** every step "covers AC-NN, which the spec does not define", exit 1, although the spec has all of them.
**Cause:** an id counts as defined only when `:`, `.`, a dash or a cell border follows it; `- AC-01 (P1): …` does not match.
**Do instead:** write the tag after the colon, `- AC-01: (P1) …`, and run the coverage command on the spec before approving it.

### 2026-12-20 — a `context: fork` skill gets no conversation history
**Where:** `.claude/skills/workflow-retro/SKILL.md:4` (`context: fork`)
**Symptom:** the retro's old default mode read "this conversation only"; under `context: fork` it would have had nothing to read.
**Cause:** `context: fork` starts a clean subagent with the skill body and the arguments; it does not fork the chat (Claude Code docs, issue anthropics/claude-code#17283).
**Do instead:** a forked skill takes every input from disk or its arguments (here `retro.mjs --no-linked`, mode `session`); keep `disable-model-invocation: true` when only the user may start it.

### 2026-12-20 — an empty-tmpdir eval control still reads the repo; `canUseTool` cannot stop it
**Where:** `evals/src/runtime/confine.ts:84` (`confineHook`), `evals/src/runtime/run-claude.ts:92` (`confineToCwd`), `evals/src/dsl/case.ts:216` (contrast control)
**Symptom:** the CLAUDE.md contrast control (cwd = empty tmpdir, `settingSources: []`) read `reviewer-core/insights.md` by absolute path, so the negative was flaky and the case was turned into a trace. Also a `Read` of a missing file counted as "read" in `filesRead`.
**Cause:** cwd is no sandbox. Under `permissionMode: "dontAsk"` a tool in `allowedTools` is approved by the allow rule and never reaches `canUseTool` (SDK 0.3.327), so `canUseTool` cannot deny it; the trace took every `tool_use` block, before its result.
**Do instead:** run a control with `confineToCwd: true`: a PreToolUse hook denies Read/Grep/Glob whose path or glob base resolves outside cwd (a hook deny beats the allow rule; checked live: confined run denied, unconfined run read the file). `filesRead` now drops a Read whose `tool_result` is an error.

### 2026-12-25 — `sdd.mjs` parses commit-plan step ranges and wrapped `covers:` lines wrongly, and its no-progress check counts rows only
**Where:** `.claude/skills/run-plan/scripts/lib.mjs:121` (`commitGroups`), `.claude/skills/run-plan/scripts/lib.mjs:89` (`planSteps` covers), `.claude/skills/run-plan/scripts/lib.mjs:253` (`fixDecision`)
**Symptom:** `coverage` reported "step 2 is in no commit group" for a group listed as `1–4`, and "AC-07 is covered by no step" when the id sat on a wrapped `covers:` line; `fixes --start-round` returned `stop` ("no progress") when a round closed 2 rows and the re-review opened 2 new ones.
**Cause:** steps are read with `/\d+/g` (a range gives its two ends), `covers:` is read from one line only, and progress compares the count of rows to fix with the previous round's count, not their ids.
**Do instead:** in `plan.md` list every step number (`1, 2, 3, 4`) and keep each `covers:` on one line; after a `stop` that only reflects new findings, ask the user and run the extra round by hand, noting it in the report.

## Recurring Errors & Fixes
<!-- Error message or symptom → cause → exact fix. -->

### 2026-11-29 — a colon followed by a space in an agent `description` breaks the YAML frontmatter
**Where:** `.claude/agents/researcher.md:3` (`description`)
**Symptom:** a strict YAML parser fails with `mapping values are not allowed here`; headless `claude -p --agent researcher` runs still answered like the agent, so behaviour tests did not show it.
**Cause:** `description` is an unquoted YAML scalar, where `: ` starts a new mapping.
**Do instead:** avoid `: ` in unquoted frontmatter values (or quote the value) and after each edit parse the frontmatter, e.g. `python3 -c` with `yaml.safe_load`.

### 2026-12-06 — agent-guard blocks a Bash command that merely contains the word `db:seed` or `seed`
**Where:** `.claude/hooks/agent-guard.mjs:147` (`words.some(... db:seed ...)`)
**Symptom:** an implementer's `Bash` call writing a test file or editing docs via heredoc/python was refused with "migrating or seeding the development database is not allowed", although it ran nothing against the DB.
**Cause:** the hook scans the words of the whole command string, including heredoc bodies and python snippets, not only the program being run.
**Do instead:** create or edit files that mention `db:seed` with the Write/Edit tools, not through a Bash heredoc or `python3 -`; keep Bash for commands that run.

### 2026-12-16 — eval cases imported from the course test another harness
**Where:** `evals/agents/architecture-reviewer/architecture-reviewer.cases.ts:35` (`cases`), `evals/workflow/review-workflow.cases.ts:29` (`expectFilesRead`)
**Symptom:** the first CI run was red although the agents behaved well: the cases wanted rule ids, severities and a PASS/FAIL gate our `architecture-reviewer` does not have, and docs such as `server/docs/api-contracts.md` that do not exist here. After a first fix one workflow case still failed in CI: its prompt asked for API conventions, the check wanted `server/insights.md`.
**Cause:** the cases came with the `evals/` package and were never run here; the first fix was checked with a single run.
**Do instead:** before trusting a case, compare each practice with the agent's report format and each expected file with the repository, check that the prompt asks for that file's subject, and run the case 5 times.

### 2026-12-25 — `verify:l06` fails in a fresh worktree with "evals/node_modules is missing"
**Where:** `server/scripts/verify-l06-extra.mjs:53` (`eval-quality`)
**Symptom:** `pnpm verify:l06` in `server/` ran all 276 tests green, then exited 1 on `FAIL eval-quality`.
**Cause:** the extra script runs `pnpm eval:quality` in `evals/`, which has its own lockfile and no install in a new worktree.
**Do instead:** run `pnpm install --frozen-lockfile` in `evals/` before `verify:l06`.

### 2026-12-26 — `push-test-gate` runs suites on the working tree, so uncommitted red tests block any push
**Where:** `.claude/hooks/push-test-gate.mjs:24` (`client-unit` suite), `.claude/hooks/push-test-gate.mjs:261` (suite `cwd` = working tree)
**Symptom:** `git push origin <older-sha>:<branch>` is denied with `client-unit (failed)` although the pushed commit is green.
**Cause:** the hook runs vitest in the checkout, not on the pushed commit; red tests left by `test-writer` (TDD red phase) are in the tree.
**Do instead:** push before the red phase, or after the implementation turns the tests green; never commit the red tests just to push.

## Session Notes
<!-- Dated wrap-ups: what changed, what is left. 2–3 lines each. -->

### 2026-11-29 — pr-self-review skill + push/PR gate
Added `.claude/skills/pr-self-review` (routing → parallel skill reviewers + deterministic checks → verified criticals → verdict in code) and Bash hooks in `.claude/settings.json`; `git push` / `gh pr create|merge` now need a passing review of HEAD. Evals iteration-1: 100% vs 70% baseline; in checkouts without `node_modules` the verdict is `incomplete`. Left: make `devdigest/self-review` a required check in GitHub branch protection (user setting).

### 2026-12-20 — feature-demo-video skill + `demo-video/` package
Added `.claude/skills/feature-demo-video` (adapted: dark theme, Linux Chromium, DevDigest section) and `demo-video/` (Remotion + Playwright capture + ElevenLabs one-take voice pipeline); first output: 1:52 Eval Pipeline demo, 1 529 of 10 000 free credits. Left: `demo-video/` is in no CI filter and no pr-self-review routing rule (see «pr-self-review passes a new package…»).

## Open Questions
<!-- Unresolved issues. When one is answered, add a new entry in the right section that cites this title. -->

- resolved 2026-11-22: «README advises `docker compose down -v`, e2e README forbids it» (asked 2026-11-21) — f4441c1 replaced the root README's "Reset everything" with "Need a clean DB" (`README.md:160`); all docs now agree: clean DB via `./scripts/e2e.sh`, never `down -v` (root `CLAUDE.md`, **Do not touch**).
