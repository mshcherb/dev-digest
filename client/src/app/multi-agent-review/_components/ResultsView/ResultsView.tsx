/* ResultsView — the results page of one multi-agent run: header, Columns or Tabs, grouped findings,
   the disagree block and the trace drawer.
   The view state (mode, "Show only conflicts", expanded groups) lives here, so switching the mode keeps
   it (AC-56). The run is re-read every 2 s while it runs; a failed re-read keeps the data on screen
   (AC-55). The drawer is mounted next to every branch, so a refetch never closes it. */
"use client";

import React from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button, ErrorState, Skeleton } from "@devdigest/ui";
import { AppShell } from "@/components/app-shell";
import { ApiError } from "@/lib/api";
import { useMultiAgentRun } from "@/lib/hooks/multi-agent";
import { useCancelRun } from "@/lib/hooks/reviews";
import { RunTraceDrawer, drawerStatus } from "@/components/run-trace-drawer";
import { ResultsHeader, type ResultsMode } from "../ResultsHeader";
import { ColumnsView } from "../ColumnsView";
import { TabsView } from "../TabsView";
import { GroupedFindings } from "../GroupedFindings";
import { DisagreeBlock } from "../DisagreeBlock";
import { s } from "./styles";

export function ResultsView({ multiRunId }: { multiRunId: string }) {
  const t = useTranslations("multiAgentReview.results");
  const tc = useTranslations("multiAgentReview.breadcrumb");
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const query = useMultiAgentRun(multiRunId);
  const cancel = useCancelRun();
  const run = query.data;

  const [mode, setMode] = React.useState<ResultsMode>("columns");
  const [onlyConflicts, setOnlyConflicts] = React.useState(false);
  const [expanded, setExpanded] = React.useState<ReadonlySet<string>>(() => new Set());
  const toggleGroup = (id: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  // The drawer is opened by `?trace=<runId>`; only this page holds its (single) live stream.
  const traceRunId = search.get("trace");
  const setTrace = (runId: string | null) => {
    const params = new URLSearchParams(search.toString());
    if (runId) params.set("trace", runId);
    else params.delete("trace");
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname);
  };
  const traceColumn = run?.columns.find((c) => c.run_id === traceRunId);

  const drawer =
    run && traceRunId ? (
      <RunTraceDrawer
        runId={traceRunId}
        prNumber={run.pr_number ?? null}
        agentName={traceColumn?.agent_name ?? null}
        running={traceColumn?.status === "queued" || traceColumn?.status === "running"}
        status={drawerStatus(traceColumn?.status)}
        onStop={() => cancel.mutate(traceRunId)}
        onClose={() => setTrace(null)}
      />
    ) : null;

  const newReview = (prId?: string) =>
    router.push(prId ? `/multi-agent-review/new?pr=${encodeURIComponent(prId)}` : "/multi-agent-review/new");

  let body: React.ReactNode;
  if (!run) {
    if (query.isError) {
      const missing = query.error instanceof ApiError && (query.error.status === 404 || query.error.status === 422);
      body = missing ? (
        <div style={s.center} role="alert">
          <h1>{t("notFoundTitle")}</h1>
          <p>{t("notFoundBody")}</p>
          <Link href="/multi-agent-review/new" style={s.link}>
            {t("notFoundLink")}
          </Link>
        </div>
      ) : (
        <ErrorState
          title={t("errorTitle")}
          body={query.error instanceof Error ? query.error.message : undefined}
          onRetry={() => void query.refetch()}
        />
      );
    } else {
      body = (
        <div style={s.skeleton} role="status" aria-label={t("loading")}>
          <Skeleton width="40%" height={24} />
          <Skeleton height={160} />
        </div>
      );
    }
  } else {
    body = (
      <>
        <ResultsHeader run={run} mode={mode} onModeChange={setMode} />
        {query.isError && (
          <div role="status" style={s.notice}>
            {t("refreshFailed")}
          </div>
        )}
        {run.columns.length === 0 ? (
          <div style={s.center}>
            <p>{t("empty")}</p>
            <Button kind="secondary" onClick={() => newReview(run.pr_id)}>
              {t("startNew")}
            </Button>
          </div>
        ) : (
          <>
            {mode === "columns" ? (
              <ColumnsView run={run} onViewTrace={setTrace} />
            ) : (
              <TabsView run={run} onViewTrace={setTrace} />
            )}
            <GroupedFindings run={run} expanded={expanded} onToggle={toggleGroup} />
            <DisagreeBlock
              conflicts={run.conflicts}
              onlyConflicts={onlyConflicts}
              onOnlyConflictsChange={setOnlyConflicts}
            />
          </>
        )}
      </>
    );
  }

  return (
    <AppShell crumb={[{ label: tc("root"), href: "/multi-agent-review" }, { label: tc("results") }]}>
      <div style={s.root}>
        {body}
        {drawer}
      </div>
    </AppShell>
  );
}
