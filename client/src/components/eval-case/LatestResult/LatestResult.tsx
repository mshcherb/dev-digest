/* LatestResult — the one-line latest result of a case: an icon and a text ("Passed · expected 1, got
   1", "Not passed", "Error · reason", "never run"). The icon repeats the text and is never the only
   signal (AC-94). `showIcon={false}` leaves the icon to the caller (the case row has its own, larger one). Used by the case list and the case dialog. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Icon, type IconName } from "@devdigest/ui";
import type { AgentEvalLatestResult } from "@devdigest/shared";
import { evalMessageKey } from "@/lib/eval-format";
import { s } from "./styles";

export function LatestResult({ latest, showIcon = true }: { latest: AgentEvalLatestResult | null; showIcon?: boolean }) {
  const t = useTranslations("eval");
  let text = t("tab.neverRun");
  let icon: IconName = "Clock";
  let tone = "var(--text-secondary)";
  if (latest?.status === "error") {
    text =
      latest.error_reason == null
        ? t("tab.latestError")
        : t("tab.latestErrorWith", { reason: t(evalMessageKey("caseErrors", latest.error_reason)) });
    icon = "AlertTriangle";
    tone = "var(--crit)";
  } else if (latest?.passed != null) {
    const verdict = latest.passed ? t("tab.latestPassed") : t("tab.latestFailed");
    text = `${verdict} · ${t("tab.expectedGot", { expected: latest.expected ?? 0, got: latest.got ?? 0 })}`;
    icon = latest.passed ? "CheckCircle" : "XCircle";
    tone = latest.passed ? "var(--ok)" : "var(--crit)";
  }
  const I = Icon[icon];
  return (
    <span style={s.result}>
      {showIcon && (
        <span aria-hidden="true" style={{ display: "inline-flex", color: tone }}>
          <I size={13} />
        </span>
      )}
      {text}
    </span>
  );
}
