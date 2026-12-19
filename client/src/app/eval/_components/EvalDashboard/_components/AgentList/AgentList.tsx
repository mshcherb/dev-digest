/* AgentList — every agent with its model and, from its latest usable run, the prompt version, date,
   passed X/Y, recall, precision and grounding pass rate, or "never run" (AC-72). A newer full run that
   is running or failed is a separate status next to them, never a replacement. The whole card is one
   link to the agent's eval page (no nested controls). The big figures are coloured by threshold and
   always carry their percentage as text (AC-94); the trend line is decorative and comes from the runs the
   dashboard already loaded. */
"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Sparkline } from "@devdigest/ui";
import type { AgentEvalDashboardAgent, AgentEvalRunSummary } from "@devdigest/shared";
import { RunStatus } from "@/components/eval-runs";
import { formatMetric, formatVersionLabel, NOT_AVAILABLE } from "@/lib/eval-format";
import { formatDateTimeShort } from "@/lib/format";
import { metricColor, metricTone } from "@/lib/metric-tone";
import { recallTrend } from "./helpers";
import { s } from "./styles";

export interface AgentListProps {
  agents: readonly AgentEvalDashboardAgent[];
  /** The recent runs of all agents, for the trend line of each card. */
  runs?: readonly AgentEvalRunSummary[];
}

export function AgentList({ agents, runs = [] }: AgentListProps) {
  const t = useTranslations("eval");
  return (
    <ul style={s.list}>
      {agents.map((agent) => {
        const latest = agent.latest;
        const m = latest?.metrics ?? null;
        const model = `${agent.provider} / ${agent.model}`;
        const trend = recallTrend(runs, agent.id);
        return (
          <li key={agent.id} style={s.item}>
            <Link href={`/eval/${agent.id}`} style={s.entry} data-agent-id={agent.id}>
              <span style={s.main}>
                <span style={s.top}>
                  <span style={s.name}>{agent.name}</span>
                  <span style={s.model} title={model}>
                    {model}
                  </span>
                </span>
                {latest == null ? (
                  <span style={s.line}>{t("tab.neverRun")}</span>
                ) : (
                  <span style={s.line}>
                    {t("dashboard.lastRunLabel")}{" "}
                    <span style={s.mono}>{formatVersionLabel(latest.agent_version, latest.fingerprint)}</span>
                    {" · "}
                    <span style={s.mono}>{formatDateTimeShort(latest.started_at)}</span>
                    {" · "}
                    {m ? t("dashboard.passedShort", { passed: m.passed, total: m.total }) : NOT_AVAILABLE}
                  </span>
                )}
                {agent.newer_full && (
                  <span style={s.newer}>
                    {t("dashboard.newerFull")} <RunStatus status={agent.newer_full.status} />
                  </span>
                )}
              </span>
              {trend.length > 0 && (
                <span style={s.trend} aria-hidden="true" data-testid="recall-trend">
                  <Sparkline data={trend} color={metricColor(metricTone(trend[trend.length - 1]))} w={96} h={28} />
                </span>
              )}
              {latest != null && (
                <span style={s.figures}>
                  <Figure short={t("dashboard.short.recall")} full={t("runDetail.recall")} ratio={m?.recall} />
                  <Figure short={t("dashboard.short.precision")} full={t("runDetail.precision")} ratio={m?.precision} />
                  <Figure short={t("dashboard.short.grounding")} full={t("runDetail.grounding")} ratio={m?.grounding} />
                </span>
              )}
              <span style={s.chevron} aria-hidden="true">
                ›
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function Figure({ short, full, ratio }: { short: string; full: string; ratio: number | null | undefined }) {
  return (
    <span style={s.figure}>
      <span style={s.figureLabel} aria-hidden="true">
        {short}
      </span>
      <span style={s.hidden}>{full} </span>
      <span style={{ ...s.figureValue, color: metricColor(metricTone(ratio)) }}>{formatMetric(ratio)}</span>
    </span>
  );
}
