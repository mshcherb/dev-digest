# client — docs

Deep dives on how `client` works **today**, one flow per file, with `path:LINE` (`symbol`) links
into the code. The route map and stack stay in [`../README.md`](../README.md); the design-system
layers in [`../src/vendor/ui/README.md`](../src/vendor/ui/README.md); plans in [`../specs/`](../specs/).

| Topic | What it covers | Read when… |
|---|---|---|
| [pr-page-data-flow.md](pr-page-data-flow.md) | PR page queries, PR intent hooks, Blast radius and Prior PRs hooks, live runs (polling + SSE), the run picker, FindingsTab → ReviewRunAccordion → FindingsPanel, filters, Files changed (Smart Diff groups, findings in the diff, sticky headers), mutations | you change the PR detail page, the Agent runs or Files changed tab, or a finding doesn't refresh |
| [eval-pages.md](eval-pages.md) | product evals UI (not the root `evals/` skill checks): `/eval` pages, the agent's Evals tab, the finding-card action, `hooks/evals.ts`, 2 s polling and `?view=progress`, Case Editor and discard question, closed-dialog error toasts, trend chart and drop banner, Compare and Promote | you change an eval screen or hook, a run does not update, a toast is missing after a dialog closed, or Promote saves the wrong thing |
| [multi-agent-review-pages.md](multi-agent-review-pages.md) | the `/multi-agent-review` routes (latest, Configure run, results), the 2 s re-read hooks, Columns / Tabs, grouped findings, the disagree block, and the components shared with the PR page (`FindingCard`, `EvalCaseAction`, `RunTraceDrawer`, `run-log`, `finding-location`) | you change the multi-agent screens or hooks, or look for where a shared finding or trace component lives |
| [i18n-and-severity.md](i18n-and-severity.md) | how next-intl messages load (app and tests), how severity becomes colour/icon/label, `_components/<Name>/` anatomy | you add strings, a severity display, or a new component folder |
