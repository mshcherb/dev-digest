# Workflow retro and cost report: PR Brief (SPEC 2026-12-07-pr-brief)

Retro of the `/run-plan` run that implemented this spec, made with `/workflow-retro deep` on session `130afd68`.
The same numbers are the 2026-12-08 row of [`docs/retros/ledger.md`](../../docs/retros/ledger.md).
Costs are estimates at Anthropic API list prices, not the subscription bill.

## Run metrics

| | |
|---|---|
| Sessions / subagents | 1 / 17 (nesting depth 1), no linked sessions |
| Requests / tool calls | 495 / 726 (19 failed) |
| Input / cache read / cache write / output tokens | 1.1k / 78.39M / 2.35M / 603.8k |
| Cost (API estimate) | **$27.75**: root session $13.75, subagents about $14.0 |
| Wall / active (root) | 2h12m / 44m49s |
| Max parallel | 3 subagents (architecture reviewer, security reviewer, plan-verifier pass 1) |

Trend: the previous `/run-plan` (Project Context, session `f1b161f5`, 2026-12-07) cost $12.10 with 14 agents in 38m17s.
This run cost about 2.3× more; most of the difference (about $10 of $15.65) is the root session ($13.75 vs $3.68),
whose context grew to 413k tokens.

## Agent order

1. Root preparation, about 18 min (baseline checks, evidence setup).
2. `implementer` groups G1–G8, +18m to +1h01m; G2 ∥ G3 and G4 ∥ G5 ran in parallel.
3. `doc-writer` #1.
4. Architecture reviewer ∥ security reviewer ∥ `plan-verifier` pass 1 (+1h09m).
5. Pause of about 13 min, waiting for the user's decision on the token format (GAP-AC-15).
6. Fix round `implementer` #9 (GAP-AC-15), then architecture reviewer and `plan-verifier` re-checks.
7. Final `plan-verifier` pass 3 and `doc-writer` #2.

## Findings per agent

- **Root session.** 158 requests, 169 tool calls (84 Bash, 13 `javascript_tool`): the live browser check of plan
  step T-7 was done in the root. No compaction, so every request re-read the growing context: 44M of the 78M cache read.
- **Implementers G1, G2, G8.** Easy: 1–3 min, about 15 requests, no errors.
- **G4 (domain) and G5 (deep link).** 4 failed tool calls each; G4 ran 15 min. The metrics do not show why.
- **G6 (use cases).** The heaviest implementer: 224k context, 42 calls. A candidate for splitting the group.
- **`implementer` #9 (fix round).** 4 of 15 calls failed, cause not in the metrics.
- **Reviewers.** Architecture and security found nothing. The security reviewer (Opus) cost $1.14 and read `diff.patch` three times.
- **`plan-verifier`.** Three passes, $2.75 in total; pass 1 and pass 3 read almost the same files.
  Partial rows left after the run: AC-29, AC-79, T-7 (needed a model answer; closed later in the live check),
  S-8.v1 (no jsdom keyboard test for AC-21), S-15.v1 (accepted as wontfix).
- **Idle time.** Root was active 45 min of 2h12m; the biggest pause was the GAP-AC-15 question the spec could have settled.

Most re-read files: `plan.md` (10 agents), `OverviewTab/helpers.ts` (7), `brief/http/routes.ts` (6),
`collected.md` and `generate-pr-brief.ts` (5 each), `server/insights.md` (4 implementers).

## Actions (by expected saving)

1. **Move the T-7 live browser checks out of the root into a subagent** (`.claude/skills/run-plan/SKILL.md`, after the
   evidence pack). The root stays a dispatcher. Expected −$3–5.
2. **Give each implementer only its group of the plan** (e.g. `agent-runs/<slug>/group-N.md` plus the path to
   `plan.md`) and split fat groups like G6.
3. **Make the final `plan-verifier` pass a delta**: only open rows and files changed since pass 1
   (`.claude/agents/plan-verifier.md` and the run-plan brief).
4. **Ask formatting rules and the model key up front** in `spec-creator` and in the T-7 plan step
   (GAP-AC-15 cost ~13 min idle; AC-29/AC-79 stayed Partial for lack of a model answer).
5. **Find the cause of the tool errors** of G4, G5 and `implementer` #9 in their logs and record it with `engineering-insights`.

## Not measured

- Causes of the 19 failed tool calls.
- Text pasted straight into prompts and reads through `cat`: the script sees only the Read tool.
- The real subscription bill: costs use API list prices.

## Cost report

| What | Cost | Source |
|---|---|---|
| `/run-plan` development run (Claude Code agents) | ≈ $27.75 (API estimate) | this retro, ledger row 2026-12-08 |
| Previous `/run-plan`, Project Context (for the trend) | ≈ $12.10 (API estimate) | ledger row 2026-12-07 |
| App model calls in the PR Brief live check | ≈ $0.0047 | table below |
| App model calls in the Project Context live check | ≈ $0.17 | table below |

### PR Brief live check: app model calls

| # | PR | Model | Result | Tokens in / out | $ |
|---|---|---|---|---|---|
| 1 | dev-digest #9 | deepseek-v4-flash | `invalid_answer`: output cut at 1 500 tokens (F1) | 3181 / 1500 | 0.00043 |
| 2 | dev-digest #9 | gpt-4.1-mini | ok | 3152 / 385 | 0.0018768 |
| 3 | dev-digest #9 ↻ (AC-29) | gpt-4.1-mini | ok, brief v1 replaced by v2 | 3152 / 322 | 0.0008928 |
| — | dev-digest #9 ↻ (AC-79) | `openai/no-such-model` | `provider_error` | 0 / 0 | 0 |
| 4 | zustand #3585 | gpt-4.1-mini | ok | 1178 / 188 | 0.000772 |
| — | zustand #3585, intent on page open | deepseek-v4-flash | ok | 1097 / 75 | 0.00011223 |
| 5 | dev-digest #9 ↻ after the F1/F5 fix | deepseek-v4-flash | ok, 0 items dropped | 3483 / 432 | 0.000586845 |

One brief costs well under a cent; every generation was a single model call (`attempts 1`) with input under the
8 000-token budget.

### Project Context live check: app model calls

General Reviewer, `anthropic/claude-sonnet-5.5` via OpenRouter, two specs attached (4 791 tokens).

| PR | Specs | Tokens in → out | $ |
|---|---|---|---|
| dev-digest #4 | 2 specs | 21 672 → 1 048 | 0.054 |
| dev-digest #4 | none (control) | 14 089 → 997 | 0.038 |
| dev-digest #9 | 2 specs | 19 195 → 796 | 0.046 |
| dev-digest #9 | none (control) | 11 612 → 1 310 | 0.036 |

Each attachment adds about 7.6k input tokens including markup.
