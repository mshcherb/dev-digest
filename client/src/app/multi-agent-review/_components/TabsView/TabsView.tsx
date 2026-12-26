/* TabsView — one tab per agent (name and score), a summary card for the selected agent and its
   findings as full finding cards with Accept, Dismiss, Learn (disabled) and Turn into eval case.
   Model text is rendered as text or sanitised Markdown (AC-60). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, CircularScore, Markdown, Tabs } from "@devdigest/ui";
import type { AgentColumn, MultiAgentRun } from "@devdigest/shared";
import { FindingCard } from "@/components/finding-card";
import { EvalCaseAction } from "@/components/eval-case-action";
import { useFindingAction } from "@/lib/hooks/reviews";
import { formatDuration, formatUsd } from "@/lib/format";
import { ColumnStatusBadge } from "../ColumnStatusBadge";
import { s } from "./styles";

/** The selected agent's run, or the first column when the selection is gone (a run was removed). */
function pickColumn(columns: AgentColumn[], selected: string | null): AgentColumn | undefined {
  return columns.find((c) => c.run_id === selected) ?? columns[0];
}

export function TabsView({
  run,
  onViewTrace,
}: {
  run: MultiAgentRun;
  onViewTrace: (runId: string) => void;
}) {
  const t = useTranslations("multiAgentReview.tabs");
  const tc = useTranslations("multiAgentReview.columns");
  const action = useFindingAction();
  const [selected, setSelected] = React.useState<string | null>(null);
  const column = pickColumn(run.columns, selected);
  if (!column) return null;

  const tabs = run.columns.map((c) => ({
    key: c.run_id,
    label: c.score != null && c.status === "done" ? `${c.agent_name} · ${c.score}` : c.agent_name,
  }));

  return (
    <div style={s.root}>
      <div role="tablist" aria-label={t("tablist")}>
        <Tabs tabs={tabs} value={column.run_id} onChange={setSelected} pad="0" />
      </div>

      <div style={s.summary}>
        {column.status === "done" && column.score != null && (
          <CircularScore score={column.score} size={56} stroke={5} />
        )}
        <div style={s.summaryText}>
          <div style={s.meta}>
            <ColumnStatusBadge status={column.status} />
            {column.verdict && <span style={s.verdict}>{column.verdict}</span>}
          </div>
          {column.status === "done" && (
            <div>{column.summary ? <Markdown>{column.summary}</Markdown> : t("noSummary")}</div>
          )}
          {column.status === "failed" && column.error && <div style={s.error}>{column.error}</div>}
          <div style={s.meta}>
            <span>{formatDuration(column.duration_ms)}</span>
            <span>{formatUsd(column.cost_usd)}</span>
          </div>
        </div>
        <Button kind="ghost" size="sm" onClick={() => onViewTrace(column.run_id)}>
          {tc("viewTrace")}
        </Button>
      </div>

      {/* Keyed by mode and tab: `FindingCard` copies `defaultExpanded` on mount only. */}
      <div key={`tabs:${column.run_id}`} style={s.list}>
        {column.status === "done" && column.findings.length === 0 && (
          <div style={s.empty}>{t("noFindings")}</div>
        )}
        {column.findings.map((f, i) => (
          <FindingCard
            key={f.id}
            f={f}
            defaultExpanded={i === 0}
            pending={action.isPending}
            onAction={(act) => action.mutate({ findingId: f.id, action: act, prId: run.pr_id })}
            learnAction={
              <span title={t("learnTooltip")}>
                <Button kind="ghost" size="sm" icon="Brain" disabled>
                  {t("learn")}
                </Button>
              </span>
            }
            evalAction={
              <EvalCaseAction finding={f} agentExists={f.attribution.agent_id != null} prId={run.pr_id} />
            }
          />
        ))}
      </div>
    </div>
  );
}
