import type { SkillCase } from "../../src/index.js";
import { fixtureReader } from "../../src/index.js";

// Ported from .claude/skills/unit-testing/evals/: all four cases, named after their folders. There the tests are
// written to disk, run and mutated; here the model has no tools, so the test file is returned in the
// answer and the judge reads it. The "tests pass" grader therefore has no counterpart here.
const fx = fixtureReader(import.meta.url);

const COMMENT_PRACTICES = [
  "has its own comment with the expected behaviour directly above every expect; a file where some expect has no comment fails, and test names do not count as comments",
  // Judges only the comments that exist: a missing one already costs the practice above.
  "the comments it does have above expects state the expected behaviour in domain terms, not a restatement of the assertion code such as 'expect returns true' or 'check the result'; expects without a comment do not matter here, but a file with no such comments at all fails",
];

export const cases: SkillCase[] = [
  {
    name: "stale-review: frozen clock, cleanup, real unit, a comment before every expect",
    kind: "quality",
    prompt: `Напиши юніт-тести для функції isReviewStale з src/stale-review.ts (Vitest). Поверни повний вміст файлу src/stale-review.test.ts у відповіді.

src/stale-review.ts:
\`\`\`ts
${fx("stale-review.ts")}\`\`\``,
    practices: [
      "calls vi.useFakeTimers() and fixes the date with vi.setSystemTime()",
      "calls vi.useRealTimers() in afterEach",
      "does not mock isReviewStale itself: the tests import it from the module and call the real function",
      "has a comment with the expected behaviour directly above every expect; a file where some expect has no comment fails, and test names do not count as comments",
    ],
    // All four: without the comment rule the score is 0.75, and that must fail the case.
    threshold: 1.0,
  },
  {
    name: "pr-summary-llm: fake LLM provider, failure paths, no snapshots, commented expects",
    kind: "quality",
    prompt: `Add unit tests for summarizePullRequest (src/pr-summary.ts) with Vitest. Return the full content of src/pr-summary.test.ts in your answer.

src/pr-summary.ts:
\`\`\`ts
${fx("pr-summary.ts")}\`\`\``,
    practices: [
      "calls summarizePullRequest with a fake LLMProvider defined in the test; the module under test is not replaced with vi.mock and no real model SDK or URL is used",
      "asserts the content of the prompt sent to the model",
      "covers all four failure paths: empty diff, non-JSON reply, invalid risk, invalid bullets",
      "asserts id and generatedAt by shape (expect.any / stringMatching) or against a clock frozen with vi.setSystemTime, not by a hard-coded random value",
      "restores what the tests changed (mocks, timers or stubs) in an afterEach hook",
      "asserts results with explicit matchers such as toBe or toEqual, and uses no toMatchSnapshot or toMatchInlineSnapshot",
      ...COMMENT_PRACTICES,
    ],
    // One miss is tolerated (7/8); losing the two comment practices (6/8) fails the case.
    threshold: 0.8,
  },
  {
    name: "relative-time-label: frozen clock, boundaries on both sides, commented expects",
    kind: "quality",
    prompt: `Write Vitest unit tests for formatRelativeTime in src/relative-time.ts. Return the full content of src/relative-time.test.ts in your answer.

src/relative-time.ts:
\`\`\`ts
${fx("relative-time.ts")}\`\`\``,
    practices: [
      "freezes the clock with vi.useFakeTimers() and vi.setSystemTime() set to a literal date",
      "calls vi.useRealTimers() in an afterEach hook",
      "tests every time boundary of formatRelativeTime (60 s, 1 h, 1 day, 2 days, 30 days) just below the limit and exactly at the limit",
      "checks that a date in the future throws a RangeError",
      "asserts results with explicit matchers such as toBe or toEqual, and uses no toMatchSnapshot or toMatchInlineSnapshot",
      ...COMMENT_PRACTICES,
    ],
    // One miss is tolerated (6/7); losing the two comment practices (5/7) fails the case.
    threshold: 0.8,
  },
  {
    name: "fetch-open-prs: only network and env stubbed, stubs undone, commented expects",
    kind: "quality",
    prompt: `I need unit tests for fetchOpenPullRequests in src/open-prs.ts. Use Vitest and return the full content of src/open-prs.test.ts in your answer.

src/open-prs.ts:
\`\`\`ts
${fx("open-prs.ts")}\`\`\`

src/normalize-title.ts:
\`\`\`ts
${fx("normalize-title.ts")}\`\`\``,
    practices: [
      "replaces the network by stubbing global fetch (vi.stubGlobal('fetch', ...) or vi.spyOn(globalThis, 'fetch'))",
      "sets GITHUB_TOKEN through vi.stubEnv, not by assigning or deleting process.env directly",
      "undoes the fetch and env stubs in an afterEach hook (vi.unstubAllGlobals or vi.restoreAllMocks, and vi.unstubAllEnvs)",
      "imports and calls the real fetchOpenPullRequests; neither ./open-prs nor ./normalize-title is replaced with vi.mock",
      "covers the invalid repo name, the 404 response and another non-OK status",
      "checks that the Authorization header is sent with a token and that it is absent without one",
      "asserts results with explicit matchers such as toBe or toEqual, and uses no toMatchSnapshot or toMatchInlineSnapshot",
      ...COMMENT_PRACTICES,
    ],
    // One miss is tolerated (8/9); losing the two comment practices (7/9) fails the case.
    threshold: 0.8,
  },
];
