# specs — features

What we are **building**. Every new feature has its folder here, whether it touches one package or several
(`server`, `client`, `reviewer-core`, `mcp-server`); the spec's `Package(s):` line says which. The `specs/`
folders inside packages keep only older specs and get no new ones. `e2e/specs/` holds test flows, not specs.

## One folder per feature

`specs/<YYYY-MM-DD>-<feature>/` (the date the spec was created, then a kebab-case name), for example
`specs/2026-12-07-pr-brief/`. Folders sort by date, so this list is the history of features.

| File | Written by | What it holds | Committed |
|---|---|---|---|
| `spec.md` | `spec-creator` agent | What and why: `Spec ID: SPEC-NN`, status, EARS acceptance criteria `AC-NN`, non-functional requirements `NFR-NN`, traceability | first, before the plan |
| `plan.md` | `implementation-planner` agent | How and in what order: steps with `covers: AC-NN`, commit groups, test plan | after the spec, before any code |
| `plan-review.md` | the main session | Short notes of a review of the plan by a model of another family | with the plan |
| `verification.md` | `plan-verifier` agent | Verdict per plan item and the matrix AC → step → test → commit, with open rows | last, before the PR |
| `retro.md` (optional) | the main session, from `/workflow-retro` output | Workflow retro of the `/run-plan` run and the cost report (agent run + app model calls) | with the PR |

A hook (`.claude/hooks/agent-guard.mjs`) lets each agent write only its own file here. The flow is described in
`.claude/agents/README.md`.

## Rules

- `AC-NN` and `NFR-NN` ids are never renumbered or reused; a removed criterion stays as `AC-NN: removed — <reason>`.
- A decision that replaces an earlier spec gets a new folder with `Supersedes:`; an approved spec is not rewritten.
- `Status:` goes `draft` → `approved` (by the user) → `implemented` (after the PR merges, with the PR link).
- Once a feature ships, move the lasting "how it works" knowledge to the package `docs/`.
