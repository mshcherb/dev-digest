/* RunStatus — the status of an eval run: an icon and its name as text (AC-94). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Icon, type IconName } from "@devdigest/ui";
import type { AgentEvalRunStatus } from "@devdigest/shared";
import { evalMessageKey } from "@/lib/eval-format";
import { s } from "./styles";

const LOOK: Record<AgentEvalRunStatus, { icon: IconName; tone: string }> = {
  running: { icon: "RefreshCw", tone: "var(--text-secondary)" },
  completed: { icon: "CheckCircle", tone: "var(--ok, var(--text-primary))" },
  completed_with_errors: { icon: "AlertTriangle", tone: "var(--warn, var(--text-primary))" },
  failed: { icon: "XCircle", tone: "var(--crit)" },
};

export function RunStatus({ status }: { status: AgentEvalRunStatus }) {
  const t = useTranslations("eval");
  const look = LOOK[status] ?? LOOK.failed;
  const I = Icon[look.icon];
  return (
    <span style={s.wrap(look.tone)} data-status={status}>
      <span aria-hidden="true" style={{ display: "inline-flex" }}>
        <I size={14} />
      </span>
      {t(evalMessageKey("runStatus", status))}
    </span>
  );
}
