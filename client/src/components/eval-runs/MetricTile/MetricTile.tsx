/* MetricTile — one number of a run (recall, precision, grounding pass rate, passed X/Y) with a label,
   an optional note under it and an optional delta line. Shared by the agent's Evals tab and the agent
   eval page; the caller formats every text (null → "n/a" is `formatMetric`'s job, not ours). */
import React from "react";
import { Sparkline } from "@devdigest/ui";
import { s } from "./styles";

export type DeltaDirection = "up" | "down" | "same";

const ARROW: Record<DeltaDirection, string> = { up: "↑", down: "↓", same: "→" };

/** Whether a change is good news. By default a rise is good; a metric where a rise is bad (cost) says so. */
export type DeltaTone = "good" | "bad" | "neutral";
const TONE_COLOR: Record<DeltaTone, string> = { good: "var(--ok)", bad: "var(--crit)", neutral: "var(--text-secondary)" };
const DEFAULT_TONE: Record<DeltaDirection, DeltaTone> = { up: "good", down: "bad", same: "neutral" };

export interface MetricTileProps {
  label: string;
  value: string;
  /** Small line under the value, e.g. the count of invalid citations. */
  note?: string;
  /** Change against the previous run, or the reason for no change; already worded and signed. */
  delta?: string;
  /** Direction of a real change: adds an arrow and a colour to the delta line. The words stay the main cue. */
  deltaDirection?: DeltaDirection;
  /** Colour of the delta when it is not the default (rise = green, fall = red), e.g. a cost rise is bad. The arrow and the words stay. */
  deltaTone?: DeltaTone;
  /** The earlier value, shown small before the arrow and the (large) value: "80% → 90%". Already formatted. */
  from?: string;
  /** Colour of the large value (a theme variable); default is the primary text colour. */
  valueColor?: string;
  /** Values over time, oldest first, as a small decorative line next to the value (needs two points). */
  trend?: { data: number[]; color: string };
}

export function MetricTile({ label, value, note, delta, deltaDirection, deltaTone, from, valueColor, trend }: MetricTileProps) {
  return (
    <div style={s.tile} role="group" aria-label={label}>
      <span style={s.label}>{label}</span>
      <span style={s.valueRow}>
        <span style={s.valueGroup}>
          {from != null && <span style={s.from}>{from} →</span>}
          <span style={valueColor ? { ...s.value, color: valueColor } : s.value}>{value}</span>
        </span>
        {trend && trend.data.length >= 2 && (
          <span style={s.trend} aria-hidden="true" data-testid="tile-trend">
            <Sparkline data={trend.data} color={trend.color} w={72} h={26} />
          </span>
        )}
      </span>
      {note != null && <span style={s.note}>{note}</span>}
      {delta != null && (
        <span style={deltaDirection ? { ...s.delta, color: TONE_COLOR[deltaTone ?? DEFAULT_TONE[deltaDirection]] } : s.delta}>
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
