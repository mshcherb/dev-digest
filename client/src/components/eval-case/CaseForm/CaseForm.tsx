/* CaseForm — the fields of a case in the editor: name, kind (chosen on create, plain text on a saved
   case), note (saved case), PR title and body, the pasted diff with a live preview, and the
   expectations. A pasted diff without `diff --git` lines or hunks shows a hint instead of rows
   (AC-82); the server normalises the text when it saves. A rejection from the server is shown beside
   the field it names; every edit stays (AC-82, AC-83). Controlled: the dialog owns the value. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { AgentEvalKind } from "@devdigest/shared";
import { focusRejected } from "@/lib/eval-focus";
import { evalMessageKey } from "@/lib/eval-format";
import { ExpectationFields } from "../ExpectationFields";
import { FrozenDiff } from "../FrozenDiff";
import { InputTabs, type InputTab } from "../InputTabs";
import { EVAL_NAME_MAX, EVAL_NOTE_MAX } from "../helpers";
import { s as shared } from "../styles";
import { diffPreviewState, EVAL_PR_BODY_MAX, EVAL_PR_TITLE_MAX, type CaseFormValue } from "./helpers";
import { s } from "./styles";

const KINDS = ["must_find", "must_not_flag"] as const satisfies readonly AgentEvalKind[];

export interface CaseFormProps {
  /** `create` lets the user choose the kind; `edit` has a note and no kind (a saved case keeps it). */
  mode: "create" | "edit";
  value: CaseFormValue;
  onChange: (next: CaseFormValue) => void;
  disabled?: boolean;
  /** The expectation the server rejected: its 0-based index and the message key of the reason. */
  expectationError?: { index: number; reasonKey: string } | null;
  /** Message key of a rejection of the diff itself. */
  diffErrorKey?: string | null;
  /** Changes each time a save is rejected: the field of the shown rejection takes the focus (see `focusRejected`). */
  focusSignal?: number;
  /** Shown at the bottom of the right column (the last-run strip of a saved case). */
  rightFooter?: React.ReactNode;
}

export function CaseForm({
  mode,
  value,
  onChange,
  disabled = false,
  expectationError = null,
  diffErrorKey = null,
  focusSignal,
  rightFooter,
}: CaseFormProps) {
  const t = useTranslations("eval");
  const base = React.useId();
  const set = (patch: Partial<CaseFormValue>) => onChange({ ...value, ...patch });
  // A 100 KB paste is parsed on every keystroke otherwise; the text box itself stays immediate.
  const shownDiff = React.useDeferredValue(value.diff);
  const preview = diffPreviewState(shownDiff);
  const handled = React.useRef(focusSignal);
  const [tab, setTab] = React.useState<InputTab>("diff");
  React.useEffect(() => {
    // A rejected diff: the text box takes the focus and its message is brought into view.
    if (focusSignal === handled.current || !diffErrorKey || disabled) return;
    // The text box is in the Diff tab: show it first, this effect runs again with the tab changed.
    if (tab !== "diff") {
      setTab("diff");
      return;
    }
    handled.current = focusSignal;
    focusRejected(document.getElementById(`${base}-diff`), document.getElementById(`${base}-diff-error`));
  }, [focusSignal, diffErrorKey, disabled, base, tab]);

  return (
    <div style={shared.columns}>
      <div style={shared.column}>
        <div style={shared.field}>
          <label htmlFor={`${base}-name`} style={shared.label}>
            {t("caseDialog.nameLabel")}
          </label>
          <input
            id={`${base}-name`}
            autoFocus
            style={shared.input}
            value={value.name}
            maxLength={EVAL_NAME_MAX}
            disabled={disabled}
            onChange={(e) => set({ name: e.target.value })}
          />
        </div>
        {mode === "create" ? (
          <div style={shared.field}>
            <label htmlFor={`${base}-kind`} style={shared.label}>
              {t("caseForm.kindLabel")}
            </label>
            <select
              id={`${base}-kind`}
              style={{ ...shared.input, ...s.select }}
              value={value.kind}
              disabled={disabled}
              aria-describedby={`${base}-kind-hint`}
              onChange={(e) => set({ kind: e.target.value as AgentEvalKind })}
            >
              {KINDS.map((k) => (
                <option key={k} value={k}>
                  {t(evalMessageKey("kinds", k))}
                </option>
              ))}
            </select>
            <div id={`${base}-kind-hint`} style={shared.muted}>
              {value.kind === "must_not_flag" ? t("caseForm.draftHint") : t("caseForm.confirmedHint")}
            </div>
          </div>
        ) : (
          <div style={shared.field}>
            <label htmlFor={`${base}-note`} style={shared.label}>
              {t("caseDialog.noteLabel")}
            </label>
            <textarea
              id={`${base}-note`}
              rows={3}
              style={shared.textarea}
              value={value.note}
              maxLength={EVAL_NOTE_MAX}
              disabled={disabled}
              onChange={(e) => set({ note: e.target.value })}
            />
          </div>
        )}
        <InputTabs
          value={tab}
          onChange={setTab}
          diff={
            <>
              <div style={shared.field}>
                <label htmlFor={`${base}-diff`} style={shared.label}>
                  {t("caseForm.diffLabel")}
                </label>
                <textarea
                  id={`${base}-diff`}
                  className="mono"
                  rows={10}
                  spellCheck={false}
                  wrap="off"
                  style={{ ...shared.textarea, ...s.diffInput }}
                  value={value.diff}
                  disabled={disabled}
                  aria-invalid={diffErrorKey != null || undefined}
                  aria-describedby={diffErrorKey ? `${base}-diff-help ${base}-diff-error` : `${base}-diff-help`}
                  onChange={(e) => set({ diff: e.target.value })}
                />
                <div id={`${base}-diff-help`} style={shared.muted}>
                  {t("caseForm.diffHelp")}
                </div>
                {diffErrorKey && (
                  <div id={`${base}-diff-error`} role="alert" style={shared.error}>
                    {t(diffErrorKey)}
                  </div>
                )}
              </div>
            </>
          }
          meta={
            <>
              <div style={shared.field}>
                <label htmlFor={`${base}-pr-title`} style={shared.label}>
                  {t("caseForm.prTitleLabel")}
                </label>
                <input
                  id={`${base}-pr-title`}
                  style={shared.input}
                  value={value.prTitle}
                  maxLength={EVAL_PR_TITLE_MAX}
                  disabled={disabled}
                  onChange={(e) => set({ prTitle: e.target.value })}
                />
              </div>
              <div style={shared.field}>
                <label htmlFor={`${base}-pr-body`} style={shared.label}>
                  {t("caseForm.prBodyLabel")}
                </label>
                <textarea
                  id={`${base}-pr-body`}
                  rows={3}
                  style={shared.textarea}
                  value={value.prBody}
                  maxLength={EVAL_PR_BODY_MAX}
                  disabled={disabled}
                  onChange={(e) => set({ prBody: e.target.value })}
                />
              </div>
            </>
          }
        />
      </div>
      <div style={shared.column}>
        <section style={shared.field}>
          <h3 style={shared.heading}>{t("caseDialog.expectationsHeading")}</h3>
          <ExpectationFields
            value={value.expectations}
            onChange={(next) => set({ expectations: next })}
            error={expectationError}
            disabled={disabled}
            focusSignal={focusSignal}
          />
        </section>
        <section style={shared.field}>
          <h3 style={shared.heading}>{t("caseForm.previewHeading")}</h3>
          {preview === "ok" ? (
            <FrozenDiff diff={shownDiff} expectations={value.expectations} />
          ) : (
            <div style={shared.note}>{t(`caseForm.preview.${preview}`)}</div>
          )}
        </section>
        {rightFooter}
      </div>
    </div>
  );
}
