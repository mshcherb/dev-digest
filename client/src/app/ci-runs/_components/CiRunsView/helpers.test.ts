import { describe, it, expect } from "vitest";
import type { Repo } from "@devdigest/shared";
import { ciRun } from "@/test/ci-run-fixture";
import { dependencyEntries, findingLocation, formatDuration, prLink, severityCounts, shortSha } from "./helpers";

const REPO = { id: "repo1", full_name: "acme/api" } as Repo;

describe("prLink", () => {
  it("AC-63: an imported PR links to the studio PR page", () => {
    expect(prLink(ciRun({ pr_id: "p1" }), [REPO])).toEqual({ href: "/repos/repo1/pulls/7", external: false });
  });

  it("AC-63: a PR that is not imported links to the PR page of the host", () => {
    expect(prLink(ciRun({ pr_id: null }), [REPO])).toEqual({
      href: "https://github.com/acme/api/pull/7",
      external: true,
    });
    // imported but the repository list has not loaded
    expect(prLink(ciRun({ pr_id: "p1" }), undefined)?.external).toBe(true);
  });

  it("AC-63: a null PR number has no link", () => {
    expect(prLink(ciRun({ pr_number: null, pr_id: null }), [REPO])).toBeNull();
  });

  it("AC-62: a hostile repository name cannot leave the path", () => {
    const link = prLink(ciRun({ repo: "a/../b?x=<img>" }), []);
    expect(link?.href.startsWith("https://github.com/")).toBe(true);
    expect(link?.href).not.toContain("<");
    expect(link?.href).not.toContain("?");
  });
});

describe("formatters", () => {
  it("AC-54: duration is unknown for null", () => {
    expect(formatDuration(null)).toBeNull();
    expect(formatDuration(1200)).toBe("1.2 s");
    expect(formatDuration(65_000)).toBe("1 m 05 s");
  });

  it("AC-54: a run without a findings count has no severity counts", () => {
    expect(severityCounts(ciRun({ findings_count: null }))).toBeNull();
    expect(severityCounts(ciRun())).toEqual([
      { key: "critical", count: 1 },
      { key: "warning", count: 2 },
      { key: "suggestion", count: 3 },
    ]);
  });

  it("AC-59: short SHA, finding location and sorted dependencies", () => {
    expect(shortSha("abcdef0123456789")).toBe("abcdef0");
    expect(findingLocation({ file: "a.ts", start_line: 4, end_line: 4 })).toBe("a.ts:4");
    expect(findingLocation({ file: "a.ts", start_line: 4, end_line: 9 })).toBe("a.ts:4-9");
    expect(dependencyEntries({ b: "1", a: "2" })).toEqual([
      ["a", "2"],
      ["b", "1"],
    ]);
    expect(dependencyEntries(null)).toEqual([]);
  });
});
