/* AgentList — every agent with its model and, from its latest usable run, the prompt version, date,
   passed X/Y, recall, precision and grounding pass rate, or "never run" (AC-72). A newer full run that
   is running or failed is a separate status next to them, never a replacement. Each entry opens the
   agent's eval page. Text only: the figures are the ones of the Evals tab tiles. */
"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import type { AgentEvalDashboardAgent } from "@devdigest/shared";
import { RunStatus } from "@/components/eval-runs";
import { formatMetric, formatVersionLabel, NOT_AVAILABLE } from "@/lib/eval-format";
import { formatDateTimeShort } from "@/lib/format";
import { s } from "./styles";

export function AgentList({ agents }: { agents: readonly AgentEvalDashboardAgent[] }) {
  const t = useTranslations("eval");
  return (
    <ul style={s.list}>
      {agents.map((agent) => {
        const latest = agent.latest;
        const m = latest?.metrics ?? null;
        const model = `${agent.provider} / ${agent.model}`;
        return (
          <li key={agent.id} style={s.item}>
            <Link href={`/eval/${agent.id}`} style={s.entry} data-agent-id={agent.id}>
              <span style={s.top}>
                <span style={s.name}>{agent.name}</span>
                <span style={s.model} title={model}>
                  {model}
                </span>
              </span>
              {latest == null ? (
                <span style={s.line}>{t("tab.neverRun")}</span>
              ) : (
                <>
                  <span style={s.line}>
                    {t("dashboard.lastRun", {
                      version: formatVersionLabel(latest.agent_version, latest.fingerprint),
                      time: formatDateTimeShort(latest.started_at),
                    })}
                  </span>
                  <span style={s.figures}>
                    <Figure label={t("runDetail.recall")} value={formatMetric(m?.recall)} />
                    <Figure label={t("runDetail.precision")} value={formatMetric(m?.precision)} />
                    <Figure label={t("runDetail.grounding")} value={formatMetric(m?.grounding)} />
                    <Figure
                      label={t("runs.columns.passed")}
                      value={m ? t("runs.passedValue", { passed: m.passed, total: m.total }) : NOT_AVAILABLE}
                    />
                  </span>
                </>
              )}
              {agent.newer_full && (
                <span style={s.newer}>
                  {t("dashboard.newerFull")} <RunStatus status={agent.newer_full.status} />
                </span>
              )}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <span style={s.figure}>
      <span style={s.figureLabel}>{label}</span> <span style={s.figureValue}>{value}</span>
    </span>
  );
}
