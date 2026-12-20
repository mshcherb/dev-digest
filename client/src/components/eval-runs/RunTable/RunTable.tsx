/* RunTable — runs of an agent or of all agents (AC-54, AC-71): start time linking to the run, status,
   scope, version, dataset, model, metrics, passed X/Y, cost. `showAgent` adds the agent column with the
   "deleted agent" mark; `selection` adds a checkbox per row (comparison). A running row says
   "N of M cases done" (AC-53). Everything is rendered as text. */
"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import type { AgentEvalRunSummary } from "@devdigest/shared";
import { formatDateTime, formatDateTimeShort } from "@/lib/format";
import {
  formatDatasetLabel,
  formatEvalCost,
  formatMetric,
  formatVersionLabel,
  NOT_AVAILABLE,
} from "@/lib/eval-format";
import { MetricBar } from "../MetricBar";
import { RunStatus } from "../RunStatus";
import { s } from "./styles";

export interface RunSelection {
  selected: readonly string[];
  onToggle: (runId: string) => void;
  /** A row that cannot be picked (a failed or running run) gets a disabled checkbox. */
  isSelectable?: (run: AgentEvalRunSummary) => boolean;
}

export interface RunTableProps {
  runs: readonly AgentEvalRunSummary[];
  showAgent?: boolean;
  selection?: RunSelection;
  /** Metrics as coloured bars with the percentage. Off by default: the Evals tab has no room for them. */
  metricBars?: boolean;
  /** Run details on two lines: version as the link, then dataset and a model that is cut with a tooltip. */
  compactDetails?: boolean;
}

export function RunTable({ runs, showAgent = false, selection, metricBars = false, compactDetails = false }: RunTableProps) {
  const t = useTranslations("eval");
  const metric = (ratio: number | null | undefined) => (metricBars ? <MetricBar ratio={ratio} /> : formatMetric(ratio));
  const col = (key: string) => t(`runs.columns.${key}`);
  return (
    <div style={s.scroll} tabIndex={0} role="region" aria-label={t("runs.caption")}>
      <table style={s.table} aria-label={t("runs.caption")}>
        <thead>
          <tr>
            {selection && (
              <th style={{ ...s.th, ...s.thBox }} scope="col">
                <span style={s.hidden}>{col("select")}</span>
              </th>
            )}
            <th style={s.th} scope="col">{col("started")}</th>
            {showAgent && <th style={s.th} scope="col">{col("agent")}</th>}
            <th style={s.th} scope="col">{col("details")}</th>
            <th style={{ ...s.th, ...s.thNum }} scope="col">{col("recall")}</th>
            <th style={{ ...s.th, ...s.thNum }} scope="col">{col("precision")}</th>
            <th style={{ ...s.th, ...s.thNum }} scope="col">{col("grounding")}</th>
            <th style={{ ...s.th, ...s.thNum }} scope="col">{col("passed")}</th>
            <th style={{ ...s.th, ...s.thNum }} scope="col">{col("cost")}</th>
          </tr>
        </thead>
        <tbody>
          {runs.map((run) => {
            const started = formatDateTime(run.started_at);
            const m = run.metrics;
            const running = run.status === "running";
            const model = `${run.provider} / ${run.model}`;
            const blocked = selection?.isSelectable ? !selection.isSelectable(run) : false;
            return (
              <tr key={run.id} data-run-id={run.id}>
                {selection && (
                  <td style={{ ...s.td, ...s.box }}>
                    <input
                      type="checkbox"
                      aria-label={t("runs.select", { name: started })}
                      checked={selection.selected.includes(run.id)}
                      disabled={blocked}
                      title={blocked ? t("compare.selection.not_usable") : undefined}
                      style={blocked ? s.boxOff : undefined}
                      onChange={() => selection.onToggle(run.id)}
                    />
                  </td>
                )}
                <td style={s.td}>
                  {compactDetails ? (
                    <span style={s.mono} title={started}>
                      {formatDateTimeShort(run.started_at)}
                    </span>
                  ) : (
                    <Link
                      href={`/eval/runs/${run.id}`}
                      style={s.link}
                      title={started}
                      aria-label={t("runs.startedLink", { time: started })}
                    >
                      {formatDateTimeShort(run.started_at)}
                    </Link>
                  )}
                  <div style={s.status}>
                    <RunStatus status={run.status} />
                  </div>
                  {running && (
                    <span style={s.progress}>{t("runs.progress", { done: run.done, total: run.case_count })}</span>
                  )}
                </td>
                {showAgent && (
                  <td style={s.td}>
                    <span style={s.agentName}>{run.agent_name}</span>
                    {run.agent_deleted && <span style={s.deleted}>{t("runs.deletedAgent")}</span>}
                  </td>
                )}
                <td style={s.td}>
                  {compactDetails ? (
                    <>
                      <div style={s.line}>
                        <Link
                          href={`/eval/runs/${run.id}`}
                          style={{ ...s.link, ...s.mono }}
                          title={started}
                          aria-label={t("runs.versionLink", { version: formatVersionLabel(run.agent_version, run.fingerprint), time: started })}
                        >
                          {formatVersionLabel(run.agent_version, run.fingerprint)}
                        </Link>
                        {" · "}
                        <span style={s.hidden}>{col("scope")}: </span>
                        <span>{t(`runs.scope.${run.scope}`)}</span>
                      </div>
                      <div style={{ ...s.line, ...s.cut }} title={`${formatDatasetLabel(run.dataset_version, run.case_count)} · ${model}`}>
                        <span style={s.hidden}>{col("dataset")}: </span>
                        {formatDatasetLabel(run.dataset_version, run.case_count)}
                        {" · "}
                        <span style={s.hidden}>{col("model")}: </span>
                        {model}
                      </div>
                    </>
                  ) : (
                    <>
                  {/* Version, scope and dataset are short and always whole; the model wraps
                      inside the column. The labels are read by assistive technology only. */}
                  <div style={s.line}>
                    <span style={s.hidden}>{col("version")}: </span>
                    <span>{formatVersionLabel(run.agent_version, run.fingerprint)}</span>
                    {" · "}
                    <span style={s.hidden}>{col("scope")}: </span>
                    <span>{t(`runs.scope.${run.scope}`)}</span>
                  </div>
                  <div style={s.line}>
                    <span style={s.hidden}>{col("dataset")}: </span>
                    {formatDatasetLabel(run.dataset_version, run.case_count)}
                  </div>
                  <div style={{ ...s.line, ...s.model }} title={model}>
                    <span style={s.hidden}>{col("model")}: </span>
                    {model}
                  </div>
                    </>
                  )}
                </td>
                <td style={{ ...s.td, ...s.num }}>{metric(m?.recall)}</td>
                <td style={{ ...s.td, ...s.num }}>{metric(m?.precision)}</td>
                <td style={{ ...s.td, ...s.num }}>{metric(m?.grounding)}</td>
                <td style={{ ...s.td, ...s.num }}>
                  {m && run.status !== "failed" ? t("runs.passedValue", { passed: m.passed, total: m.total }) : NOT_AVAILABLE}
                </td>
                <td style={{ ...s.td, ...s.num }}>{formatEvalCost(run.cost_usd, run.cost_complete)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
