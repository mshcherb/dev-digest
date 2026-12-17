/* ExpectationFields — the expectations of a case: file, start, end, "whole file"; severity,
   category and title are read-only. Add and remove stay within 1–10. A server error is shown
   beside the expectation it names. `readOnly` renders the same data as text. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button } from "@devdigest/ui";
import { focusRejected } from "@/lib/eval-focus";
import type { AgentEvalExpectation } from "@devdigest/shared";
import {
  EVAL_MAX_EXPECTATIONS,
  EVAL_MIN_EXPECTATIONS,
  emptyExpectation,
  parseLineInput,
} from "../helpers";
import { s } from "./styles";

export interface ExpectationFieldsProps {
  value: readonly AgentEvalExpectation[];
  onChange?: (next: AgentEvalExpectation[]) => void;
  /** The expectation the server rejected: its 0-based index and the message key of the reason. */
  error?: { index: number; reasonKey: string } | null;
  disabled?: boolean;
  /** Hide add and remove (the preview has exactly the one expectation of the finding). */
  fixedCount?: boolean;
  readOnly?: boolean;
  /**
   * Changes each time a save is rejected. While `error` is set, the field it belongs to takes the
   * focus and the message is scrolled into view in the dialog body. A first value is not acted on.
   */
  focusSignal?: number;
}

/** The field of an expectation a reason is about: a line reason to the start line, the rest to the file. */
const LINE_REASONS = ["one_null_line", "line_not_integer", "line_below_1", "start_after_end", "no_hunk_line"];

function Descriptive({ e }: { e: AgentEvalExpectation }) {
  const t = useTranslations("eval");
  const items: [string, string | null][] = [
    [t("expectations.severity"), e.severity],
    [t("expectations.category"), e.category],
    [t("expectations.title"), e.title],
  ];
  const shown = items.filter(([, v]) => v != null && v !== "");
  if (shown.length === 0) return null;
  return (
    <dl style={s.meta}>
      {shown.map(([k, v]) => (
        <div key={k}>
          <dt style={{ ...s.metaTerm, display: "inline" }}>{k}</dt>
          <dd style={s.metaValue}>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function ExpectationFields({
  value,
  onChange,
  error = null,
  disabled = false,
  fixedCount = false,
  readOnly = false,
  focusSignal,
}: ExpectationFieldsProps) {
  const t = useTranslations("eval");
  const base = React.useId();
  const handled = React.useRef(focusSignal);
  React.useEffect(() => {
    if (focusSignal === handled.current || !error || disabled) return;
    handled.current = focusSignal;
    const id = `${base}-${error.index}`;
    const line = LINE_REASONS.some((r) => error.reasonKey.endsWith(`.${r}`));
    const start = document.getElementById(`${id}-start`) as HTMLInputElement | null;
    const field = line && start && !start.disabled ? start : document.getElementById(`${id}-file`);
    focusRejected(field, document.getElementById(`${id}-error`));
  }, [focusSignal, error, disabled, base]);

  const patch = (index: number, change: Partial<AgentEvalExpectation>) =>
    onChange?.(value.map((e, i) => (i === index ? { ...e, ...change } : e)));
  const remove = (index: number) => onChange?.(value.filter((_, i) => i !== index));
  const add = () => onChange?.([...value, emptyExpectation(value[value.length - 1]?.file ?? "")]);

  return (
    <div style={s.list}>
      {value.map((e, i) => {
        const wholeFile = e.start_line == null && e.end_line == null;
        const failed = error?.index === i;
        const id = `${base}-${i}`;
        return (
          <fieldset key={i} style={{ ...s.block, ...(failed ? s.blockError : null) }} aria-invalid={failed || undefined}>
            <legend style={s.legend}>{t("expectations.heading", { index: i + 1 })}</legend>
            {readOnly ? (
              <>
                <div className="mono" style={{ fontSize: 13, overflowWrap: "anywhere" }}>
                  {e.file}
                </div>
                <div style={s.readLines}>
                  {wholeFile
                    ? t("expectations.wholeFile")
                    : `${t("expectations.startLine")} ${e.start_line ?? "–"} · ${t("expectations.endLine")} ${e.end_line ?? "–"}`}
                </div>
              </>
            ) : (
              <div style={s.row}>
                <div style={s.field}>
                  <label htmlFor={`${id}-file`} style={s.label}>
                    {t("expectations.file")}
                  </label>
                  <input
                    id={`${id}-file`}
                    className="mono"
                    style={s.input}
                    value={e.file}
                    disabled={disabled}
                    maxLength={1024}
                    aria-invalid={failed || undefined}
                    aria-describedby={failed ? `${id}-error` : undefined}
                    onChange={(ev) => patch(i, { file: ev.target.value })}
                  />
                </div>
                <div style={s.lineField}>
                  <label htmlFor={`${id}-start`} style={s.label}>
                    {t("expectations.startLine")}
                  </label>
                  <input
                    id={`${id}-start`}
                    type="number"
                    min={1}
                    style={s.input}
                    value={e.start_line ?? ""}
                    disabled={disabled || wholeFile}
                    aria-invalid={failed || undefined}
                    aria-describedby={failed ? `${id}-error` : undefined}
                    onChange={(ev) => patch(i, { start_line: parseLineInput(ev.target.value) })}
                  />
                </div>
                <div style={s.lineField}>
                  <label htmlFor={`${id}-end`} style={s.label}>
                    {t("expectations.endLine")}
                  </label>
                  <input
                    id={`${id}-end`}
                    type="number"
                    min={1}
                    style={s.input}
                    value={e.end_line ?? ""}
                    disabled={disabled || wholeFile}
                    aria-invalid={failed || undefined}
                    aria-describedby={failed ? `${id}-error` : undefined}
                    onChange={(ev) => patch(i, { end_line: parseLineInput(ev.target.value) })}
                  />
                </div>
                <label style={s.check}>
                  <input
                    type="checkbox"
                    checked={wholeFile}
                    disabled={disabled}
                    onChange={(ev) =>
                      patch(i, ev.target.checked ? { start_line: null, end_line: null } : { start_line: 1, end_line: 1 })
                    }
                  />
                  {t("expectations.wholeFile")}
                </label>
              </div>
            )}
            <Descriptive e={e} />
            {failed && error && (
              <div id={`${id}-error`} role="alert" style={s.error}>
                {t(error.reasonKey)}
              </div>
            )}
            {!readOnly && !fixedCount && (
              <div>
                <Button
                  kind="ghost"
                  size="sm"
                  icon="Trash"
                  disabled={disabled || value.length <= EVAL_MIN_EXPECTATIONS}
                  onClick={() => remove(i)}
                >
                  {t("expectations.remove", { index: i + 1 })}
                </Button>
              </div>
            )}
          </fieldset>
        );
      })}
      {!readOnly && !fixedCount && (
        <div style={s.footer}>
          <Button
            kind="secondary"
            size="sm"
            icon="Plus"
            disabled={disabled || value.length >= EVAL_MAX_EXPECTATIONS}
            onClick={add}
          >
            {t("expectations.add")}
          </Button>
          <span style={s.hint}>{t("expectations.limits")}</span>
        </div>
      )}
    </div>
  );
}
