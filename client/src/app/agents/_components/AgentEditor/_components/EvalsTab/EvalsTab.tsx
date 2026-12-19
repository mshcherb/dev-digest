/* EvalsTab — the metric tiles of the latest usable run, the cases of an agent (run, edit, delete per
   row), "Run all evals" and the run history with Compare (AC-04, AC-05, AC-17, AC-20, AC-21, AC-25,
   AC-53, AC-54, AC-56, AC-64, AC-65..AC-70, AC-74, AC-93). `?case=<id>` opens the case
   dialog; closing it, or deleting the case, takes `case` out of the URL once and keeps every other
   parameter, so a reload does not reopen it. After a start the user stays here: the new run shows up
   as a running row. */
"use client";

import React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button } from "@devdigest/ui";
import type { Agent, AgentEvalCaseRow } from "@devdigest/shared";
import { CaseDialog, NewCaseDialog } from "@/components/eval-case";
import { RunHistory } from "@/components/eval-compare";
import { EvalState, StartRunDialog } from "@/components/eval-runs";
import { focusIsLost, useFocusAfterRunStart } from "@/lib/eval-focus";
import { useAgentEvalCases, useAgentEvalRuns } from "@/lib/hooks/evals";
import { CaseList } from "./_components/CaseList";
import { DeleteCaseDialog } from "./_components/DeleteCaseDialog";
import { EvalTiles } from "./_components/EvalTiles";
import { s } from "./styles";

export function EvalsTab({ agent }: { agent: Agent }) {
  const t = useTranslations("eval");
  const router = useRouter();
  const search = useSearchParams();
  const caseId = search.get("case");
  const cases = useAgentEvalCases(agent.id);
  const runs = useAgentEvalRuns(agent.id);
  const [starting, setStarting] = React.useState(false);
  const [startingCase, setStartingCase] = React.useState<{ id: string; name: string } | null>(null);
  const [creating, setCreating] = React.useState(false);
  const [deleting, setDeleting] = React.useState<AgentEvalCaseRow | null>(null);

  const runList = runs.data?.runs;
  const running = runList?.some((r) => r.status === "running") ?? false;
  const startOpen = starting || startingCase != null;
  const { headingRef: historyHeading, onStarted } = useFocusAfterRunStart(running, startOpen);
  // A deleted row takes the focused button (Edit or Delete, or the opener of a dialog) with it, once
  // the list is read again. The stable cases heading receives the focus then.
  const casesHeading = React.useRef<HTMLHeadingElement>(null);
  const deletedId = React.useRef<string | null>(null);
  const caseRows = cases.data?.cases;
  React.useEffect(() => {
    const id = deletedId.current;
    if (!id || !caseRows || caseRows.some((c) => c.id === id)) return;
    deletedId.current = null;
    if (focusIsLost()) casesHeading.current?.focus();
  }, [caseRows]);

  // Edit on a row opens the dialog in edit mode; this state is lost on reload, so a `?case=` link
  // always opens the read-only view.
  const [editFromRow, setEditFromRow] = React.useState<string | null>(null);
  // Closing a dialog that was opened by a link leaves no opener to return to: the cases heading
  // takes the focus then, and only when it would otherwise fall to <body>.
  const hadCase = React.useRef(false);
  React.useEffect(() => {
    if (hadCase.current && !caseId && focusIsLost()) casesHeading.current?.focus();
    hadCase.current = caseId != null;
  }, [caseId]);
  const replaceCase = (next: string | null) => {
    const params = new URLSearchParams(search.toString());
    if (next) params.set("case", next);
    else params.delete("case");
    const query = params.toString();
    router.replace(`/agents/${agent.id}${query ? `?${query}` : ""}`);
  };
  // CaseDialog calls `onDeleted` and then `onClose` after a delete: only `onClose` edits the URL.
  const closeCase = () => {
    setEditFromRow(null);
    replaceCase(null);
  };
  const editRow = (id: string) => {
    setEditFromRow(id);
    replaceCase(id);
  };
  const afterDelete = (id: string) => {
    deletedId.current = id;
  };

  const confirmed = cases.data?.confirmed ?? 0;
  const runBlocker = running ? t("tab.runInProgress") : confirmed === 0 ? t("tab.noConfirmed") : null;
  // A row's Run waits for the run list too: until it is read, a running run is not known.
  const rowRunBlocker = !runs.data ? t("common.loading") : running ? t("tab.runInProgress") : null;

  return (
    <div style={s.wrap}>
      {runs.data && <EvalTiles agentId={agent.id} list={runs.data} />}
      <section style={s.section} aria-label={t("tab.casesHeading")}>
        <div style={s.head}>
          <h2 ref={casesHeading} tabIndex={-1} style={{ ...s.h2, outline: "none" }}>
            {t("tab.casesHeading")}
          </h2>
          {cases.data && (
            <span style={s.badge} data-testid="passing-badge">
              {t("tab.passingBadge", { passing: cases.data.passing, confirmed: cases.data.confirmed })}
            </span>
          )}
          <span style={s.spacer} />
          {runBlocker && cases.data && runs.data && <span style={s.hint}>{runBlocker}</span>}
          <Button kind="secondary" size="sm" icon="Plus" onClick={() => setCreating(true)}>
            {t("tab.newCase")}
          </Button>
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
          <CaseList
            cases={cases.data.cases}
            runBlocked={rowRunBlocker}
            onEdit={editRow}
            onRun={setStartingCase}
            onDelete={setDeleting}
          />
        )}
      </section>

      <RunHistory runs={runs} headingRef={historyHeading} />

      {starting && (
        <StartRunDialog
          agentId={agent.id}
          caseCount={confirmed}
          provider={agent.provider}
          model={agent.model}
          onStarted={onStarted}
          onClose={() => setStarting(false)}
        />
      )}
      {startingCase && (
        <StartRunDialog
          agentId={agent.id}
          caseCount={1}
          single={{ id: startingCase.id, name: startingCase.name }}
          provider={agent.provider}
          model={agent.model}
          onStarted={onStarted}
          onClose={() => setStartingCase(null)}
        />
      )}
      {deleting && (
        <DeleteCaseDialog
          caseId={deleting.id}
          caseName={deleting.name}
          onDeleted={() => afterDelete(deleting.id)}
          onClose={() => setDeleting(null)}
        />
      )}
      {creating && (
        <NewCaseDialog
          agentId={agent.id}
          onClose={() => setCreating(false)}
          onCreated={(saved) => {
            // The saved case opens in its own dialog, where "Run case" is.
            setCreating(false);
            replaceCase(saved.id);
          }}
        />
      )}
      {caseId && (
        <CaseDialog
          key={caseId}
          caseId={caseId}
          initialEditing={editFromRow === caseId}
          onDeleted={() => afterDelete(caseId)}
          onClose={closeCase}
          onRunCase={(c) => setStartingCase({ id: c.id, name: c.name })}
        />
      )}
    </div>
  );
}
