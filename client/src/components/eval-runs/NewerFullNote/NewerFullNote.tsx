/* NewerFullNote — says that a newer full run of the agent is running or failed, so the metrics next to
   it come from the last finished full run, and links to that run (AC-65, AC-72). Shared by the
   agent's Evals tab and the agent's eval page. */
"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import type { AgentEvalNewerFull } from "@devdigest/shared";
import { s } from "./styles";

export function NewerFullNote({ run }: { run: AgentEvalNewerFull }) {
  const t = useTranslations("eval");
  return (
    <p role="note" style={s.note}>
      {run.status === "failed" ? t("tab.newerFullFailed") : t("tab.newerFullRunning")}{" "}
      <Link href={`/eval/runs/${run.id}`} style={s.link}>
        {t("tab.newerFullOpen")}
      </Link>
    </p>
  );
}
