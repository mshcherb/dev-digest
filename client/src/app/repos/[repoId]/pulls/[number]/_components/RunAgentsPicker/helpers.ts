/* Pure label rules for the run button inside the agent picker (AC-26, AC-30). */
import { isOverLimit } from "@/lib/agent-selection";

export type RunButtonState =
  | { kind: "select"; disabled: true }
  | { kind: "single"; disabled: false; name: string }
  | { kind: "multi"; disabled: false; count: number }
  | { kind: "overLimit"; disabled: true; count: number };

/** What the run button says and whether it can be pressed, for `count` selected agents. */
export function runButtonState(count: number, firstName: string | null): RunButtonState {
  if (isOverLimit(count)) return { kind: "overLimit", disabled: true, count };
  if (count <= 0) return { kind: "select", disabled: true };
  if (count === 1) return { kind: "single", disabled: false, name: firstName ?? "" };
  return { kind: "multi", disabled: false, count };
}

/** Two or more agents make a multi-agent run; exactly one stays a plain single-agent run. */
export function isMultiRun(count: number): boolean {
  return count >= 2;
}
