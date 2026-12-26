/* AgentColumnCard — one agent's column: header (name, status, duration, cost, score ring, findings
   count, "View trace") and, once done, its findings. A failed column shows the error and no ring.
   All text comes from the model or the author and is rendered as text (AC-60). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, CircularScore, SeverityBadge, type Severity } from "@devdigest/ui";
import type { AgentColumn } from "@devdigest/shared";
import { formatDuration, formatUsd } from "@/lib/format";
import { lineLabel } from "@/lib/finding-location";
import { ColumnStatusBadge } from "../../../ColumnStatusBadge";
import { isLive, truncate } from "./helpers";
import { useElapsed } from "./hooks/useElapsed";
import { s } from "./styles";

export function AgentColumnCard({
  column,
  ranAt,
  onViewTrace,
}: {
  column: AgentColumn;
  /** Start of the multi-agent run: a queued column counts from here. */
  ranAt: string;
  onViewTrace: (runId: string) => void;
}) {
  const t = useTranslations("multiAgentReview.columns");
  const elapsed = useElapsed(column, ranAt);
  const live = isLive(column.status);
  const showRing = column.status === "done" && column.score != null;

  return (
    <article style={s.card} aria-label={column.agent_name}>
      <div style={s.header}>
        <div style={s.name}>{column.agent_name}</div>
        <ColumnStatusBadge status={column.status} />
      </div>
      <div style={s.meta}>
        {showRing && <CircularScore score={column.score as number} size={36} stroke={4} />}
        <span>{live ? formatDuration(elapsed) : formatDuration(column.duration_ms)}</span>
        <span>{formatUsd(column.cost_usd)}</span>
        {column.status === "done" && <span>{t("findingsCount", { count: column.findings.length })}</span>}
      </div>
      {column.status === "failed" && column.error && <div style={s.error}>{truncate(column.error)}</div>}
      {column.status === "done" &&
        (column.findings.length === 0 ? (
          <div style={s.empty}>{t("noFindings")}</div>
        ) : (
          <ul style={s.list}>
            {column.findings.map((f) => (
              <li key={f.id} style={s.finding}>
                <span style={s.findingHead}>
                  <SeverityBadge severity={f.severity as Severity} compact />
                  <span style={s.findingTitle}>{f.title}</span>
                </span>
                <span style={s.location}>
                  {f.file}:{lineLabel(f)}
                </span>
              </li>
            ))}
          </ul>
        ))}
      <div>
        <Button kind="ghost" size="sm" onClick={() => onViewTrace(column.run_id)}>
          {t("viewTrace")}
        </Button>
      </div>
    </article>
  );
}
