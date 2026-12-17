/* Pure helpers of the case form (Case Editor): the form value, the request bodies, "has unsaved
   edits", the live-preview state of a pasted diff, and the message key of a rejected diff. */
import type {
  AgentEvalCase,
  AgentEvalCaseCreate,
  AgentEvalCaseUpdate,
  AgentEvalExpectation,
  AgentEvalKind,
} from "@devdigest/shared";
import { ApiError } from "@/lib/api";
import { emptyExpectation } from "../helpers";

export const EVAL_PR_TITLE_MAX = 500;
export const EVAL_PR_BODY_MAX = 65_536;

export interface CaseFormValue {
  name: string;
  /** Chosen when a case is created; a saved case keeps its kind. */
  kind: AgentEvalKind;
  note: string;
  prTitle: string;
  prBody: string;
  diff: string;
  expectations: AgentEvalExpectation[];
}

export function emptyCaseForm(): CaseFormValue {
  return { name: "", kind: "must_find", note: "", prTitle: "", prBody: "", diff: "", expectations: [emptyExpectation("")] };
}

/** The form value of a saved case: what Save compares the edits against. */
export function formValueOf(c: AgentEvalCase): CaseFormValue {
  return {
    name: c.name,
    kind: c.kind,
    note: c.note ?? "",
    prTitle: c.pr.title,
    prBody: c.pr.body ?? "",
    diff: c.diff,
    expectations: c.expectations.map((e) => ({ ...e })),
  };
}

export function sameExpectations(a: readonly AgentEvalExpectation[], b: readonly AgentEvalExpectation[]): boolean {
  return (
    a.length === b.length &&
    a.every(
      (x, i) =>
        x.file === b[i]!.file &&
        x.start_line === b[i]!.start_line &&
        x.end_line === b[i]!.end_line &&
        x.severity === b[i]!.severity &&
        x.category === b[i]!.category &&
        x.title === b[i]!.title,
    )
  );
}

/** True when `current` differs from `original` in any field the user can edit. */
export function hasUnsavedEdits(original: CaseFormValue, current: CaseFormValue): boolean {
  return (
    original.name !== current.name ||
    original.kind !== current.kind ||
    original.note !== current.note ||
    original.prTitle !== current.prTitle ||
    original.prBody !== current.prBody ||
    original.diff !== current.diff ||
    !sameExpectations(original.expectations, current.expectations)
  );
}

/**
 * Body of PATCH. Name, note and expectations are always sent; the diff and the PR text only when
 * the user changed them, so an untouched diff is never re-sent (and never re-normalised).
 */
export function updateBody(original: CaseFormValue, current: CaseFormValue): AgentEvalCaseUpdate {
  return {
    name: current.name.trim(),
    note: current.note.trim() === "" ? null : current.note,
    expectations: current.expectations,
    ...(current.diff !== original.diff ? { diff: current.diff } : {}),
    ...(current.prTitle !== original.prTitle ? { pr_title: current.prTitle } : {}),
    ...(current.prBody !== original.prBody ? { pr_body: current.prBody === "" ? null : current.prBody } : {}),
  };
}

/** Body of POST /agents/:id/eval-cases; an empty PR title or body is left out. */
export function createBody(value: CaseFormValue): AgentEvalCaseCreate {
  return {
    name: value.name.trim(),
    kind: value.kind,
    diff: value.diff,
    ...(value.prTitle.trim() !== "" ? { pr_title: value.prTitle } : {}),
    ...(value.prBody.trim() !== "" ? { pr_body: value.prBody } : {}),
    expectations: value.expectations,
  };
}

export type DiffPreviewState = "empty" | "no_hunk" | "no_header" | "ok";

const HUNK_HEADER = /^@@ -\d+(?:,\d+)? \+\d+(?:,\d+)? @@/;

/**
 * Whether a pasted diff can be shown as rows. A paste without `diff --git` lines would merge its
 * files in `splitFrozenDiff`, so it gets a hint instead; the server adds the lines when it saves.
 */
export function diffPreviewState(diff: string): DiffPreviewState {
  if (diff.trim() === "") return "empty";
  const lines = diff.replace(/\r\n/g, "\n").split("\n");
  if (!lines.some((l) => HUNK_HEADER.test(l))) return "no_hunk";
  if (!lines.some((l) => l.startsWith("diff --git "))) return "no_header";
  return "ok";
}

/**
 * Message key (namespace `eval`) of a rejection that belongs under the diff field: no readable
 * file with a hunk, more than 5 files, or a diff over the size limit. Anything else is null.
 */
export function diffErrorKey(error: unknown): string | null {
  if (!(error instanceof ApiError)) return null;
  if (error.code === "eval_diff_too_large") return "errors.eval_diff_too_large";
  if (error.code !== "validation_error") return null;
  const d = error.details;
  const reason = d !== null && typeof d === "object" ? (d as Record<string, unknown>).reason : null;
  return reason === "no_readable_file" || reason === "too_many_files" ? `caseForm.diffErrors.${reason}` : null;
}
