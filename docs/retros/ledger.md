# Workflow retro ledger

One row per `/workflow-retro` run (`.claude/skills/workflow-retro/SKILL.md`), newest last, so the trend between
runs stays visible. Rows are appended by `retro.mjs --ledger` (mode `deep`) or by hand (mode `context`,
approximate numbers marked `~`, unknown cells `?`). Never edit or delete old rows.

Columns: run date (UTC); first 8 characters of the root session id; its title; mode; sessions (root plus
launched ones); subagents at every depth; API requests; tool calls; input, cache read, cache write and output
tokens; cost estimate at API list prices (`unknown (≥ partial)` when a model has no price); wall time of the
whole run; active time of the root session; most subagents running at once; the top action of the retro.

| Date | Session | Title | Mode | Sessions | Agents | Requests | Tool calls | Input | Cache read | Cache write | Output | Cost (API est.) | Wall | Active | Max parallel | Top action |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
