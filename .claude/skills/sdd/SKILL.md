---
name: sdd
disable-model-invocation: true
description: User-only /sdd, an optional wrapper. Runs the whole Spec-Driven Development pipeline for one feature from a spec, a requirements text or file, and design files - spec-creator with clarifying rounds and a fresh-context cross-validation, user approval, implementation-planner with an AC coverage check and a cross-model plan review, user approval, then the /run-plan procedure (implementer, test-writer, reviews, fix rounds, plan-verifier) - as an orchestrator that delegates every stage to subagents and stops only at approval gates and open questions. Commits the spec, the plan and each stage; never pushes.
argument-hint: '<spec.md | feature folder | "requirements text"> [--req <file>] [--design <path>]… [--mode single|multi] [--with-tests] [--verify-early] [--e2e <flows>] [--max-fix-rounds N] [--skip-xreview] [--resume <slug>]'
---

# /sdd — Spec-Driven Development orchestrator

An optional wrapper: the usual way is to run `spec-creator` and `implementation-planner` by hand, then
`/run-plan`. `/sdd` chains the same steps for one feature and stops only at the gates and open questions.

You are the orchestrator. Subagents do the work; you route inputs and outputs, keep the run state, ask the
user at the gates and commit. Run in the main session: subagents cannot start subagents or ask the user.

## Rules for the whole run
Read "Rules for the whole run" in `.claude/skills/run-plan/SKILL.md` first; they apply here too. In addition,
the spec stages use `spec-creator`, `researcher` and `implementation-planner`, and you may edit the `Status:`
line of a spec the user approved. After a context compaction, Read this file, the run-plan rules and
`state.json` again.

## Input
`$ARGUMENTS`, parsed as:
- a path to `specs/<slug>/spec.md` or to `specs/<slug>/` → existing spec;
- `--req <file>` and any quoted or remaining text → requirements;
- `--design <path>` (PNG, HTML, Markdown notes; repeatable) → design sources for spec-creator;
- `--mode`, `--with-tests`, `--verify-early`, `--e2e <flow ids, comma-separated>`, `--max-fix-rounds N`
  (default 3), `--skip-xreview` → limits, as described in the Options of `/run-plan`;
- `--resume <slug>` → Read `state.json` and continue from its `stage`.
Nothing usable → ask the user what to build, with an example invocation.

## Stage 0 — Preflight
1. Slug: from the spec path, else `<today YYYY-MM-DD>-<kebab feature name>` (≤ 40 characters). Confirm it with
   the user in the first question you have to ask anyway.
2. `sdd.mjs preflight [<spec>]`. On `main`/`master`, ask to create `feat/<slug without date>` and create it on
   yes. A dirty tree: ask the user to commit or stash their changes first; do not touch them.
3. `sdd.mjs init <slug> …` with the inputs and limits. `stage <slug> spec`.

## Stage 1 — Spec
Skip to the cross-validation when the input is a spec with `Status: draft`, and to Stage 2 when it is
`approved` and the user gave no new requirements.
1. Start `spec-creator` with: the target `specs/<slug>/spec.md`; the requirements (text, or the file path);
   the design paths; for an existing spec plus new requirements, "update this spec with Edit". Ask for the
   `needs-input` form until nothing is open.
2. **Research requests** in its reply: start one `researcher` per request, all in one message, then send the
   reports' conclusions and paths back to spec-creator.
3. Repeat the question rounds until the reply is `Status: ready` with no `[NEEDS CLARIFICATION]` marker.
4. **Cross-validation:** start a *new* `spec-creator` with "Review mode: review `specs/<slug>/spec.md`, change
   nothing". Defects → send them to the first spec-creator to fix; questions in them → the user.
5. **★ Gate G1.** Show the spec path, the AC and NFR list (one line each) and the open recommendations. Ask:
   approve / change (with notes) / stop. On changes, back to step 1 with the notes.
6. On approval: set `Status: approved` in the spec (Edit that line only), commit `specs/<slug>/spec.md` as
   `docs(spec): <slug> (SPEC-NN)`, then `sdd.mjs commit <slug> spec HEAD` and `stage <slug> plan`.

## Stage 2 — Plan
1. Start `implementation-planner` with the spec path and the limits (`--mode` preference, `--e2e` flows,
   "at most two groups in parallel"). It writes `specs/<slug>/plan.md` and replies in short.
2. `needs-input`: questions → user; `Recommendations for the spec` → the spec-creator of Stage 1 (or a new
   one with the spec path) to Edit the spec; any change to the approved spec needs the user's yes and a
   commit `docs(spec): amend <slug>`. Then send the answers to the same planner.
3. **V0:** `sdd.mjs coverage specs/<slug>/spec.md specs/<slug>/plan.md`. Exit 1 → send the `problems` list to
   the planner, repeat until exit 0.
4. **Cross-model review** (unless `--skip-xreview`): write `.claude/agent-runs/<slug>/xreview-prompt.md` asking a
   model of another family to review the plan against the spec (coverage, order, risks, missing tests, at most
   10 points), naming both file paths. Tell the user to run it in another tool and save the answer as
   `specs/<slug>/plan-review.md`; wait. Send the points to the planner; it revises `plan.md` or says why not.
   Run V0 again after a revision.
5. **★ Gate G2.** Show: the plan's execution mode recommendation, the commit groups, the test plan, the risks,
   the cross-model notes and what the planner declined. Ask one question with these answers: approve, single
   agent / approve, multi-agent (only if the plan recommends groups that may run beside each other) / change
   (notes) / stop. Approval also allows every commit of the run (groups, tests, fixes, verification, docs),
   with explicit paths and no push; say so in the question.
6. On approval: commit `specs/<slug>/plan.md` (and `plan-review.md` if present) as `docs(plan): <slug>`,
   `sdd.mjs commit <slug> plan HEAD`, `state <slug> mode="single|multi" approvedRun=true`.

## Stage 3 — Execute
Follow `.claude/skills/run-plan/SKILL.md` from "Steps" with this slug and the same options, through its
step 8 (the report). Its gate is G2: do not ask it again.
