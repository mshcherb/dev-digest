/**
 * Limits of one brief generation. Token numbers are counted with the server
 * tokenizer; the caps add up to more than the budget on purpose (two-stage fit).
 */

export const SECTION_NAMES = [
  'pr_text',
  'linked_issue',
  'intent',
  'blast',
  'diff_stats',
  'specs',
] as const;

/** Per-section caps in tokens (rendered section as sent, heading and delimiters included). */
export const SECTION_CAPS = {
  pr_text: 1_500,
  linked_issue: 1_000,
  intent: 600,
  blast: 1_000,
  diff_stats: 1_500,
  specs: 2_400,
} as const;

/** The fixed system prompt is never cut and must stay within this. */
export const SYSTEM_PROMPT_CAP = 1_000;

/** Input budget: system plus user message. */
export const INPUT_BUDGET_TOKENS = 8_000;

/** Output budget of the one model call. */
export const OUTPUT_MAX_TOKENS = 1_500;

export const MAX_RISKS = 6;
export const MAX_REVIEW_FOCUS = 8;

/** Whole model call, transport retries and a slow body included. */
export const CALL_DEADLINE_MS = 90_000;
/** Linked-issue fetch, no retries. */
export const ISSUE_DEADLINE_MS = 10_000;
/** HTTP requests to the provider per generation (one plus two transport retries). */
export const MAX_HTTP_REQUESTS = 3;

export const TRUNCATION_MARKER = '[truncated]';

/**
 * A token holds fewer than this many characters in any text we meet; a section
 * longer than `cap * MAX_CHARS_PER_TOKEN` characters is over its cap without
 * running the tokenizer on it (keeps tokenizing bounded on huge author text).
 */
export const MAX_CHARS_PER_TOKEN = 8;
