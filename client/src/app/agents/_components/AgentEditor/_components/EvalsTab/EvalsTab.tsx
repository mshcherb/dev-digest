/* EvalsTab (P1 part) — the cases of an agent, "Run all evals" and the run history with Compare
   (AC-04, AC-05, AC-17, AC-20, AC-53, AC-54, AC-56, AC-64, AC-70, AC-74). `?case=<id>` opens the case
   dialog; closing it, or deleting the case, takes `case` out of the URL once and keeps every other
   parameter, so a reload does not reopen it. After a start the user stays here: the new run shows up
   as a running row. */
"use client";

import React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button } from "@devdigest/ui";
import type { Agent } from "@devdigest/shared";
import { CaseDialog } from "@/components/eval-case";
import { CompareDialog, isUsableRun, selectComparable } from "@/components/eval-compare";
import { EvalState, RunTable, StartRunDialog } from "@/components/eval-runs";
import { focusIsLost } from "@/lib/eval-focus";
import { useAgentEvalCases, useAgentEvalRuns } from "@/lib/hooks/evals";
import { CaseList } from "./_components/CaseList";
import { s } from "./styles";

export function EvalsTab({ agent }: { agent: Agent }) {
  const t = useTranslations("eval");
  const router = useRouter();
  const search = useSearchParams();
  const caseId = search.get("case");
  const cases = useAgentEvalCases(agent.id);
  const runs = useAgentEvalRuns(agent.id);
  const [starting, setStarting] = React.useState(false);
  const [comparing, setComparing] = React.useState(false);
  const [picked, setPicked] = React.useState<string[]>([]);

  const runList = runs.data?.runs;
  // After a start the dialog closes and "Run all evals" turns disabled (a run is in progress), so
  // the focus would fall to <body>. The history heading is stable and receives it instead, once the
  // run list shows the new run.
  const historyHeading = React.useRef<HTMLHeadingElement>(null);
  const focusAfterStart = React.useRef(false);
  const running = runList?.some((r) => r.status === "running") ?? false;
  React.useEffect(() => {
    if (starting) focusAfterStart.current = false;
    if (!focusAfterStart.current || starting || !running) return;
    focusAfterStart.current = false;
    if (focusIsLost()) historyHeading.current?.focus();
  }, [running, starting]);
  // Ids that left the list (a refetch past the newest 50) cannot be compared any more.
  const selected = React.useMemo(
    () => picked.filter((id) => runList?.some((r) => r.id === id)),
    [picked, runList],
  );
  const comparable = React.useMemo(() => selectComparable(selected, runList ?? []), [selected, runList]);
  const toggle = React.useCallback(
    (runId: string) => setPicked((prev) => (prev.includes(runId) ? prev.filter((id) => id !== runId) : [...prev, runId])),
    [],
  );

  const replaceCase = (next: string | null) => {
    const params = new URLSearchParams(search.toString());
    if (next) params.set("case", next);
    else params.delete("case");
    const query = params.toString();
    router.replace(`/agents/${agent.id}${query ? `?${query}` : ""}`);
  };
  // CaseDialog calls `onDeleted` and then `onClose` after a delete: only `onClose` edits the URL.
  const closeCase = () => replaceCase(null);

  const confirmed = cases.data?.confirmed ?? 0;
  const runBlocker = running ? t("tab.runInProgress") : confirmed === 0 ? t("tab.noConfirmed") : null;

  return (
    <div style={s.wrap}>
      <section style={s.section} aria-label={t("tab.casesHeading")}>
        <div style={s.head}>
          <h2 style={s.h2}>{t("tab.casesHeading")}</h2>
          <span style={s.spacer} />
          {runBlocker && cases.data && runs.data && <span style={s.hint}>{runBlocker}</span>}
          <Button
            kind="primary"
            size="sm"
            icon="Play"
            disabled={!cases.data || !runs.data || runBlocker != null}
            onClick={() => setStarting(true)}
          >
            {t("tab.runAll")}
          </Button>
        </div>
        {cases.isPending ? (
          <EvalState kind="loading" message={t("tab.loadingCases")} />
        ) : cases.isError ? (
          <EvalState kind="error" message={t("tab.casesLoadFailed")} onRetry={() => void cases.refetch()} />
        ) : cases.data.cases.length === 0 ? (
          <EvalState kind="empty" message={t("tab.emptyCases")} next={t("tab.emptyCasesNext")} />
        ) : (
          <CaseList cases={cases.data.cases} onOpen={replaceCase} />
        )}
      </section>

      <section style={s.section} aria-label={t("tab.historyHeading")}>
        <div style={s.head}>
          <h2 ref={historyHeading} tabIndex={-1} style={{ ...s.h2, outline: "none" }}>
            {t("tab.historyHeading")}
          </h2>
          <span style={s.spacer} />
          <span style={s.hint}>{t(`compare.selection.${comparable.state}`)}</span>
          <Button kind="secondary" size="sm" disabled={comparable.state !== "ready"} onClick={() => setComparing(true)}>
            {t("tab.compare")}
          </Button>
        </div>
        {runs.isPending ? (
          <EvalState kind="loading" />
        ) : runs.isError ? (
          <EvalState kind="error" message={t("runs.loadFailed")} onRetry={() => void runs.refetch()} />
        ) : runs.data.runs.length === 0 ? (
          <EvalState kind="empty" message={t("tab.emptyRuns")} next={t("runs.emptyNext")} />
        ) : (
          <RunTable runs={runs.data.runs} selection={{ selected, onToggle: toggle, isSelectable: isUsableRun }} />
        )}
      </section>

      {starting && (
        <StartRunDialog
          agentId={agent.id}
          caseCount={confirmed}
          provider={agent.provider}
          model={agent.model}
          onStarted={() => {
            focusAfterStart.current = true;
          }}
          onClose={() => setStarting(false)}
        />
      )}
      {comparing && comparable.state === "ready" && (
        <CompareDialog oldId={comparable.oldId} newId={comparable.newId} onClose={() => setComparing(false)} />
      )}
      {caseId && <CaseDialog key={caseId} caseId={caseId} onClose={closeCase} />}
    </div>
  );
}
