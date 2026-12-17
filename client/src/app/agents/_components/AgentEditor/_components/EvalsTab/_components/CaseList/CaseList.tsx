/* CaseList — the cases of one agent: name, kind, Draft badge, latest result, Confirm (a draft) and
   Open (AC-04, AC-05, AC-17, AC-20). A failed Confirm is shown above the list, with the case name. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button } from "@devdigest/ui";
import type { AgentEvalCaseRow } from "@devdigest/shared";
import { PendingButton } from "@/components/eval-case";
import { focusIsLost } from "@/lib/eval-focus";
import { useConfirmEvalCase } from "@/lib/hooks/evals";
import { evalErrorKey, evalErrorValues, evalMessageKey } from "@/lib/eval-format";
import { s } from "./styles";

export function CaseList({
  cases,
  onOpen,
}: {
  cases: readonly AgentEvalCaseRow[];
  onOpen: (caseId: string) => void;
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
      document.querySelector<HTMLElement>(`li[data-case-id="${id}"] [data-role=open]`)?.focus();
    }
  }, [cases]);

  const latestText = (c: AgentEvalCaseRow): string => {
    const latest = c.latest;
    if (!latest) return t("tab.neverRun");
    if (latest.status === "error") return t("tab.latestError");
    if (latest.passed == null) return t("tab.neverRun");
    const verdict = latest.passed ? t("tab.latestPassed") : t("tab.latestFailed");
    return `${verdict} · ${t("tab.expectedGot", { expected: latest.expected ?? 0, got: latest.got ?? 0 })}`;
  };

  return (
    <>
      {confirm.isError && (
        <div role="alert" style={s.error}>
          {failed ? `${failed.name}: ` : ""}
          {t(evalErrorKey(confirm.error), evalErrorValues(confirm.error))}
        </div>
      )}
      <ul style={s.list} aria-label={t("tab.casesHeading")}>
        {cases.map((c) => {
          const confirming = confirm.isPending && confirm.variables === c.id;
          return (
            <li key={c.id} style={s.row} data-case-id={c.id}>
              <div style={s.main}>
                <span style={s.name}>{c.name}</span>
                <span style={s.meta}>
                  <span>{t(evalMessageKey("kinds", c.kind))}</span>
                  <span>{latestText(c)}</span>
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
                      // The button goes away once the case is confirmed; Open takes its focus then.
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
                  kind="ghost"
                  size="sm"
                  data-role="open"
                  onClick={() => onOpen(c.id)}
                  aria-label={t("tab.openCase", { name: c.name })}
                >
                  {t("common.open")}
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}
