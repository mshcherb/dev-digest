---
name: run-plan
disable-model-invocation: true
description: User-only /run-plan. Executes an approved, committed Development Plan (specs/<slug>/plan.md) as an orchestrator over subagents - a baseline test run, the implementer per commit group (it also writes the plan's tests; two implementers at once only for parallel groups in different packages), an evidence pack, architecture and security reviews, fix rounds with delta re-reviews until the findings are closed or a stop condition asks the user, and a final plan-verifier report saved as verification.md. test-writer and an early plan-verifier pass are opt-in flags. spec-creator and implementation-planner are not part of it; run them by hand first. Commits each stage; never pushes.
argument-hint: '<specs/<slug>/plan.md | slug> [--mode single|multi] [--with-tests] [--verify-early] [--e2e <flows>] [--max-fix-rounds N]'
---

# /run-plan — execute an approved plan

You are the orchestrator. Subagents do the work; you route inputs and outputs, keep the run state, ask the
user at the gates and commit. Run in the main session: subagents cannot start subagents or ask the user.
The spec and the plan exist already: `spec-creator` and `implementation-planner` are run by hand (or by the
optional `/sdd`) before this command. Never start them from here.

## Rules for the whole run
- **Delegate, do not do.** Code, tests and reviews come from the agents (`implementer`, `test-writer`,
  `architecture-reviewer`, `security-reviewer`, `plan-verifier`, `doc-writer`). You edit only `state.json`
  through the script, `fixes.md` in the run folder, and files the user hands you.
- **Pass paths, not text.** Agents read `spec.md`, `plan.md`, evidence and logs themselves. Never paste a whole
  spec, plan, diff or log into a prompt, and never Read a whole log: use `summary.json` and its tails.
- **State on disk.** `node .claude/skills/run-plan/scripts/sdd.mjs` (from the repository root, JSON on stdout)
  keeps `.claude/agent-runs/<slug>/state.json` (git-ignored). Record every stage (`stage`) and commit
  (`commit`). After a context compaction, Read this file and `state.json` again and continue from `stage`.
- **Questions.** An agent's `needs-input` questions go to the user: up to 4 at a time with AskUserQuestion
  (the agent's options, its recommendation first), more as one numbered list in your message, then wait.
  Send the answers back to the same agent with SendMessage (its agent id), never to a new one. Never answer
  for the user; an assumption of yours is marked as yours.
- **Agents run in the current tree:** never pass `isolation`. Read-only agents may run in parallel; at most
  two writing agents at once, and only as step 2 allows.
- **Commits** use explicit paths, never `git add -A`, `.` or `-u`. End every message with the attribution
  trailer your session requires. Never push, never open a PR, never amend or rewrite history.
- **Stop and ask** when an agent reports `blocked`, a script exits 2, or anything would need a change the
  approved spec or plan does not cover. A spec or plan change goes back to the user, who reruns
  `spec-creator` or `implementation-planner`.

## Options (defaults are the cheap first-run setup)
| Flag | Default | Effect |
|---|---|---|
| `--mode single\|multi` | asked at the gate | `multi` lets two implementers run at once for groups the plan marks as parallel |
| `--with-tests` | off | `test-writer` writes the acceptance tests from the spec with red/green proof (step 3), and test gaps in fix rounds go to it |
| `--verify-early` | off | a first `plan-verifier` pass runs beside the architecture review (step 4), so plan gaps join the first fix round |
| `--e2e <flows>` | none | these e2e flows (`E2E_ONLY`) run in the evidence pack; never all flows |
| `--max-fix-rounds N` | 3 | the fix loop stops and asks after N rounds |
Without `--with-tests` the implementer writes the tests the plan's test plan lists (named `AC-NN: …`) as part
of its steps; there is no separate red proof, and the final verifier's traceability shows what has no test.

## Preconditions
1. Slug from the plan path or the argument. No `state.json` → `sdd.mjs init <slug>` with the flags.
2. `sdd.mjs preflight specs/<slug>/spec.md`: a clean tree on a feature branch, spec `approved`.
3. `sdd.mjs coverage specs/<slug>/spec.md specs/<slug>/plan.md` exits 0. Problems → show them and stop: the
   user fixes the plan with `implementation-planner`.
4. `spec.md` and `plan.md` are committed (`git log -1 -- <file>` finds them, the tree is clean). If
   `planCommit` is not in the state, `sdd.mjs commit <slug> plan <sha of the last plan.md commit>`.
5. **★ Gate.** No `approvedRun` in the state: show the commit groups, the test plan and the options in force,
   and ask: run single / run multi (only if the plan has parallel groups) / stop. Approval also allows every
   commit of the run (groups, tests, fixes, verification, docs), with explicit paths and no push; say so.
   Then `state <slug> mode="…" approvedRun=true`.

## Steps

### 1. Baseline
`stage <slug> baseline`; `sdd.mjs checks <slug> baseline --packages <packages of the commit groups>`.
Failures are earlier failures: they stay in `baseline/summary.json` and go to every agent as "known red", not
to be fixed. If the baseline cannot run at all (tooling), stop and ask.

### 2. Implementation, one commit per group
`stage <slug> implement`. Take the groups of `### Commit plan` in order.
- **single mode** or a group with `may run beside: none`: one `implementer` for the group.
- **multi mode** and two groups that the plan marks as beside each other, in different packages: start the two
  implementers in one message. Never more than two writing agents at once.
- Prompt: the plan path, the group id(s) and their steps, the run folder `.claude/agent-runs/<slug>/`, the
  baseline summary path, and "reply with the report; put logs in the run folder". Without `--with-tests` add:
  "write the tests the plan's test plan lists for your steps, each named `AC-NN: …`; steps with
  `owner: test-writer` are yours".
- A step with `owner: doc-writer` goes to `doc-writer` after the group; `owner: test-writer` goes to
  `test-writer` only with `--with-tests`.
- Report `done` → commit the group: the files in `git status --porcelain` under the group's package (and the
  shared paths its steps name, such as both `vendor/shared` copies or a migration), message from the commit
  plan; `sdd.mjs commit <slug> group <sha>`. `partial` or `blocked` → show the reason and ask: retry with
  notes / skip the group (its ACs stay open) / stop.
- Collect every report's "Candidate lessons", "Criteria without a test" and "Handoff to reviewers".

### 3. Tests from the spec (only with `--with-tests`)
`stage <slug> tests`. One `test-writer` with: `specs/<slug>/spec.md`, the AC/NFR ids from the plan's test plan
that still lack a test (with the implementers' "Criteria without a test"), the target files, the baseline
path, Docker permission if `preflight` saw Docker, e2e permission only for `--e2e` flows. Commit the new
tests as `test(<slug>): acceptance tests (AC-…)`; `sdd.mjs commit <slug> tests <sha>`.
Its "Suspected bugs", and without `--with-tests` the implementers' "Criteria without a test", become
`GAP-<id>` rows with status `open` in `fixes.md` (step 5).

### 4. Evidence and reviews
`stage <slug> review`; `sdd.mjs checks <slug> evidence --it [--e2e <flows>]` → `evidence-0/evidence.md`.
Then, in one message:
- `architecture-reviewer`: the evidence path; "full review".
- `plan-verifier`, only with `--verify-early`: spec, plan, evidence path and the agents' reports;
  "first pass: write no file, reply with the whole report".
- `security-reviewer`, only when the diff touches an attack surface (routes, prompts with PR or model text,
  link fetching, clone or process handling, secrets, logging, Markdown or links in the client, `.claude/`):
  the evidence path.

### 5. Fix rounds
Write `.claude/agent-runs/<slug>/fixes.md`, one table, one row per finding:
`| id | source | status | where | summary |`.
- ids: `ARCH-n` (architecture finding), `SEC-n` (security finding), `GAP-<item id>` (plan-verifier row
  `Partial` or `Missing`, an open traceability row, a missing test or a suspected bug), numbered once and
  never reused.
- status: `open` for a new row. Triage each `open` row yourself, from the report and the code it cites:
  `fix` (introduced by this change and in scope), `pre-existing` (the reviewer's "Pre-existing" section, or a
  line the change did not add), `disputed` (you believe the finding is wrong, or the fix would change the
  approved spec or plan). Never mark a row `wontfix` yourself.
No rows at all → step 6. Otherwise loop:
1. `sdd.mjs fixes <slug> --start-round` and act on `action`:
   - `triage` → triage the `open` rows, run it again;
   - `ask` → ask the user about each `disputed` row (fix / wontfix, with your reason), update, run again;
   - `done` → step 6;
   - `stop` → show the reason and the rows; ask: one more round / accept the rest as follow-ups (`wontfix`)
     / stop the run. One more round: `state <slug> limits=…` with `maxFixRounds` + 1.
   - `fix` → continue (the round is recorded with its HEAD).
2. `implementer` in fix mode: the plan path, the fixes file path, the round's ids, the run folder. A `GAP` row
   about a missing test goes to `test-writer` with `--with-tests`, else to the implementer with the rest.
3. Commit `fix(<slug>): review round N (<ids>)`; `sdd.mjs commit <slug> fix <sha>`.
4. `sdd.mjs checks <slug> evidence --label evidence-<N>` (the integration lane only if a server file changed:
   add `--it`). The pack gets `delta.patch` against the round's start HEAD.
5. Re-review only the delta, in one message:
   - `architecture-reviewer` in re-review mode: the new evidence path (it names `delta.patch` and the delta
     base) and the fixes file (its `ARCH` rows are the previous findings);
   - `plan-verifier` first pass again only with `--verify-early` and if the round had `GAP` rows;
   - `security-reviewer` only if it had `SEC` rows or the delta touches an attack surface.
   A `GAP` row without a verifier pass is closed when the implementer's report shows the fix and the new
   evidence pack passes.
6. Update `fixes.md`: a confirmed closed row → `closed`; still open → stays `fix`; a new finding → a new row
   `open`. Then `sdd.mjs fixes <slug> --end-round` and go back to 1.

### 6. Final verification
`stage <slug> verify`. If HEAD changed since the last evidence pack, collect a new one
(`--label evidence-final --it`). Start `plan-verifier` with the spec, the plan, that evidence path and the
reports: "final pass: save verification.md". Status `gaps` or open traceability rows → show them and ask:
another fix round (back to step 5 with new `GAP` rows) / accept as open in the report. Commit
`specs/<slug>/verification.md` as `docs(verify): <slug>`; `sdd.mjs commit <slug> verify <sha>`.

### 7. Docs and lessons
`stage <slug> docs`. If the plan has documentation steps not done yet, or the change alters documented
behaviour, start `doc-writer` with the spec, plan and changed files. Record the collected candidate lessons
once through the `engineering-insights` skill. Commit docs and `insights.md` together as
`docs(<slug>): documentation and lessons`; `sdd.mjs commit <slug> docs <sha>`. `stage <slug> done`.

### 8. Report
In the language of the user: the commits (kind, sha, subject), the verification status and open rows, the fix
rounds and how they ended, skipped checks with reasons, follow-ups (pre-existing and declined findings), what
was not verified, the options in force, and the next steps: `/pr-self-review`, then push and the PR (its text
names `spec.md`, `plan.md` and `verification.md`), then a retrospective of the run. Stop there.

## Limits on a first run
At most two writing agents at once; reviewers in parallel. e2e only for the flows named with `--e2e`, never
all of them. The integration lane runs with every full evidence pack, not after each group. Typecheck, unit
lanes, `arch:check`, `check-layers` and the client architecture tests are never skipped; a check that cannot
run is `skipped` with its reason, never `pass`.
