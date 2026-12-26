/* ResultsHeader — "#<n> <title>", the totals line, the Columns / Tabs toggle and "Start new review".
   While the run is `running`, the time is counted from `ran_at` and ticks every second. */
"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button } from "@devdigest/ui";
import type { MultiAgentRun } from "@devdigest/shared";
import { formatUsd } from "@/lib/format";
import { headerDurationMs, isRunning, wholeSeconds } from "./helpers";
import { useNow } from "./hooks/useNow";
import { s } from "./styles";

export type ResultsMode = "columns" | "tabs";

export function ResultsHeader({
  run,
  mode,
  onModeChange,
}: {
  run: MultiAgentRun;
  mode: ResultsMode;
  onModeChange: (mode: ResultsMode) => void;
}) {
  const t = useTranslations("multiAgentReview.results");
  const router = useRouter();
  const now = useNow(isRunning(run));
  const seconds = wholeSeconds(headerDurationMs(run, now));
  const heading = run.pr_number != null ? `#${run.pr_number} ${run.pr_title}` : run.pr_title;
  const stats = t("header.summary", {
    agents: t("header.agents", { count: run.agent_count }),
    fanOut: t("header.fanOut"),
    seconds: seconds ?? "—",
    cost: formatUsd(run.total_cost_usd),
  });

  return (
    <div style={s.root}>
      <div>
        <h1 style={s.title}>{heading}</h1>
        <div style={s.stats}>{stats}</div>
      </div>
      <div style={s.actions}>
        <div role="group" aria-label={t("header.mode")} style={s.modes}>
          <Button size="sm" kind="tertiary" active={mode === "columns"} aria-pressed={mode === "columns"} onClick={() => onModeChange("columns")}>
            {t("header.columns")}
          </Button>
          <Button size="sm" kind="tertiary" active={mode === "tabs"} aria-pressed={mode === "tabs"} onClick={() => onModeChange("tabs")}>
            {t("header.tabs")}
          </Button>
        </div>
        <Button kind="secondary" size="sm" onClick={() => router.push(`/multi-agent-review/new?pr=${encodeURIComponent(run.pr_id)}`)}>
          {t("startNew")}
        </Button>
      </div>
    </div>
  );
}
