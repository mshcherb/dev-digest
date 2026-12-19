import { describe, it, expect } from "vitest";
import type { AgentEvalPromptDiffLine } from "@devdigest/shared";
import { foldUnchanged, CONTEXT_LINES } from "./helpers";

const same = (n: number, from = 0): AgentEvalPromptDiffLine[] => Array.from({ length: n }, (_, i) => ({ kind: "same", text: `s${from + i}` }));
const add = (text: string): AgentEvalPromptDiffLine => ({ kind: "added", text });
const shape = (segs: ReturnType<typeof foldUnchanged>) => segs.map((s) => `${s.kind}:${s.start}+${s.lines.length}`);

describe("foldUnchanged", () => {
  it("AC-61: a long unchanged run between two changes keeps context on both sides and folds the middle", () => {
    // 1 change, 20 unchanged, 1 change: 3 + 14 folded + 3.
    const segs = foldUnchanged([add("a"), ...same(20), add("b")]);
    expect(shape(segs)).toEqual(["lines:0+1", "lines:1+3", "folded:4+14", "lines:18+3", "lines:21+1"]);
  });

  it("AC-61: the outer edges keep context only next to the change", () => {
    const segs = foldUnchanged([...same(10), add("x"), ...same(10, 10)]);
    expect(shape(segs)).toEqual(["folded:0+7", "lines:7+3", "lines:10+1", "lines:11+3", "folded:14+7"]);
  });

  it("AC-61: a short run is not folded (a button for one line saves nothing)", () => {
    const segs = foldUnchanged([add("a"), ...same(2 * CONTEXT_LINES + 3), add("b")]);
    expect(segs.some((s) => s.kind === "folded")).toBe(false);
    const segs2 = foldUnchanged([add("a"), ...same(2 * CONTEXT_LINES + 4), add("b")]);
    expect(segs2.filter((s) => s.kind === "folded")).toHaveLength(1);
  });

  it("AC-61: no change at all folds nothing, and every line is kept exactly once and in order", () => {
    expect(foldUnchanged(same(30)).some((s) => s.kind === "folded")).toBe(false);
    const input = [...same(12), add("x"), ...same(12, 12), add("y")];
    expect(foldUnchanged(input).flatMap((s) => s.lines)).toEqual(input);
    expect(foldUnchanged([])).toEqual([]);
  });
});
