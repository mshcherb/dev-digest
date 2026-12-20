import { describe, it, expect } from "vitest";
import { parsePatch } from "@/components/diff-viewer";
import { expectedMarks, isExpectedLine, normalizeDiffPath, splitFrozenDiff } from "./helpers";

const TWO_FILES = [
  "diff --git a/src/a.ts b/src/a.ts",
  "index 111..222 100644",
  "--- a/src/a.ts",
  "+++ b/src/a.ts",
  "@@ -1,2 +1,3 @@",
  " a",
  "+b",
  " c",
  "diff --git a/lib/b.ts b/lib/b.ts",
  "--- a/lib/b.ts",
  "+++ b/lib/b.ts",
  "@@ -10,1 +10,1 @@",
  "--- x",
  "+y",
].join("\n");

describe("splitFrozenDiff", () => {
  it("AC-03: splits at diff --git lines, takes the path from +++ and the patch from the first @@", () => {
    const files = splitFrozenDiff(TWO_FILES);
    expect(files.map((f) => f.path)).toEqual(["src/a.ts", "lib/b.ts"]);
    expect(files[0]!.patch.startsWith("@@ -1,2 +1,3 @@")).toBe(true);
    expect(files[0]!.patch).not.toContain("+++");
    expect(files[0]!.patch).not.toContain("index 111");
  });

  it("AC-03: a removed line `-- x` (raw `--- x`) inside a hunk stays in the patch and parses as a removed row", () => {
    const second = splitFrozenDiff(TWO_FILES)[1]!;
    expect(second.patch).toContain("--- x");
    const rows = parsePatch(second.patch);
    expect(rows.find((r) => r.kind === "del")).toMatchObject({ text: "-- x", oldNo: 10 });
  });

  it("AC-03: the first new line of each file is numbered by its own hunk", () => {
    const [a, b] = splitFrozenDiff(TWO_FILES).map((f) => parsePatch(f.patch));
    expect(a!.find((r) => r.kind === "add")?.newNo).toBe(2);
    expect(b!.find((r) => r.kind === "add")?.newNo).toBe(10);
  });

  it("AC-03: a removed line `--- x` never names the file when the header has no ---/+++ lines", () => {
    const text = "diff --git a/p.ts b/p.ts\nold mode 100644\n@@ -1,1 +1,1 @@\n--- x\n+y";
    expect(splitFrozenDiff(text)[0]!.path).toBe("p.ts");
  });

  it("takes the old path of a deleted file and tolerates a diff with no header or no hunk", () => {
    const deleted = "diff --git a/old.ts b/old.ts\n--- a/old.ts\n+++ /dev/null\n@@ -1,1 +0,0 @@\n-x";
    expect(splitFrozenDiff(deleted)[0]!.path).toBe("old.ts");
    expect(splitFrozenDiff("diff --git a/bin.png b/bin.png\nBinary files differ")).toEqual([
      { path: "bin.png", patch: "" },
    ]);
    expect(splitFrozenDiff("--- a/x.ts\n+++ b/x.ts\n@@ -1 +1 @@\n-a\n+b")[0]!.path).toBe("x.ts");
    expect(splitFrozenDiff("")).toEqual([]);
    expect(splitFrozenDiff(null)).toEqual([]);
  });
});

describe("expectedMarks", () => {
  it("AC-03: an expectation on line 1 marks the first new line, not a removed one", () => {
    const marks = expectedMarks("a.ts", [
      { file: "./a.ts", start_line: 1, end_line: 1, severity: null, category: null, title: null },
    ]);
    const rows = parsePatch("@@ -1,2 +1,2 @@\n-old\n+new\n ctx");
    expect(rows.filter((r) => isExpectedLine(r, marks)).map((r) => r.text)).toEqual(["new"]);
  });

  it("reads a reversed range as ordered, a whole file as a heading mark, a partial range as nothing", () => {
    const e = { severity: null, category: null, title: null };
    expect(expectedMarks("a.ts", [{ file: "a.ts", start_line: 5, end_line: 3, ...e }]).ranges).toEqual([{ start: 3, end: 5 }]);
    expect(expectedMarks("a.ts", [{ file: "a.ts", start_line: null, end_line: null, ...e }]).wholeFile).toBe(true);
    expect(expectedMarks("a.ts", [{ file: "a.ts", start_line: 2, end_line: null, ...e }])).toEqual({ wholeFile: false, ranges: [] });
    expect(expectedMarks("x.ts", [{ file: "a/x.ts", start_line: 1, end_line: 1, ...e }]).ranges).toEqual([]);
  });

  it("normalizes separators and a leading ./", () => {
    expect(normalizeDiffPath(".\\src\\a.ts")).toBe("src/a.ts");
  });
});
