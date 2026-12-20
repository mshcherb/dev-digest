/* RunHistory — the run list of one agent with checkboxes, the selection hint and Compare (AC-54,
   AC-56, AC-74): loading, empty with the next step, error with Retry. It owns the selection and the
   comparison dialog. Shared by the agent's Evals tab and the agent's eval page. The heading takes the
   focus after a start (`headingRef`). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button } from "@devdigest/ui";
import type { UseQueryResult } from "@tanstack/react-query";
import type { AgentEvalRunList } from "@devdigest/shared";
import { EvalState, RunTable } from "@/components/eval-runs";
import { CompareDialog } from "../CompareDialog";
import { isUsableRun, selectComparable } from "../helpers";
import { s } from "./styles";

export interface RunHistoryProps {
  runs: Pick<UseQueryResult<AgentEvalRunList>, "data" | "isPending" | "isError" | "refetch">;
  headingRef?: React.Ref<HTMLHeadingElement>;
  /** The wide table of the agent page: metric bars and two-line run details. Off for the narrow Evals tab. */
  wide?: boolean;
}

export function RunHistory({ runs, headingRef, wide = false }: RunHistoryProps) {
  const t = useTranslations("eval");
  const [comparing, setComparing] = React.useState(false);
  const [picked, setPicked] = React.useState<string[]>([]);
  const runList = runs.data?.runs;
  // Ids that left the list (a refetch past the newest 50) cannot be compared any more.
  const selected = React.useMemo(() => picked.filter((id) => runList?.some((r) => r.id === id)), [picked, runList]);
  const comparable = React.useMemo(() => selectComparable(selected, runList ?? []), [selected, runList]);
  const toggle = React.useCallback(
    (runId: string) => setPicked((prev) => (prev.includes(runId) ? prev.filter((id) => id !== runId) : [...prev, runId])),
    [],
  );

  return (
    <section style={s.section} aria-label={t("tab.historyHeading")}>
      <div style={s.head}>
        <h2 ref={headingRef} tabIndex={-1} style={{ ...s.h2, outline: "none" }}>
          {t("tab.historyHeading")}
        </h2>
        <span style={s.spacer} />
        <span style={s.hint}>{t(`compare.selection.${comparable.state}`)}</span>
        {selected.length > 0 && (
          <span style={s.count} data-testid="selected-count">
            {t("tab.selectedCount", { count: selected.length })}
          </span>
        )}
        <Button kind="secondary" size="sm" disabled={comparable.state !== "ready"} onClick={() => setComparing(true)}>
          {t("tab.compare")}
        </Button>
      </div>
      {runs.isPending ? (
        <EvalState kind="loading" />
      ) : runs.isError || !runs.data ? (
        <EvalState kind="error" message={t("runs.loadFailed")} onRetry={() => void runs.refetch()} />
      ) : runs.data.runs.length === 0 ? (
        <EvalState kind="empty" message={t("tab.emptyRuns")} next={t("runs.emptyNext")} />
      ) : (
        <RunTable
          runs={runs.data.runs}
          selection={{ selected, onToggle: toggle, isSelectable: isUsableRun }}
          metricBars={wide}
          compactDetails={wide}
        />
      )}
      {comparing && comparable.state === "ready" && (
        <CompareDialog oldId={comparable.oldId} newId={comparable.newId} onClose={() => setComparing(false)} />
      )}
    </section>
  );
}
