/* ColumnStatusBadge — the status of one agent run (queued, running, done, failed, cancelled) as a badge.
   Shared by the Columns and the Tabs view. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge } from "@devdigest/ui";
import type { AgentColumn } from "@devdigest/shared";

const TONE: Record<AgentColumn["status"], { color: string; bg: string }> = {
  queued: { color: "var(--text-secondary)", bg: "var(--bg-hover)" },
  running: { color: "var(--accent)", bg: "var(--bg-hover)" },
  done: { color: "var(--ok)", bg: "var(--ok-bg)" },
  failed: { color: "var(--crit)", bg: "var(--crit-bg)" },
  cancelled: { color: "var(--text-muted)", bg: "var(--bg-hover)" },
};

export function ColumnStatusBadge({ status }: { status: AgentColumn["status"] }) {
  const t = useTranslations("multiAgentReview.columns.status");
  return (
    <Badge color={TONE[status].color} bg={TONE[status].bg}>
      {t(status)}
    </Badge>
  );
}
