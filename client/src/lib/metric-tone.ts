/* metric-tone.ts — one place for the colour thresholds of eval metrics (recall, precision, grounding pass
   rate): the dashboard cards and the run table bars read the same tone. The colour is only a second cue;
   the percentage is always printed next to it (AC-94). */

export type MetricTone = "good" | "ok" | "poor" | "none";

/** At or above this a metric is green. */
export const TONE_GOOD_MIN = 0.8;
/** At or above this (and below `TONE_GOOD_MIN`) a metric is amber; lower is red. */
export const TONE_OK_MIN = 0.6;

/** A 0..1 ratio → tone; null, undefined and NaN (an unknown value) → "none", never red. */
export function metricTone(ratio: number | null | undefined): MetricTone {
  if (ratio == null || !Number.isFinite(ratio)) return "none";
  if (ratio >= TONE_GOOD_MIN) return "good";
  if (ratio >= TONE_OK_MIN) return "ok";
  return "poor";
}

/** Theme variable of a tone; "none" is the muted text colour. */
export function metricColor(tone: MetricTone): string {
  switch (tone) {
    case "good":
      return "var(--ok)";
    case "ok":
      return "var(--warn)";
    case "poor":
      return "var(--crit)";
    case "none":
      return "var(--text-muted)";
  }
}
