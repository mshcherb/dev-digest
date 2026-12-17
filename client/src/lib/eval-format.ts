/* eval-format.ts — pure text helpers of the eval screens: metric, cost, version and dataset labels,
   deltas, and the message keys of error codes and reasons (namespace `eval`, messages/en/eval.json).
   The forms below are fixed by the spec (AC-43, NFR-05), so they are literals, not messages.
   An unknown value is never shown as 0: null → "n/a". */
import type {
  AgentEvalCaseStatus,
  AgentEvalComparisonWarning,
  AgentEvalDelta,
  AgentEvalDeltaReason,
  AgentEvalErrorReason,
  AgentEvalExpectationOutcome,
  AgentEvalFailReason,
  AgentEvalFindingLabel,
  AgentEvalKind,
  AgentEvalPreviewWarning,
  AgentEvalRunStatus,
  AgentEvalSkillChange,
} from "@devdigest/shared";
import { ApiError } from "./api";
import { formatPercent, formatUsd } from "./format";

export const NOT_AVAILABLE = "n/a";
const MINUS = "−";

/** A 0..1 ratio as a whole percentage; null (zero denominator, failed run) → "n/a" (AC-43, AC-49). */
export function formatMetric(ratio: number | null | undefined): string {
  if (ratio == null || !Number.isFinite(ratio)) return NOT_AVAILABLE;
  return formatPercent(ratio);
}

/**
 * A ratio as a percentage with one decimal when it is not whole: 0.745 → "74.5%", 0.8 → "80%". Used where
 * two values are shown next to their difference, so the text adds up. Rounded to tenths first, so
 * float noise (0.7000000000000001) never shows.
 */
export function formatMetricPrecise(ratio: number | null | undefined): string {
  if (ratio == null || !Number.isFinite(ratio)) return NOT_AVAILABLE;
  const tenths = Math.round(ratio * 1000);
  return tenths % 10 === 0 ? `${tenths / 10}%` : `${(tenths / 10).toFixed(1)}%`;
}

/**
 * Cost of a run or a case: `$x` when every part is known, `≥ $x` when only part of it is, `n/a`
 * when none is. Never `$0.00` for an unknown cost (NFR-05).
 */
export function formatEvalCost(costUsd: number | null | undefined, complete: boolean): string {
  if (costUsd == null || !Number.isFinite(costUsd)) return NOT_AVAILABLE;
  const usd = formatUsd(costUsd);
  return complete ? usd : `≥ ${usd}`;
}

const FINGERPRINT_SHORT = 8;

/** `v7 · a1b2c3d4`: agent version and the start of the configuration fingerprint. */
export function formatVersionLabel(version: number, fingerprint: string): string {
  return `v${version} · ${fingerprint.slice(0, FINGERPRINT_SHORT)}`;
}

/** `ds 3fa9c1d2 · 8 cases`: the dataset version and its size. */
export function formatDatasetLabel(datasetVersion: string, caseCount: number): string {
  const noun = caseCount === 1 ? "case" : "cases";
  return `ds ${datasetVersion.slice(0, FINGERPRINT_SHORT)} · ${caseCount} ${noun}`;
}

function signed(n: number, unit: string): string {
  if (n === 0) return `0${unit}`;
  return `${n > 0 ? "+" : MINUS}${Math.abs(n)}${unit}`;
}

/**
 * A ratio change as whole percentage points, halves away from zero (−5.5 is −6, 5.5 is 6), so a drop
 * and a rise of the same size read alike. `Math.round` alone rounds −5.5 up to −5.
 */
export function roundPoints(delta: number): number {
  const points = Math.round(Math.abs(delta) * 100);
  return delta < 0 && points !== 0 ? -points : points;
}

/** Change of a ratio in percentage points: `+5 pts`, `−3 pts`, `0 pts`; null (no delta) → "n/a". */
export function formatDeltaPoints(delta: number | null | undefined): string {
  if (delta == null || !Number.isFinite(delta)) return NOT_AVAILABLE;
  return signed(roundPoints(delta), " pts");
}

/** Change of a count (passed cases): `+2`, `−1`, `0`; null → "n/a". */
export function formatDeltaCount(delta: number | null | undefined): string {
  if (delta == null || !Number.isFinite(delta)) return NOT_AVAILABLE;
  return signed(Math.round(delta), "");
}

/** Change of a cost: `+$0.012`, `−$1.20`; null → "n/a". */
export function formatDeltaUsd(delta: number | null | undefined): string {
  if (delta == null || !Number.isFinite(delta)) return NOT_AVAILABLE;
  if (delta === 0) return formatUsd(0);
  return `${delta > 0 ? "+" : MINUS}${formatUsd(Math.abs(delta))}`;
}

/**
 * The three cost cells of a comparison. When the delta is null because a shared case has an unknown
 * cost (`cost_unknown`), the known sums are partial and shown as lower bounds.
 */
export function formatCostComparison(cost: AgentEvalDelta): { old: string; new: string; delta: string } {
  const partial = cost.delta === null && cost.reason === "cost_unknown";
  return {
    old: formatEvalCost(cost.old, !partial),
    new: formatEvalCost(cost.new, !partial),
    delta: formatDeltaUsd(cost.delta),
  };
}

// ---- Message keys (namespace `eval`) ----

/** Groups of `eval.json` that hold one message per enum value. */
export type EvalReasonGroup =
  | "failReasons"
  | "caseErrors"
  | "deltaReasons"
  | "expectationReasons"
  | "runStatus"
  | "caseStatus"
  | "kinds"
  | "labels"
  | "outcomes"
  | "comparisonWarnings"
  | "previewWarnings"
  | "skillChanges";

export type EvalExpectationReason =
  | "unknown_file"
  | "one_null_line"
  | "line_not_integer"
  | "line_below_1"
  | "start_after_end"
  | "no_hunk_line"
  | "duplicate"
  /** Only the client sends it: an expectation without a file is stopped before the request. */
  | "empty_file";

/** Every value the server can send per group; the `satisfies` lines fail to compile if a contract enum grows. */
export const EVAL_REASONS = {
  failReasons: ["no_case_scored", "interrupted", "store_failed", "internal"] satisfies readonly AgentEvalFailReason[],
  caseErrors: [
    "provider_error",
    "timeout",
    "invalid_answer",
    "input_too_large",
    "interrupted",
    "internal",
  ] satisfies readonly AgentEvalErrorReason[],
  deltaReasons: ["metric_null", "cost_unknown", "no_shared_cases"] satisfies readonly AgentEvalDeltaReason[],
  expectationReasons: [
    "unknown_file",
    "one_null_line",
    "line_not_integer",
    "line_below_1",
    "start_after_end",
    "no_hunk_line",
    "duplicate",
    "empty_file",
  ] satisfies readonly EvalExpectationReason[],
  runStatus: ["running", "completed", "completed_with_errors", "failed"] satisfies readonly AgentEvalRunStatus[],
  caseStatus: ["pending", "scored", "error"] satisfies readonly AgentEvalCaseStatus[],
  kinds: ["must_find", "must_not_flag"] satisfies readonly AgentEvalKind[],
  labels: ["matched", "violation", "duplicate", "unlabelled"] satisfies readonly AgentEvalFindingLabel[],
  outcomes: ["matched", "missed", "clean", "violated"] satisfies readonly AgentEvalExpectationOutcome[],
  comparisonWarnings: [
    "dataset_differs",
    "old_has_errors",
    "new_has_errors",
    "no_shared_cases",
  ] satisfies readonly AgentEvalComparisonWarning[],
  previewWarnings: ["stored_patches", "head_changed"] satisfies readonly AgentEvalPreviewWarning[],
  skillChanges: [
    "added",
    "removed",
    "reordered",
    "text_changed",
    "reordered_and_changed",
  ] satisfies readonly AgentEvalSkillChange["change"][],
} as const;

/**
 * Message key of an enum value, e.g. `evalMessageKey("failReasons", "interrupted")` →
 * `failReasons.interrupted`. A value this client does not know (a newer server, null) gets
 * `<group>.unknown`, so the screen never shows a raw code or a missing message.
 */
export function evalMessageKey(group: EvalReasonGroup, value: string | null | undefined): string {
  const known: readonly string[] = EVAL_REASONS[group];
  return value != null && known.includes(value) ? `${group}.${value}` : `${group}.unknown`;
}

/** Error codes the eval routes (and the shared handlers in front of them) can answer. */
export const EVAL_ERROR_CODES = [
  "eval_finding_not_decided",
  "eval_finding_agent_missing",
  "eval_diff_unavailable",
  "eval_finding_not_in_diff",
  "eval_case_exists",
  "eval_no_confirmed_cases",
  "eval_case_not_confirmed",
  "eval_run_in_progress",
  "eval_run_not_comparable",
  "eval_diff_too_large",
  "eval_too_many_cases",
  "config_error",
  "rate_limited",
  "validation_error",
  "not_found",
  "network_error",
] as const;

export const GENERIC_ERROR_KEY = "errors.generic";

function detailsOf(error: unknown): Record<string, unknown> | null {
  if (!(error instanceof ApiError)) return null;
  const d = error.details;
  return d !== null && typeof d === "object" && !Array.isArray(d) ? (d as Record<string, unknown>) : null;
}

/** The provider a `config_error` names (AC-51), when the server sent it. */
export function missingKeyProvider(error: unknown): string | null {
  if (!(error instanceof ApiError) || error.code !== "config_error") return null;
  const provider = detailsOf(error)?.provider;
  return typeof provider === "string" && provider !== "" ? provider : null;
}

/**
 * Message key for any error of an eval request. Our own text per code: provider text never
 * reaches the screen. An unknown code or a bare 5xx falls back to `errors.generic`.
 * `config_error` without a named provider uses `errors.config_error_unnamed`.
 */
export function evalErrorKey(error: unknown): string {
  if (!(error instanceof ApiError)) return GENERIC_ERROR_KEY;
  const code = error.code;
  if (code === "config_error") return missingKeyProvider(error) ? "errors.config_error" : "errors.config_error_unnamed";
  if (code != null && (EVAL_ERROR_CODES as readonly string[]).includes(code)) return `errors.${code}`;
  if (error.status === 0) return "errors.network_error";
  if (error.status === 429) return "errors.rate_limited";
  return GENERIC_ERROR_KEY;
}

/**
 * An id that names nothing: 404, or 422 for an id that is not even well formed (a typed URL). Screens
 * of one agent or one run say "not found" for both, never "check the fields".
 */
export function isMissingId(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 404 || (error.status === 422 && error.code === "validation_error"));
}

/** ICU values for the message of `evalErrorKey`. */
export function evalErrorValues(error: unknown): { provider: string } {
  return { provider: missingKeyProvider(error) ?? "" };
}

function idDetail(error: unknown, code: string, field: string): string | null {
  if (!(error instanceof ApiError) || error.code !== code) return null;
  const v = detailsOf(error)?.[field];
  return typeof v === "string" && v !== "" ? v : null;
}

/** 409 `eval_case_exists`: the id of the case that already stands for the finding. */
export function existingCaseId(error: unknown): string | null {
  return idDetail(error, "eval_case_exists", "case_id");
}

/** 409 `eval_run_in_progress`: the id of the run that blocks a new one. */
export function runningRunId(error: unknown): string | null {
  return idDetail(error, "eval_run_in_progress", "run_id");
}

/**
 * 422 `validation_error` that names a bad expectation (AC-19): its 0-based index and the message
 * key of the reason. Other validation errors (a zod list in `details`) return null.
 */
export function expectationError(error: unknown): { index: number; reasonKey: string } | null {
  if (!(error instanceof ApiError) || error.code !== "validation_error") return null;
  const d = detailsOf(error);
  if (d == null || typeof d.expectation !== "number" || !Number.isInteger(d.expectation) || d.expectation < 0) {
    return null;
  }
  const reason = typeof d.reason === "string" ? d.reason : null;
  return { index: d.expectation, reasonKey: evalMessageKey("expectationReasons", reason) };
}
