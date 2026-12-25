import { describe, it, expect } from "vitest";
import type { CiInstallation } from "@devdigest/shared";
import { activeRepoCount, failOnDrift, isWebUrl, latestPerRepo, newestFirst } from "./helpers";

function inst(over: Partial<CiInstallation>): CiInstallation {
  return {
    id: "i",
    agent_id: "ag1",
    repo: "acme/api",
    target_type: "gha",
    installed_at: "2026-12-01T10:00:00.000Z",
    status: "merged",
    workflow_version: 1,
    repo_github_id: 1,
    agent_slug: "a",
    pr_url: null,
    pr_number: null,
    branch: "devdigest/ci",
    post_as: "github_review",
    triggers: ["opened"],
    fail_on: "critical",
    agent_version: 1,
    error: null,
    last_synced_at: null,
    ...over,
  };
}

describe("CiTab helpers", () => {
  const list = [
    inst({ id: "old-api", repo: "acme/api", installed_at: "2026-11-01T00:00:00Z", status: "merged" }),
    inst({ id: "new-api", repo: "acme/api", installed_at: "2026-12-01T00:00:00Z", status: "pr_open" }),
    inst({ id: "web", repo: "acme/web", installed_at: "2026-12-02T00:00:00Z", status: "merged" }),
    inst({ id: "docs", repo: "acme/docs", installed_at: "2026-10-01T00:00:00Z", status: "closed" }),
  ];

  it("AC-69: history is newest first", () => {
    // by install time, newest on top
    expect(newestFirst(list).map((i) => i.id)).toEqual(["web", "new-api", "old-api", "docs"]);
  });

  it("AC-65: one row per repository, the latest installation", () => {
    // acme/api keeps only the newer, pending row
    expect(latestPerRepo(list).map((i) => i.id)).toEqual(["web", "new-api", "docs"]);
  });

  it("AC-65: the badge counts repositories whose latest installation is merged", () => {
    // acme/api's latest is pr_open, so only acme/web counts
    expect(activeRepoCount(list)).toBe(1);
    expect(activeRepoCount([])).toBe(0);
  });

  it("AC-68: drift is the exported value when it differs from the current one", () => {
    // differs
    expect(failOnDrift(inst({ fail_on: "any" }), "critical")).toBe("any");
    // equal
    expect(failOnDrift(inst({ fail_on: "critical" }), "critical")).toBeNull();
  });

  it("AC-62: only http(s) links are opened", () => {
    expect(isWebUrl("https://github.com/a/b/pull/1")).toBe(true);
    expect(isWebUrl("javascript:alert(1)")).toBe(false);
    expect(isWebUrl(null)).toBe(false);
  });
});
