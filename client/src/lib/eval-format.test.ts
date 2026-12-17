import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { ApiError } from "./api";
import messages from "../../messages/en/eval.json";
import {
  EVAL_ERROR_CODES,
  EVAL_REASONS,
  existingCaseId,
  evalErrorKey,
  evalErrorValues,
  evalMessageKey,
  expectationError,
  formatCostComparison,
  formatDatasetLabel,
  formatDeltaCount,
  formatDeltaPoints,
  formatDeltaUsd,
  formatEvalCost,
  formatMetric,
  formatMetricPrecise,
  formatVersionLabel,
  runningRunId,
  type EvalReasonGroup,
} from "./eval-format";

/** Reads a dotted key from eval.json; undefined when a part is missing. */
function message(key: string): unknown {
  return key.split(".").reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], messages);
}

const err = (status: number, code?: string, details?: unknown) => new ApiError("raw provider text", status, code, details);

describe("AC-43: a metric with a zero denominator is shown as n/a", () => {
  it("AC-43: null and undefined read n/a, a ratio reads as a whole percentage", () => {
    // null → "n/a", never "0%" or "—"
    expect(formatMetric(null)).toBe("n/a");
    expect(formatMetric(undefined)).toBe("n/a");
    // a real zero stays 0%: recall 0 is a result, not a missing value
    expect(formatMetric(0)).toBe("0%");
    expect(formatMetric(0.5)).toBe("50%");
  });

  it("AC-43: a delta that does not exist reads n/a in every unit", () => {
    // null delta → "n/a"
    expect(formatDeltaPoints(null)).toBe("n/a");
    expect(formatDeltaCount(null)).toBe("n/a");
    expect(formatDeltaUsd(null)).toBe("n/a");
  });

  it("AC-43: deltas in points carry a sign", () => {
    // +5 points, minus sign U+2212, zero without a sign
    expect(formatDeltaPoints(0.05)).toBe("+5 pts");
    expect(formatDeltaPoints(-0.034)).toBe("−3 pts");
    expect(formatDeltaPoints(0.001)).toBe("0 pts");
    // halves round away from zero, a drop like a rise: −5.5 is −6 (Math.round alone gives −5)
    expect(formatDeltaPoints(-0.055)).toBe("−6 pts");
    expect(formatDeltaPoints(0.055)).toBe("+6 pts");
    expect(formatDeltaPoints(-0.005)).toBe("−1 pts");
    expect(formatDeltaPoints(-0.004)).toBe("0 pts");
    expect(formatDeltaCount(2)).toBe("+2");
    expect(formatDeltaCount(-1)).toBe("−1");
  });
});

describe("NFR-05: cost has three forms and never $0.00 for unknown", () => {
  it("NFR-05: known, partial and unknown", () => {
    // all known → "$x"
    expect(formatEvalCost(0.0123, true)).toBe("$0.012");
    // part unknown → lower bound
    expect(formatEvalCost(0.0123, false)).toBe("≥ $0.012");
    // all unknown → n/a, whatever the flag says
    expect(formatEvalCost(null, false)).toBe("n/a");
    expect(formatEvalCost(null, true)).toBe("n/a");
    expect(formatEvalCost(null, false)).not.toContain("0.00");
  });

  it("NFR-05: a comparison with cost_unknown shows lower bounds and no delta", () => {
    // delta null + cost_unknown → both sums are partial
    expect(formatCostComparison({ old: 0.5, new: 0.75, delta: null, reason: "cost_unknown" })).toEqual({
      old: "≥ $0.500",
      new: "≥ $0.750",
      delta: "n/a",
    });
    // a known delta → exact sums and a signed delta
    expect(formatCostComparison({ old: 0.5, new: 0.75, delta: 0.25, reason: null })).toEqual({
      old: "$0.500",
      new: "$0.750",
      delta: "+$0.250",
    });
  });
});

describe("labels", () => {
  it("version and dataset labels", () => {
    // v7 · first 8 characters of the fingerprint
    expect(formatVersionLabel(7, "a1b2c3d4e5f60718")).toBe("v7 · a1b2c3d4");
    // ds <8 chars> · N cases, singular for one
    expect(formatDatasetLabel("3fa9c1d2aaaaaaaa", 8)).toBe("ds 3fa9c1d2 · 8 cases");
    expect(formatDatasetLabel("3fa9c1d2aaaaaaaa", 1)).toBe("ds 3fa9c1d2 · 1 case");
  });
});

describe("AC-51: a missing provider key has its own message", () => {
  it("AC-51: config_error names the provider and links to Settings", () => {
    const e = err(500, "config_error", { provider: "openai" });
    // key and value for the named provider
    expect(evalErrorKey(e)).toBe("errors.config_error");
    expect(evalErrorValues(e)).toEqual({ provider: "openai" });
    expect(message("errors.config_error")).toContain("{provider}");
    // the link text exists
    expect(typeof message("errors.settingsLink")).toBe("string");
    // no named provider → the unnamed text
    expect(evalErrorKey(err(500, "config_error"))).toBe("errors.config_error_unnamed");
  });
});

describe("AC-49: every code and reason has a message", () => {
  it("AC-49: each error code the UI can receive has a key in eval.json", () => {
    // all codes of the server's eval set and the shared ones map to an existing message
    for (const code of EVAL_ERROR_CODES) {
      const key = evalErrorKey(err(400, code, code === "config_error" ? { provider: "x" } : undefined));
      expect(typeof message(key), `${code} → ${key}`).toBe("string");
    }
  });

  it("AC-49: every eval_* code of the server has its own message, not the fallback", () => {
    // read the server's code list (outside src/, so a relative path is allowed)
    const text = readFileSync(resolve(__dirname, "../../../server/src/kernel/errors.ts"), "utf8");
    const codes = [...text.matchAll(/'(eval_[a-z_]+)'/g)].map((m) => m[1] as string);
    expect(codes.length).toBeGreaterThanOrEqual(11);
    for (const code of new Set(codes)) {
      // each maps to errors.<code> and the message exists
      expect(evalErrorKey(err(409, code)), code).toBe(`errors.${code}`);
      expect(typeof message(`errors.${code}`), code).toBe("string");
    }
  });

  it("AC-49: every enum value of every group has a message, and so has the fallback", () => {
    for (const [group, values] of Object.entries(EVAL_REASONS)) {
      for (const v of [...values, null, "from_a_newer_server"]) {
        const key = evalMessageKey(group as EvalReasonGroup, v);
        expect(typeof message(key), key).toBe("string");
      }
    }
    // a known value maps to itself, an unknown one to `unknown`
    expect(evalMessageKey("failReasons", "interrupted")).toBe("failReasons.interrupted");
    expect(evalMessageKey("failReasons", "new_reason")).toBe("failReasons.unknown");
    expect(evalMessageKey("failReasons", null)).toBe("failReasons.unknown");
  });

  it("AC-49: an unknown code, a bare 500 and a non-API error fall back to the generic text", () => {
    // generic fallback for all three, and the message exists
    expect(evalErrorKey(err(500, "some_future_code"))).toBe("errors.generic");
    expect(evalErrorKey(err(500))).toBe("errors.generic");
    expect(evalErrorKey(new Error("x"))).toBe("errors.generic");
    expect(typeof message("errors.generic")).toBe("string");
  });

  it("AC-49: 429 and a network failure map to their texts even without a code", () => {
    // 429 → rate limit, status 0 → network
    expect(evalErrorKey(err(429))).toBe("errors.rate_limited");
    expect(evalErrorKey(err(0, "network_error"))).toBe("errors.network_error");
    expect(evalErrorKey(err(0))).toBe("errors.network_error");
  });
});

describe("AC-47: a scored case with no findings differs from an error", () => {
  it("AC-47: the status texts of a scored and an error case differ", () => {
    // "Scored" (got 0) against "Error"
    expect(message(evalMessageKey("caseStatus", "scored"))).toBe("Scored");
    expect(message(evalMessageKey("caseStatus", "error"))).toBe("Error");
    // the "no findings" text names got 0
    expect(message("runDetail.noFindings")).toContain("got 0");
  });
});

describe("error details", () => {
  it("AC-19: a validation error that names an expectation gives its index and reason key", () => {
    // index 2, reason key from the known set
    expect(expectationError(err(422, "validation_error", { expectation: 2, reason: "no_hunk_line" }))).toEqual({
      index: 2,
      reasonKey: "expectationReasons.no_hunk_line",
    });
    // unknown reason → fallback key
    expect(expectationError(err(422, "validation_error", { expectation: 0, reason: "zzz" }))?.reasonKey).toBe(
      "expectationReasons.unknown",
    );
    // a zod list in details is not an expectation error
    expect(expectationError(err(422, "validation_error", [{ message: "Invalid uuid" }]))).toBeNull();
    expect(expectationError(err(422, "validation_error", { min: 1, max: 10 }))).toBeNull();
  });

  it("AC-04: the id of an existing case and of a blocking run come from details", () => {
    // 409 eval_case_exists carries case_id; other codes yield null
    expect(existingCaseId(err(409, "eval_case_exists", { case_id: "c1" }))).toBe("c1");
    expect(existingCaseId(err(409, "eval_run_in_progress", { run_id: "r1" }))).toBeNull();
    expect(existingCaseId(err(409, "eval_case_exists"))).toBeNull();
    expect(runningRunId(err(409, "eval_run_in_progress", { run_id: "r1" }))).toBe("r1");
  });
});

describe("formatMetricPrecise", () => {
  it("AC-86: one decimal only when the value is not whole; no float noise; n/a for null", () => {
    expect(formatMetricPrecise(0.745)).toBe("74.5%");
    expect(formatMetricPrecise(0.8)).toBe("80%");
    expect(formatMetricPrecise(0.7000000000000001)).toBe("70%");
    expect(formatMetricPrecise(0.30000000000000004)).toBe("30%");
    expect(formatMetricPrecise(0)).toBe("0%");
    expect(formatMetricPrecise(1)).toBe("100%");
    expect(formatMetricPrecise(null)).toBe("n/a");
    // the tiles keep whole numbers
    expect(formatMetric(0.745)).toBe("75%");
  });
});
