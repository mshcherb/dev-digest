import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect } from "vitest";
import type { AttachedDocument, InheritedDocument, ProjectDocument } from "@/lib/types";
import { attachedCount, buildRows, effectiveTokens, filterRows, knownTokens, overSoftCap } from "./helpers";

const doc = (path: string, tokens: number): ProjectDocument => ({
  path,
  source: "docs",
  size_bytes: 1,
  tokens,
  used_by: { agents: 0, skills: 0 },
});
const own = (path: string, missing = false): AttachedDocument => ({ path, source: null, tokens: null, missing });

const FIXTURE = JSON.parse(
  readFileSync(join(__dirname, "../../test/fixtures/project-context-effective-tokens.json"), "utf8"),
) as {
  documents: { path: string; tokens: number }[];
  own: string[];
  skills: { enabled: boolean; linked: boolean; paths: string[] }[];
  expected: { tokens_total: number; effective_order: string[]; missing: string[] };
};

describe("buildRows", () => {
  const docs = [doc("a.md", 1), doc("b.md", 2), doc("c.md", 3), doc("d.md", 4)];

  it("AC-08: own attached documents come first in saved order, then the others", () => {
    const rows = buildRows(docs, [own("c.md"), own("a.md")]);
    expect(rows.map((r) => [r.path, r.attached])).toEqual([
      ["c.md", true],
      ["a.md", true],
      ["b.md", false],
      ["d.md", false],
    ]);
    expect(attachedCount(rows)).toBe(2);
  });

  it("AC-31: a stored path that is no longer discovered is a missing row and not counted", () => {
    const rows = buildRows(docs, [own("a.md"), own("gone.md", true)]);
    expect(rows[1]).toMatchObject({ path: "gone.md", missing: true, attached: true });
    expect(attachedCount(rows)).toBe(1);
  });

  it("AC-36: a document only a skill attaches is not repeated in the unattached rows", () => {
    const rows = buildRows(docs, [own("a.md")], ["b.md"]);
    expect(rows.map((r) => r.path)).toEqual(["a.md", "c.md", "d.md"]);
  });
});

describe("filterRows", () => {
  it("AC-13: keeps rows whose path contains the text, case-insensitive", () => {
    const rows = [{ path: "docs/Guide.md" }, { path: "specs/a.md" }];
    expect(filterRows(rows, "GUIDE")).toEqual([{ path: "docs/Guide.md" }]);
    expect(filterRows(rows, "  ")).toEqual(rows);
    expect(filterRows(rows, "zzz")).toEqual([]);
  });
});

describe("effectiveTokens", () => {
  it("AC-11: effectiveTokens matches the shared fixture (overlapping own and skill path counted once)", () => {
    const inherited = FIXTURE.skills.filter((sk) => sk.enabled && sk.linked).flatMap((sk) => sk.paths);
    expect(effectiveTokens(FIXTURE.documents, FIXTURE.own, inherited)).toBe(FIXTURE.expected.tokens_total);
  });

  it("AC-11: a missing path counts 0", () => {
    expect(effectiveTokens(FIXTURE.documents, FIXTURE.expected.missing)).toBe(0);
  });

  it("knownTokens adds owner rows the list does not hold, skipping missing ones", () => {
    const attached: AttachedDocument[] = [
      { path: "far.md", source: "docs", tokens: 7, missing: false },
      { path: "gone.md", source: null, tokens: null, missing: true },
    ];
    const inherited: InheritedDocument[] = [
      { path: "x.md", source: "docs", tokens: 5, missing: false, skill_id: "s", skill_name: "S" },
    ];
    const known = knownTokens([doc("a.md", 1)], attached, inherited);
    expect(effectiveTokens(known, ["a.md", "far.md", "gone.md"], ["x.md"])).toBe(13);
  });
});

describe("overSoftCap", () => {
  it("AC-12: only above 4 000 tokens", () => {
    expect(overSoftCap(4000)).toBe(false);
    expect(overSoftCap(4001)).toBe(true);
  });
});
