/* CaseList — the cases of one agent. A row: a status icon (passed, not passed, error, never run; it
   has a text alternative and the result line repeats it in words, so colour is never alone), the name
   in monospace over the latest result ("expected N, got M", error with its reason, "never run",
   "Edited since last result"), a tag with the severity and category of the first expectation (or
   "Must not flag"), the Draft badge, and the actions: Confirm (a draft, text) and Run, Edit, Delete
   (icons with an aria-label and a tooltip) (AC-04, AC-05, AC-17, AC-20, AC-67, AC-68, AC-69). Run needs
   a confirmed case and no running run. Run and Delete only ask the parent to open their dialog. A
   failed Confirm is shown in the row of that case. The row wraps instead of scrolling: the name breaks
   anywhere, and the actions drop under the text when the pane is narrow. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Icon, type IconName } from "@devdigest/ui";
import type { AgentEvalCaseRow } from "@devdigest/shared";
import { LatestResult, PendingButton } from "@/components/eval-case";
import { focusIsLost } from "@/lib/eval-focus";
import { useConfirmEvalCase } from "@/lib/hooks/evals";
import { evalErrorKey, evalErrorValues, evalMessageKey } from "@/lib/eval-format";
import { caseStatus, expectationTag, type CaseStatus } from "./helpers";
import { s } from "./styles";

const STATUS_ICON: Record<CaseStatus, IconName> = { passed: "CheckCircle", failed: "XCircle", error: "AlertTriangle", never: "Clock" };
const STATUS_COLOR: Record<CaseStatus, string> = {
  passed: "var(--ok)",
  failed: "var(--crit)",
  error: "var(--crit)",
  never: "var(--text-muted)",
};
const STATUS_LABEL: Record<CaseStatus, string> = {
  passed: "tab.latestPassed",
  failed: "tab.latestFailed",
  error: "tab.latestError",
  never: "tab.neverRun",
};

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
          const status = caseStatus(c.latest);
          const StatusIcon = Icon[STATUS_ICON[status]];
          const tag = c.kind === "must_not_flag" ? t(evalMessageKey("kinds", c.kind)) : expectationTag(c);
          return (
            <li key={c.id} style={s.row} data-case-id={c.id}>
              <span
                role="img"
                aria-label={t(STATUS_LABEL[status])}
                title={t(STATUS_LABEL[status])}
                data-status={status}
                style={{ ...s.status, color: STATUS_COLOR[status] }}
              >
                <StatusIcon size={18} />
              </span>
              <div style={s.main}>
                <span style={s.name}>{c.name}</span>
                <span style={s.meta}>
                  {c.kind === "must_find" && <span>{t(evalMessageKey("kinds", c.kind))}</span>}
                  <LatestResult latest={c.latest} showIcon={false} />
                  {c.latest?.edited_since && <span>{t("tab.editedSince")}</span>}
                </span>
              </div>
              {tag && <span style={s.tag}>{tag}</span>}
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
                  icon="Play"
                  data-role="run"
                  disabled={c.state === "draft" || runBlocked != null}
                  title={c.state === "draft" ? t("tab.runDraftHint") : (runBlocked ?? t("tab.run"))}
                  onClick={() => onRun(c)}
                  aria-label={t("tab.runCase", { name: c.name })}
                />
                <Button
                  kind="ghost"
                  size="sm"
                  icon="Edit"
                  data-role="edit"
                  title={t("common.edit")}
                  onClick={() => onEdit(c.id)}
                  aria-label={t("tab.editCase", { name: c.name })}
                />
                <Button
                  kind="ghost"
                  size="sm"
                  icon="Trash"
                  data-role="delete"
                  title={t("common.delete")}
                  onClick={() => onDelete(c)}
                  aria-label={t("tab.deleteCase", { name: c.name })}
                />
              </div>
              {failed?.id === c.id && confirmError}
            </li>
          );
        })}
      </ul>
    </>
  );
}
