/** Limits of the eval pipeline (spec SPEC-03, "Limits"). Values are proposals, not taken from the assignment. */
export const EVAL_MAX_CASES_PER_RUN = 50;
export const EVAL_MAX_PARALLEL_CASES = 3;
/** 180 s for one case, all its requests and retries included. */
export const EVAL_CASE_TIMEOUT_MS = 180_000;
/** Per model answer: the first request, at most 2 re-asks, and transport retries within the rest. */
export const EVAL_MAX_HTTP_REQUESTS = 5;
export const EVAL_MAX_DIFF_CHARS = 100_000;
/** Files with a hunk in a diff written by hand (AC-82). */
export const EVAL_MAX_MANUAL_DIFF_FILES = 5;
/** Input tokens of a first request, estimated as characters / 4. */
export const EVAL_MAX_INPUT_TOKENS = 60_000;
/** Output tokens per request; Anthropic keeps its adapter default of 4 096. */
export const EVAL_MAX_OUTPUT_TOKENS = 16_000;
export const EVAL_ANTHROPIC_MAX_OUTPUT_TOKENS = 4_096;
export const EVAL_MIN_EXPECTATIONS = 1;
export const EVAL_MAX_EXPECTATIONS = 10;
export const EVAL_POLL_INTERVAL_MS = 2_000;
