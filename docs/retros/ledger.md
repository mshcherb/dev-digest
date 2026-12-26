# Workflow retro ledger

One row per `/workflow-retro` run (`.claude/skills/workflow-retro/SKILL.md`), newest last, so the trend between
runs stays visible. Rows are appended by `retro.mjs --ledger` (mode `deep`, or `session` without linked
sessions). Older rows with mode `context` were added by hand (approximate numbers marked `~`, unknown cells `?`). Never edit or delete old rows.

Columns: run date (UTC); first 8 characters of the root session id; its title; mode; sessions (root plus
launched ones); subagents at every depth; API requests; tool calls; input, cache read, cache write and output
tokens; cost estimate at API list prices (`unknown (≥ partial)` when a model has no price); wall time of the
whole run; active time of the root session; most subagents running at once; the top action of the retro.

| Date | Session | Title | Mode | Sessions | Agents | Requests | Tool calls | Input | Cache read | Cache write | Output | Cost (API est.) | Wall | Active | Max parallel | Top action |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 2026-12-07 | f1b161f5 | ДЗ 5, этап 6: /run-plan Project Context | deep | 1 | 14 | 281 | 467 | 632 | 27.43M | 1.51M | 325.9k | $12.10 | 38m17s | 31m39s | 2 | plan-verifier: verify AC/NFR traceability + commit plan only; evidence pack records exact commands |
| 2026-12-08 | 130afd68 | ДЗ 5, этап 9: реализация PR Brief (/run- | deep | 1 | 17 | 495 | 726 | 1.1k | 78.39M | 2.35M | 603.8k | $27.75 | 2h12m | 44m49s | 3 | root = 50% of cost (peak ctx 413k): move plan T-7 live browser checks to a subagent; root stays dispatcher |
| 2026-12-20 | 6183c6f1 | AI-powered demo video generation | deep | 1 | 0 | 161 | 166 | 360 | 32.20M | 260.2k | 106.4k | $10.65 | 1h11m | 41m31s | 0 | Split demo-video work: delegate capture/render/QA loops to subagents, keep root context under ~150k |
| 2026-12-23 | 1e4ef25d | Course dispatcher homework 7 | deep | 4 | 42 | 1084 | 1452 | 2.5k | 157.75M | 6.96M | 933.5k | $79.53 | 64h44m | 2h20m | 4 | spec-creator #1/#3 = 26% of cost (peak ctx 292k/352k, spec re-read 7-8x): fresh spec-creator per Q&A round fed answers-* |
