/* RunDetail — one eval run (AC-55): status and progress, metrics (AC-41, AC-43, AC-44, AC-49),
   coverage (AC-48), configuration (AC-28), the limits of what is measured (AC-45) and every case.
   While the run is `running`, `pr`, `diff` and `snapshot` are null and the metrics are not final. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { AppShell } from "@/components/app-shell";
import { PageContainer } from "@/components/page-shell";
import { EvalState, RunStatus } from "@/components/eval-runs";
import { useEvalRun } from "@/lib/hooks/evals";
import { formatDateTime, formatTokensTotal } from "@/lib/format";
import {
  evalErrorKey,
  evalErrorValues,
  evalMessageKey,
  formatDatasetLabel,
  formatEvalCost,
  formatMetric,
  formatVersionLabel,
  isMissingId,
} from "@/lib/eval-format";
import { CaseResult } from "../CaseResult";
import { formatRunDuration, hasPartialCoverage } from "./helpers";
import { s } from "./styles";

export function RunDetail({ runId }: { runId: string }) {
  const t = useTranslations("eval");
  const { run, isLoading, error, refetch } = useEvalRun(runId);

  const crumb = [
    { label: t("page.crumbSkillsLab") },
    { label: t("page.crumbEvalDashboard"), href: "/eval" },
    { label: t("page.crumbEvalRun") },
  ];

  let body: React.ReactNode;
  if (!run && error) {
    // A malformed id (422) reads as "not found", like an unknown one (404).
    const message = isMissingId(error) ? t("errors.not_found") : t(evalErrorKey(error), evalErrorValues(error));
    body = <EvalState kind="error" message={message} onRetry={refetch} />;
  } else if (!run || isLoading) {
    body = <EvalState kind="loading" message={t("runDetail.loading")} />;
  } else if (error) {
    // The progress answer is on screen, the full detail failed: say so and offer Retry.
    body = (
      <div style={s.page}>
        <EvalState kind="error" message={t(evalErrorKey(error), evalErrorValues(error))} onRetry={refetch} />
        <RunBody run={run} />
      </div>
    );
  } else {
    body = <RunBody run={run} />;
  }

  return (
    <AppShell crumb={crumb}>
      <PageContainer title={t("runDetail.title")}>{body}</PageContainer>
    </AppShell>
  );
}

function RunBody({ run }: { run: NonNullable<ReturnType<typeof useEvalRun>["run"]> }) {
  const t = useTranslations("eval");
  const m = run.metrics;
  const running = run.status === "running";
  const failed = run.status === "failed";
  return (
    <div style={s.page}>
      <div style={s.head}>
        <span style={s.agent}>{run.agent_name}</span>
        {run.agent_deleted && <span style={s.deleted}>{t("runs.deletedAgent")}</span>}
        <RunStatus status={run.status} />
        {running && <span style={s.muted}>{t("runs.progress", { done: run.done, total: run.case_count })}</span>}
      </div>

      {failed && (
        <div role="alert" style={s.failure}>
          {t("runDetail.failedWith", { reason: t(evalMessageKey("failReasons", run.fail_reason)) })}
        </div>
      )}

      <section style={s.section} aria-labelledby="run-metrics">
        <h2 id="run-metrics" style={s.heading}>{t("runDetail.metricsHeading")}</h2>
        {m == null ? (
          <p style={s.muted}>{t("runDetail.metricsPending")}</p>
        ) : (
          <>
            <div style={s.tiles}>
              <div style={s.tile}>
                <span style={s.tileLabel}>{t("runDetail.recall")}</span>
                <span style={s.tileValue}>{formatMetric(m.recall)}</span>
              </div>
              <div style={s.tile}>
                <span style={s.tileLabel}>{t("runDetail.precision")}</span>
                <span style={s.tileValue}>{formatMetric(m.precision)}</span>
              </div>
              <div style={s.tile}>
                <span style={s.tileLabel}>{t("runDetail.grounding")}</span>
                <span style={s.tileValue}>{formatMetric(m.grounding)}</span>
                {!failed && <span style={s.tileNote}>{t("runDetail.invalidCitations", { count: m.dropped })}</span>}
              </div>
              <div style={s.tile}>
                <span style={s.tileLabel}>{t("runs.columns.passed")}</span>
                {/* A failed run stores its score counters as 0: they are not results (AC-49). */}
                <span style={s.tileValue}>{failed ? formatMetric(null) : t("runs.passedValue", { passed: m.passed, total: m.total })}</span>
                {!failed && <span style={s.tileNote}>{t("runDetail.passedCases", { passed: m.passed, total: m.total })}</span>}
              </div>
            </div>
            {hasPartialCoverage(m.scored, m.total) && (
              <p style={s.muted}>{t("runDetail.coverage", { scored: m.scored, total: m.total })}</p>
            )}
            {!failed && (
              <p style={s.muted}>
                {t("runDetail.duplicates", { count: m.duplicates })} · {t("runDetail.unlabelled", { count: m.unlabelled })}.{" "}
                {t("runDetail.labelsNote")}
              </p>
            )}
          </>
        )}
      </section>

      <section style={s.section} aria-labelledby="run-config">
        <h2 id="run-config" style={s.heading}>{t("runDetail.configHeading")}</h2>
        <dl style={s.config}>
          <dt style={s.dt}>{t("runDetail.providerLabel")}</dt>
          <dd style={s.dd}>{run.provider}</dd>
          <dt style={s.dt}>{t("runDetail.modelLabel")}</dt>
          <dd style={s.dd}>{run.model}</dd>
          <dt style={s.dt}>{t("runDetail.strategyLabel")}</dt>
          <dd style={s.dd}>{run.strategy}</dd>
          <dt style={s.dt}>{t("runDetail.versionLabel")}</dt>
          <dd className="mono" style={s.dd}>{formatVersionLabel(run.agent_version, run.fingerprint)}</dd>
          <dt style={s.dt}>{t("runDetail.datasetLabel")}</dt>
          <dd className="mono" style={s.dd}>{formatDatasetLabel(run.dataset_version, run.case_count)}</dd>
          <dt style={s.dt}>{t("runDetail.scopeLabel")}</dt>
          <dd style={s.dd}>{t(`runs.scope.${run.scope}`)}</dd>
          <dt style={s.dt}>{t("runDetail.startedLabel")}</dt>
          <dd style={s.dd}>{formatDateTime(run.started_at)}</dd>
          <dt style={s.dt}>{t("runDetail.durationLabel")}</dt>
          <dd style={s.dd}>{formatRunDuration(run.duration_ms)}</dd>
          <dt style={s.dt}>{t("runDetail.tokensLabel")}</dt>
          <dd style={s.dd}>{formatTokensTotal(run.tokens_in, run.tokens_out)}</dd>
          <dt style={s.dt}>{t("runDetail.costLabel")}</dt>
          <dd style={s.dd}>{formatEvalCost(run.cost_usd, run.cost_complete)}</dd>
        </dl>
      </section>

      <section style={s.section} aria-labelledby="run-limits">
        <h2 id="run-limits" style={s.heading}>{t("runDetail.limitsHeading")}</h2>
        <ul style={s.limits}>
          <li>{t("runDetail.limitNotMeasured")}</li>
          <li>{t("runDetail.limitPrecision")}</li>
        </ul>
      </section>

      <section style={s.section} aria-labelledby="run-cases">
        <h2 id="run-cases" style={s.heading}>{t("runDetail.casesHeading")}</h2>
        {run.cases.length === 0 ? (
          <EvalState kind="empty" message={t("runDetail.empty")} next={t("runDetail.emptyNext")} />
        ) : (
          <div style={s.cases}>
            {run.cases.map((c) => (
              <CaseResult key={c.case_id} result={c} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
