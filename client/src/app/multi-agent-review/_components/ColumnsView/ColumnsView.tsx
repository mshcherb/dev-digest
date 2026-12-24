/* ColumnsView — one column per agent run side by side: at least 220 px wide, five fit in view,
   more scroll horizontally. */
"use client";

import React from "react";
import type { MultiAgentRun } from "@devdigest/shared";
import { AgentColumnCard } from "./_components/AgentColumnCard";
import { s } from "./styles";

export function ColumnsView({
  run,
  onViewTrace,
}: {
  run: MultiAgentRun;
  onViewTrace: (runId: string) => void;
}) {
  return (
    <div data-testid="columns-strip" style={s.strip}>
      {run.columns.map((column) => (
        <div key={column.run_id} style={s.column}>
          <AgentColumnCard column={column} ranAt={run.ran_at} onViewTrace={onViewTrace} />
        </div>
      ))}
    </div>
  );
}
