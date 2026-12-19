/* AgentEvals — the eval page of one agent (AC-73, AC-74, AC-53, AC-56): the three metric tiles of the
   latest usable run, each with its change since the one before or the reason for none, a banner when a
   metric dropped (AC-87), the trend of the newest usable runs (AC-84), and the run
   history with Compare. "Run eval" goes through the same start dialog and has the same blockers as the
   Evals tab. A running run updates the page without a reload and refreshes it at its end. An unknown
   or deleted agent gets our own text and a link back to all agents. */
"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button } from "@devdigest/ui";
import { AppShell } from "@/components/app-shell";
import { RunHistory } from "@/components/eval-compare";
import { EvalState, NewerFullNote, RunMetricTiles, StartRunDialog, type DeltaDirection } from "@/components/eval-runs";
import { PageContainer } from "@/components/page-shell";
import { metricDelta, metricSeries, type DeltaMetric } from "@/lib/eval-delta";
import { useFocusAfterRunStart } from "@/lib/eval-focus";
import { formatDeltaPoints, isMissingId } from "@/lib/eval-format";
import { formatDateTimeShort } from "@/lib/format";
import { useAgent } from "@/lib/hooks/agents";
import { useAgentEvalCases, useAgentEvalRuns } from "@/lib/hooks/evals";
import { DropBanner } from "../DropBanner";
import { TrendChart } from "../TrendChart";
import { s } from "./styles";

/** The server sends the newest 50 runs (`AgentEvalRunList.runs`): at 50 the real count is unknown. */
const RUN_LIST_LIMIT = 50;
const DELTA_METRICS = ["recall", "precision", "grounding"] as const satisfies readonly DeltaMetric[];

export function AgentEvals({ agentId }: { agentId: string }) {
  const t = useTranslations("eval");
  const agent = useAgent(agentId);
  const found = agent.data ?? null;
  const runs = useAgentEvalRuns(found ? agentId : null);
  const cases = useAgentEvalCases(found ? agentId : null);
  const [starting, setStarting] = React.useState(false);
  const running = runs.data?.runs.some((r) => r.status === "running") ?? false;
  const { headingRef, onStarted } = useFocusAfterRunStart(running, starting);

  const crumb = [
    { label: t("page.crumbSkillsLab") },
    { label: t("page.crumbEvalDashboard"), href: "/eval" },
    { label: found?.name ?? t("page.crumbEvals") },
  ];
  const back = (
    <Link href="/eval" style={s.back}>
      <span aria-hidden="true">‹ </span>
      {t("agentPage.allAgents")}
    </Link>
  );

  if (!found) {
    const gone = isMissingId(agent.error);
    return (
      <AppShell crumb={crumb}>
        <PageContainer>
          <div style={s.page}>
            {back}
            {agent.isError ? (
              gone ? (
                <p role="alert" style={s.message}>
                  {t("agentPage.notFound")}
                </p>
              ) : (
                <EvalState kind="error" message={t("agentPage.loadFailed")} onRetry={() => void agent.refetch()} />
              )
            ) : (
              <EvalState kind="loading" />
            )}
          </div>
        </PageContainer>
      </AppShell>
    );
  }

  const confirmed = cases.data?.confirmed ?? 0;
  const blocker = running ? t("tab.runInProgress") : cases.data && confirmed === 0 ? t("tab.noConfirmed") : null;
  const ready = !!cases.data && !!runs.data;
  const list = runs.data;
  const latest = list?.usable[0] ?? null;

  const deltas: Partial<Record<DeltaMetric, string>> = {};
  const directions: Partial<Record<DeltaMetric, DeltaDirection>> = {};
  const trends: Partial<Record<DeltaMetric, number[]>> = {};
  if (list && latest) {
    for (const metric of DELTA_METRICS) {
      const d = metricDelta(metric, list.usable);
      if (d.kind === "delta") directions[metric] = d.direction;
      deltas[metric] =
        d.kind === "delta"
          ? t(`agentPage.delta.${d.direction}`, { points: formatDeltaPoints(d.value) })
          : t(`agentPage.noDelta.${d.reason}`);
      trends[metric] = metricSeries(metric, list.usable);
    }
  }

  // Header line from the lists already loaded: the dataset and size of the latest run.
  const shown = latest ?? list?.runs[0] ?? null;
  const subtitle =
    list && shown
      ? t("agentPage.subtitle", {
          runs:
            list.runs.length >= RUN_LIST_LIMIT
              ? t("agentPage.runCountCapped", { count: RUN_LIST_LIMIT })
              : t("agentPage.runCount", { count: list.runs.length }),
          dataset: shown.dataset_version.slice(0, 8),
          cases: shown.case_count,
        })
      : list
        ? t("agentPage.subtitleEmpty")
        : undefined;

  return (
    <AppShell crumb={crumb}>
      <PageContainer
        back={back}
        subtitle={subtitle}
        title={
          <span style={s.title}>
            {found.name}
            <span style={s.model} title={`${found.provider} / ${found.model}`}>
              {found.provider} / {found.model}
            </span>
          </span>
        }
        actions={
          <div style={s.actions}>
            {ready && blocker && <span style={s.hint}>{blocker}</span>}
            <Button kind="primary" size="sm" icon="Play" disabled={!ready || blocker != null} onClick={() => setStarting(true)}>
              {t("agentPage.runEval")}
            </Button>
          </div>
        }
      >
        <div style={s.page}>
          {list && <DropBanner runs={list.usable} />}
          {list && (
            <section style={s.section} aria-label={t("tab.tilesHeading")}>
              <h2 style={s.h2}>{t("tab.tilesHeading")}</h2>
              {list.newer_full && <NewerFullNote run={list.newer_full} />}
              {latest == null ? (
                <EvalState kind="empty" message={t("tab.tilesEmpty")} next={t("tab.tilesEmptyNext")} />
              ) : (
                <>
                  <RunMetricTiles metrics={latest.metrics} deltas={deltas} deltaDirections={directions} trends={trends} />
                  <p style={s.muted}>{t("tab.tilesFromRun", { time: formatDateTimeShort(latest.started_at) })}</p>
                </>
              )}
            </section>
          )}
          {list && (
            <section style={s.section} aria-label={t("trend.heading")}>
              <TrendChart runs={list.usable} heading={t("trend.heading")} />
            </section>
          )}
          <RunHistory runs={runs} headingRef={headingRef} wide />
        </div>
      </PageContainer>
      {starting && (
        <StartRunDialog
          agentId={agentId}
          caseCount={confirmed}
          provider={found.provider}
          model={found.model}
          onStarted={onStarted}
          onClose={() => setStarting(false)}
        />
      )}
    </AppShell>
  );
}
