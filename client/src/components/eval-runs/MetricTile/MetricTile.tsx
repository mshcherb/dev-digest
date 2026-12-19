/* MetricTile — one number of a run (recall, precision, grounding pass rate, passed X/Y) with a label,
   an optional note under it and an optional delta line. Shared by the agent's Evals tab and the agent
   eval page; the caller formats every text (null → "n/a" is `formatMetric`'s job, not ours). */
import React from "react";
import { Sparkline } from "@devdigest/ui";
import { s } from "./styles";

export type DeltaDirection = "up" | "down" | "same";

const ARROW: Record<DeltaDirection, string> = { up: "↑", down: "↓", same: "→" };
const ARROW_COLOR: Record<DeltaDirection, string> = { up: "var(--ok)", down: "var(--crit)", same: "var(--text-secondary)" };

export interface MetricTileProps {
  label: string;
  value: string;
  /** Small line under the value, e.g. the count of invalid citations. */
  note?: string;
  /** Change against the previous run, or the reason for no change; already worded and signed. */
  delta?: string;
  /** Direction of a real change: adds an arrow and a colour to the delta line. The words stay the main cue. */
  deltaDirection?: DeltaDirection;
  /** Values over time, oldest first, as a small decorative line next to the value (needs two points). */
  trend?: { data: number[]; color: string };
}

export function MetricTile({ label, value, note, delta, deltaDirection, trend }: MetricTileProps) {
  return (
    <div style={s.tile} role="group" aria-label={label}>
      <span style={s.label}>{label}</span>
      <span style={s.valueRow}>
        <span style={s.value}>{value}</span>
        {trend && trend.data.length >= 2 && (
          <span style={s.trend} aria-hidden="true" data-testid="tile-trend">
            <Sparkline data={trend.data} color={trend.color} w={72} h={26} />
          </span>
        )}
      </span>
      {note != null && <span style={s.note}>{note}</span>}
      {delta != null && (
        <span style={deltaDirection ? { ...s.delta, color: ARROW_COLOR[deltaDirection] } : s.delta}>
          {deltaDirection && (
            <span aria-hidden="true" data-testid="delta-arrow">
              {ARROW[deltaDirection]}{" "}
            </span>
          )}
          {delta}
        </span>
      )}
    </div>
  );
}
