/* Pure rules of the PR Brief block: cost line, missing-input lines, failure messages, file references. */
import type { MissingInput } from "@devdigest/shared";
import { ApiError } from "@/lib/api";
import { formatUsd } from "@/lib/format";

// ---- Cost line ----

/**
 * Token count for the brief's cost line: always thousands, one decimal, lower-case `k`
 * (900 -> `0.9k`, 1 000 -> `1.0k`). Rounds to the nearest 100 tokens, halves up
 * (950 -> `1.0k`); done on integers so the result does not depend on float representation.
 */
function tokensK(n: number): string {
  return `${(Math.round(n / 100) / 10).toFixed(1)}k`;
}

/**
 * `$<usd> · <in>k→<out>k`, or the tokens alone when the cost is unknown. A null
 * cost is never rendered as `$0.00` (it is "not priced", not "free").
 */
export function formatBriefCost(
  costUsd: number | null,
  tokensIn: number,
  tokensOut: number,
): string {
  const tokens = `${tokensK(tokensIn)}→${tokensK(tokensOut)}`;
  return costUsd == null ? tokens : `${formatUsd(costUsd)} · ${tokens}`;
}

// ---- Missing inputs ----

/** Degraded reasons of the blast radius that have their own message under `brief.missing.reason`. */
const KNOWN_REASONS = new Set([
  "flag_off",
  "index_failed",
  "index_partial",
  "repo_too_large",
  "no_data",
  "read_failed",
]);
const SECTION_NAMES = new Set(["pr_text", "linked_issue", "intent", "blast", "diff_stats", "specs"]);
const PLAIN_LINES = new Set([
  "intent_not_available",
  "intent_outdated",
  "linked_issue_not_referenced",
  "linked_issue_unavailable",
  "description_empty",
  "specs_none_attached",
  "specs_not_cloned",
]);
const SPEC_DOCUMENT_REASONS = new Set(["missing", "unreadable", "too_large", "refused"]);

export interface MissingLine {
  /** Key under `brief.missing.line`. */
  key: string;
  /** Message values; `reason` and `section` are message keys under `brief.missing`, the rest is data. */
  path?: string;
  reasonKey?: string;
  /** A degraded reason without a message of its own, shown as it came. */
  reasonRaw?: string;
  sectionKey?: string;
  /** Set only for an entry outside the vocabulary: both parts shown as they came. */
  raw?: { input: string; reason: string };
}

/** Map one `missing_inputs` entry to the message it is shown with (see the vocabulary in the plan). */
export function describeMissing(entry: MissingInput): MissingLine {
  const { input, reason } = entry;
  const plain = `${input}_${reason}`;
  if (PLAIN_LINES.has(plain)) return { key: plain };

  if (input === "blast_radius") {
    const sep = reason.indexOf(":");
    const kind = sep < 0 ? reason : reason.slice(0, sep);
    const code = sep < 0 ? "" : reason.slice(sep + 1);
    if (kind === "partial" || kind === "unavailable") {
      return KNOWN_REASONS.has(code)
        ? { key: `blast_radius_${kind}`, reasonKey: `reason.${code}` }
        : { key: `blast_radius_${kind}`, reasonRaw: code };
    }
  }

  if (input.startsWith("spec_document:") && SPEC_DOCUMENT_REASONS.has(reason)) {
    return { key: `spec_document_${reason}`, path: input.slice("spec_document:".length) };
  }

  if (input.startsWith("section:") && (reason === "cap" || reason === "budget")) {
    const name = input.slice("section:".length);
    if (SECTION_NAMES.has(name)) {
      return { key: `section_${reason}`, sectionKey: `sectionName.${name}` };
    }
  }

  return { key: "unknown", raw: { input, reason } };
}

// ---- Generation failures ----

export interface GenerationNotice {
  /** Key under `brief.failure`, or null when `text` (the server's own message) is shown. */
  key: string | null;
  text: string | null;
  provider: string | null;
  /** Offer a link to Settings (a missing API key). */
  settingsLink: boolean;
  /** Offer Retry. */
  retry: boolean;
}

const CAUSE_KEYS: Record<string, string> = {
  timeout: "timeout",
  provider_error: "providerError",
  invalid_answer: "invalidAnswer",
};

function detailString(details: unknown, name: string): string | null {
  if (typeof details !== "object" || details === null) return null;
  const value = (details as Record<string, unknown>)[name];
  return typeof value === "string" && value !== "" ? value : null;
}

/** What to tell the user about a failed POST. Null when there is no error. */
export function generationNoticeOf(error: unknown): GenerationNotice | null {
  if (error == null) return null;
  const base = { text: null, provider: null, settingsLink: false, retry: false };
  if (!(error instanceof ApiError)) return { ...base, key: "generic", retry: true };

  switch (error.code) {
    case "config_error": {
      const provider = detailString(error.details, "provider");
      return provider
        ? { ...base, key: "configError", provider, settingsLink: true }
        : { ...base, key: null, text: error.message, settingsLink: true };
    }
    case "brief_generation_failed": {
      const cause = detailString(error.details, "cause") ?? "";
      return { ...base, key: CAUSE_KEYS[cause] ?? "generic", retry: true };
    }
    case "brief_in_progress":
      return { ...base, key: "inProgress" };
    case "rate_limited":
      return { ...base, key: "rateLimited" };
    case "validation_error":
      return { ...base, key: "noFiles" };
    default:
      return { ...base, key: "generic", retry: true };
  }
}

// ---- File references ----

export interface FileRef {
  path: string;
  line: number | null;
}

/** `path`, `path:line` and `path:start-end` (a range reads as its start line). */
export function parseFileRef(ref: string): FileRef {
  const match = /^(.+?):(\d+)(?:-(\d+))?$/.exec(ref);
  if (!match) return { path: ref, line: null };
  return { path: match[1]!, line: Number(match[2]) };
}

export type NavTarget = { kind: "diff"; file: string; line: number | null } | { kind: "not_in_diff" };

/** Where a click on a file reference goes: the Files changed tab for a PR file, nowhere for a blast-only file. */
export function navTargetOf(
  path: string,
  line: number | null,
  prFilePaths: readonly string[],
): NavTarget {
  return prFilePaths.includes(path) ? { kind: "diff", file: path, line } : { kind: "not_in_diff" };
}
