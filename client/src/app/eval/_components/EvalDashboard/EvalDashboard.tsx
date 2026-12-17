/* EvalDashboard — the Eval Dashboard page (P1 part: AC-71, AC-53, AC-74): the recent runs of all
   agents, with the agent column, the "deleted agent" mark and a link to each run. A running row
   updates without a reload (`useEvalDashboard` polls while one runs and stops at the end). The
   per-agent summary of later steps goes into its own section above the runs. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { AppShell } from "@/components/app-shell";
import { PageContainer } from "@/components/page-shell";
import { EvalState, RunTable } from "@/components/eval-runs";
import { useEvalDashboard } from "@/lib/hooks/evals";
import { s } from "./styles";

export function EvalDashboard() {
  const t = useTranslations("eval");
  const dashboard = useEvalDashboard();

  const crumb = [{ label: t("page.crumbSkillsLab") }, { label: t("page.crumbEvalDashboard") }];

  let runs: React.ReactNode;
  if (dashboard.isPending) {
    runs = <EvalState kind="loading" />;
  } else if (dashboard.isError) {
    runs = <EvalState kind="error" message={t("dashboard.loadFailed")} onRetry={() => void dashboard.refetch()} />;
  } else if (dashboard.data.runs.length === 0) {
    runs = <EvalState kind="empty" message={t("runs.empty")} next={t("dashboard.empty")} />;
  } else {
    runs = <RunTable runs={dashboard.data.runs} showAgent />;
  }

  return (
    <AppShell crumb={crumb}>
      <PageContainer title={t("dashboard.title")} subtitle={t("dashboard.subtitle")}>
        <div style={s.page}>
          <section style={s.section} aria-labelledby="eval-recent-runs">
            <h2 id="eval-recent-runs" style={s.heading}>
              {t("dashboard.recentRuns")}
            </h2>
            {runs}
          </section>
        </div>
      </PageContainer>
    </AppShell>
  );
}
