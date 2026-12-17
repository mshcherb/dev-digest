/* MetricTile — one number of a run (recall, precision, grounding pass rate, passed X/Y) with a label,
   an optional note under it and an optional delta line. Shared by the agent's Evals tab and the agent
   eval page; the caller formats every text (null → "n/a" is `formatMetric`'s job, not ours). */
import React from "react";
import { s } from "./styles";

export interface MetricTileProps {
  label: string;
  value: string;
  /** Small line under the value, e.g. the count of invalid citations. */
  note?: string;
  /** Change against the previous run, or the reason for no change; already worded and signed. */
  delta?: string;
}

export function MetricTile({ label, value, note, delta }: MetricTileProps) {
  return (
    <div style={s.tile} role="group" aria-label={label}>
      <span style={s.label}>{label}</span>
      <span style={s.value}>{value}</span>
      {note != null && <span style={s.note}>{note}</span>}
      {delta != null && <span style={s.delta}>{delta}</span>}
    </div>
  );
}
