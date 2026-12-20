/* EvalDashboard — the Eval Dashboard page (AC-71, AC-72, AC-53, AC-74): the agents with their latest
   usable run, then the recent runs of all agents, with the agent column, the "deleted agent" mark and
   a link to each run. A running row updates without a reload (`useEvalDashboard` polls while one runs
   and stops at the end). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { AppShell } from "@/components/app-shell";
import { PageContainer } from "@/components/page-shell";
import { EvalState, RunTable } from "@/components/eval-runs";
import { useEvalDashboard } from "@/lib/hooks/evals";
import { AgentList } from "./_components/AgentList";
import { s } from "./styles";

export function EvalDashboard() {
  const t = useTranslations("eval");
  const dashboard = useEvalDashboard();

  const crumb = [{ label: t("page.crumbSkillsLab") }, { label: t("page.crumbEvalDashboard") }];

  // One state for the whole page while there is no answer: two blocks with the same spinner or the
  // same Retry would say the same thing twice.
  let body: React.ReactNode;
  if (dashboard.isPending) {
    body = <EvalState kind="loading" />;
  } else if (dashboard.isError) {
    body = <EvalState kind="error" message={t("dashboard.loadFailed")} onRetry={() => void dashboard.refetch()} />;
  } else {
    const { agents, runs } = dashboard.data;
    body = (
      <>
        <section style={s.section} aria-labelledby="eval-agents">
          <h2 id="eval-agents" style={s.heading}>
            {t("dashboard.agentsHeading")}
          </h2>
          {agents.length === 0 ? (
            <EvalState kind="empty" message={t("dashboard.agentsEmpty")} next={t("dashboard.agentsEmptyNext")} />
          ) : (
            <AgentList agents={agents} runs={runs} />
          )}
        </section>
        <section style={s.section} aria-labelledby="eval-recent-runs">
          <h2 id="eval-recent-runs" style={s.heading}>
            {t("dashboard.recentRuns")}
          </h2>
          {runs.length === 0 ? (
            <EvalState kind="empty" message={t("runs.empty")} next={t("dashboard.empty")} />
          ) : (
            <RunTable runs={runs} showAgent metricBars />
          )}
        </section>
      </>
    );
  }

  return (
    <AppShell crumb={crumb}>
      <PageContainer title={t("dashboard.title")} subtitle={t("dashboard.subtitle")}>
        <div style={s.page}>{body}</div>
      </PageContainer>
    </AppShell>
  );
}
