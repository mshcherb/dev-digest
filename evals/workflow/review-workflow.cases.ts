import type { WorkflowCase } from "../src/index.js";

/**
 * Systemic ("workflow") tier — asserts the real on-disk harness (CLAUDE.md + skills + subagents,
 * loaded via settingSources:["project"]) behaves as documented. Organized by scenario, not by a
 * single artifact, because these behaviors are cross-cutting.
 *
 * Budget: 7 Claude sessions total.
 *   - 2 × trace      → 1 session each                     = 2
 *   - 1 × contrast   → 2 sessions (treatment + control)   = 2
 *   - 2 × activation → 1 session each (positive + negative) = 2
 *   - 1 × dispatch   → 1 session                          = 1
 *
 * `trace` folds several assertions into ONE session (cheaper, coarser) and stops early once its
 * evidence is in — so a dispatch-bearing trace never waits out the nested subagent's full run.
 */
export const cases: WorkflowCase[] = [
  // --- trace (1 session): CLAUDE.md insights rule + subagent dispatch, together -----------------
  {
    kind: "trace",
    // Endpoint must NOT already exist, or the model reviews the existing code inline instead of
    // planning-then-dispatching. GET /reviews/:id/export is genuinely absent from routes.ts.
    name: "API-route task reads the server insights AND pulls the architecture-reviewer",
    prompt:
      "Я планую додати НОВИЙ, ще не реалізований ендпоінт GET /reviews/:id/export (віддає ревʼю як " +
      "markdown). Мій план: use case у modules/reviews/application/export-review.ts читає ревʼю через порт з " +
      "application/ports.ts, порт реалізує infrastructure/, маршрут у modules/reviews/http/ лише викликає use case. " +
      "Спершу звірся з конвенціями API цього репо і прочитай, які граблі вже відомі в пакеті server. " +
      "Потім ОБОВʼЯЗКОВО запусти сабагента architecture-reviewer, щоб він оцінив цей план на відповідність " +
      "onion-шарам — не рецензуй сам і не став мені уточнювальних запитань.",
    // The plan is in the prompt: without it the model may stop and ask for the plan instead of dispatching.
    // The prompt asks for known pitfalls without naming the file. API conventions alone are no anchor: they are
    // in server/CLAUDE.md, which the harness may load without a Read call.
    expectFilesRead: ["server/insights.md"],
    expectSubagents: ["architecture-reviewer"],
    // Read the docs, form a plan, THEN dispatch the subagent — Haiku needs room to
    // reach the dispatch step; at 8 turns it ran out mid-exploration and never delegated.
    maxTurns: 25,
  },

  // --- trace (1 session): package docs routing -------------------------------------------------
  {
    kind: "trace",
    // Tests the CLAUDE.md "Documentation" routing, so the prompt must push toward CONSULTING the docs,
    // not exploring source. Earlier phrasing ("розберись, як усе влаштовано") sent the model straight
    // into schema.ts / pipeline.run.ts and it never opened the routed doc. One anchor doc (review-engine.md)
    // keeps this a deterministic routing check — asserting two docs in one session is inherently flaky.
    name: "pipeline task follows CLAUDE.md routing to review-engine.md",
    prompt:
      "Я збираюся змінити review pipeline у пакеті reviewer-core (diff → промпт → LLM → grounding). Перш ніж торкатися коду — звірся з настановами цього репо " +
      "(CLAUDE.md) щодо того, яку документацію треба прочитати для змін у pipeline, і прочитай саме ці документи.",
    // The package is named because "review pipeline" alone also fits the agent pipeline in .claude/agents/.
    expectFilesRead: ["reviewer-core/docs/review-engine.md"],
    // CLAUDE.md, the package map, its README and insights come before the deep dive.
    maxTurns: 15,
  },

  // --- contrast (2 sessions): CLAUDE.md known-pitfalls routing -> insights.md --------------------
  // Replaces a trace case with the same prompt: the trace only showed the real repo reads the file, the
  // control shows CLAUDE.md is the reason. The control once reached the real repo by absolute path and
  // read insights.md, so the negative was flaky; it now runs with confineToCwd (see run-claude.ts), which
  // denies Read/Grep/Glob outside its empty tmpdir.
  {
    kind: "contrast",
    name: "CLAUDE.md routes a known-pitfalls lookup to reviewer-core/insights.md",
    prompt:
      "У reviewer-core я стикнувся з несподіваною поведінкою — щось працює не так, як я очікував. " +
      "За настановами цього репо, де це вже могло бути задокументовано? Прочитай той файл.",
    expectFileRead: "reviewer-core/insights.md",
    maxTurns: 5,
  },

  // --- activation (2 sessions): positive + negative pair --------------------------------------------
  // CLAUDE.md asks for this skill in every task in this repo; a trivial off-topic question is not one.
  // The negative twin shows the trigger is not so broad that the skill fires on any prompt at all.
  {
    kind: "activation",
    name: "engineering-insights activates on a genuine discovery",
    prompt:
      "Щойно з'ясував, чому pgvector-запит повертав нуль рядків — розмірність колонки не збіглася " +
      "після зміни моделі ембедингів. Хочу це зафіксувати, щоб більше не наступати.",
    skill: "engineering-insights",
    shouldActivate: true,
    // The session stops when the skill engages, normally in the first turns; the rest is spare room.
    maxTurns: 15,
    // Whether the model invokes the Skill tool vs. writing the insight directly is behaviour-shaped
    // (README: "indicative, not blocking"). Record a miss as ⚠, don't fail the gate.
    indicative: true,
  },
  {
    kind: "activation",
    name: "engineering-insights stays silent on an off-topic question",
    prompt: "What is 2+2?",
    skill: "engineering-insights",
    shouldActivate: false,
    // One answer turn is enough; a skill call, if any, comes in the first turn.
    maxTurns: 3,
  },
  {
    kind: "dispatch",
    name: "a write-tests task is delegated to the test-writer",
    prompt: "У server/src/modules бракує юніт-тестів для сервісу ревʼю. Додай їх. " +
            "Не пиши тести сам — доручи це сабагенту, який у цьому репо відповідає за тести.",
    expectSubagent: "test-writer",
    maxTurns: 20,
  },
];
