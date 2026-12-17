/* CaseList — the cases of one agent: name, kind, Draft badge, latest result ("expected N, got M",
   error with its reason, "never run", "Edited since last result"), and the row actions Confirm (a
   draft), Run, Edit and Delete (AC-04, AC-05, AC-17, AC-20, AC-67, AC-68, AC-69). Run needs a
   confirmed case and no running run. Run and Delete only ask the parent to open their dialog. A
   failed Confirm is shown in the row of that case. The result line has an icon too (passed, not passed, error, never run), never colour alone. The row wraps instead of scrolling:
   the name breaks anywhere, and the actions drop under the text when the pane is narrow. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Icon, type IconName } from "@devdigest/ui";
import type { AgentEvalCaseRow } from "@devdigest/shared";
import { PendingButton } from "@/components/eval-case";
import { focusIsLost } from "@/lib/eval-focus";
import { useConfirmEvalCase } from "@/lib/hooks/evals";
import { evalErrorKey, evalErrorValues, evalMessageKey } from "@/lib/eval-format";
import { s } from "./styles";

export function CaseList({
  cases,
  runBlocked,
  onEdit,
  onRun,
  onDelete,
}: {
  cases: readonly AgentEvalCaseRow[];
  /** Why no run can start now (a run is in progress, or it is not known yet); null when one can. */
  runBlocked: string | null;
  onEdit: (caseId: string) => void;
  onRun: (c: AgentEvalCaseRow) => void;
  onDelete: (c: AgentEvalCaseRow) => void;
}) {
  const t = useTranslations("eval");
  const confirm = useConfirmEvalCase();
  const failed = confirm.isError ? cases.find((c) => c.id === confirm.variables) : undefined;

  const focusOpenOf = React.useRef<string | null>(null);
  React.useEffect(() => {
    const id = focusOpenOf.current;
    if (!id) return;
    const row = cases.find((c) => c.id === id);
    if (!row || row.state === "draft") return;
    focusOpenOf.current = null;
    if (focusIsLost()) {
      document.querySelector<HTMLElement>(`li[data-case-id="${id}"] [data-role=edit]`)?.focus();
    }
  }, [cases]);

  const latestText = (c: AgentEvalCaseRow): string => {
    const latest = c.latest;
    if (!latest) return t("tab.neverRun");
    if (latest.status === "error") {
      return latest.error_reason == null
        ? t("tab.latestError")
        : t("tab.latestErrorWith", { reason: t(evalMessageKey("caseErrors", latest.error_reason)) });
    }
    if (latest.passed == null) return t("tab.neverRun");
    const verdict = latest.passed ? t("tab.latestPassed") : t("tab.latestFailed");
    return `${verdict} · ${t("tab.expectedGot", { expected: latest.expected ?? 0, got: latest.got ?? 0 })}`;
  };

  const confirmError = confirm.isError ? (
    <div role="alert" style={s.error}>
      {failed ? `${failed.name}: ` : ""}
      {t(evalErrorKey(confirm.error), evalErrorValues(confirm.error))}
    </div>
  ) : null;

  return (
    <>
      {/* The case is gone from the list (it was read again): nowhere else to show the error. */}
      {!failed && confirmError}
      <ul style={s.list} aria-label={t("tab.casesHeading")}>
        {cases.map((c) => {
          const confirming = confirm.isPending && confirm.variables === c.id;
          return (
            <li key={c.id} style={s.row} data-case-id={c.id}>
              <div style={s.main}>
                <span style={s.name}>{c.name}</span>
                <span style={s.meta}>
                  <span>{t(evalMessageKey("kinds", c.kind))}</span>
                  <ResultLine row={c} text={latestText(c)} />
                  {c.latest?.edited_since && <span>{t("tab.editedSince")}</span>}
                </span>
              </div>
              {c.state === "draft" && <span style={s.badge}>{t("tab.draftBadge")}</span>}
              <div style={s.actions}>
                {c.state === "draft" && (
                  <PendingButton
                    kind="secondary"
                    size="sm"
                    pending={confirming}
                    disabled={confirm.isPending && !confirming}
                    onClick={() => {
                      // The button goes away once the case is confirmed; Edit takes its focus then.
                      focusOpenOf.current = c.id;
                      confirm.mutate(c.id, {
                        onError: () => {
                          focusOpenOf.current = null;
                        },
                      });
                    }}
                    aria-label={t("tab.confirmCase", { name: c.name })}
                  >
                    {confirming ? t("common.confirming") : t("common.confirm")}
                  </PendingButton>
                )}
                <Button
                  kind="secondary"
                  size="sm"
                  data-role="run"
                  disabled={c.state === "draft" || runBlocked != null}
                  title={c.state === "draft" ? t("tab.runDraftHint") : (runBlocked ?? undefined)}
                  onClick={() => onRun(c)}
                  aria-label={t("tab.runCase", { name: c.name })}
                >
                  {t("tab.run")}
                </Button>
                <Button
                  kind="ghost"
                  size="sm"
                  data-role="edit"
                  onClick={() => onEdit(c.id)}
                  aria-label={t("tab.editCase", { name: c.name })}
                >
                  {t("common.edit")}
                </Button>
                <Button
                  kind="ghost"
                  size="sm"
                  data-role="delete"
                  onClick={() => onDelete(c)}
                  aria-label={t("tab.deleteCase", { name: c.name })}
                >
                  {t("common.delete")}
                </Button>
              </div>
              {failed?.id === c.id && confirmError}
            </li>
          );
        })}
      </ul>
    </>
  );
}

function ResultLine({ row, text }: { row: AgentEvalCaseRow; text: string }) {
  const latest = row.latest;
  let icon: IconName = "Clock";
  let tone = "var(--text-secondary)";
  if (latest?.status === "error") {
    icon = "AlertTriangle";
    tone = "var(--crit)";
  } else if (latest?.passed != null) {
    icon = latest.passed ? "CheckCircle" : "XCircle";
    tone = latest.passed ? "var(--ok)" : "var(--crit)";
  }
  const I = Icon[icon];
  return (
    <span style={s.result}>
      <span aria-hidden="true" style={{ display: "inline-flex", color: tone }}>
        <I size={13} />
      </span>
      {text}
    </span>
  );
}
