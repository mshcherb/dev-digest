import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, fireEvent, waitFor, within } from "@testing-library/react";
import type { Agent, CiInstallation, CiRun, Repo } from "@devdigest/shared";
import { mockApi, renderWithProviders, type ApiHandler } from "@/test/render";
import { CiTab } from "./CiTab";

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn() }), usePathname: () => "/agents" }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const AGENT: Agent = {
  id: "ag1",
  name: "Security Reviewer",
  description: "",
  provider: "openrouter",
  model: "m",
  system_prompt: "x",
  output_schema: null,
  strategy: "single-pass",
  ci_fail_on: "critical",
  repo_intel: true,
  enabled: true,
  version: 3,
};

const REPO = (name: string): Repo => ({
  id: name,
  workspace_id: "w",
  owner: "acme",
  name,
  full_name: `acme/${name}`,
  default_branch: "main",
  clone_path: null,
  last_polled_at: null,
  created_by: null,
});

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
    agent_slug: "security-reviewer",
    pr_url: "https://github.com/acme/api/pull/7",
    pr_number: 7,
    branch: "devdigest/ci",
    post_as: "pr_comment",
    triggers: ["opened", "reopened"],
    fail_on: "critical",
    agent_version: 1,
    error: null,
    last_synced_at: null,
    ...over,
  };
}

const MIXED = [
  inst({ id: "a", repo: "acme/api", status: "merged", workflow_version: 2, installed_at: "2026-12-05T10:00:00Z" }),
  inst({ id: "a0", repo: "acme/api", status: "replaced", workflow_version: 1, installed_at: "2026-11-01T10:00:00Z" }),
  inst({ id: "b", repo: "acme/web", status: "pr_open", workflow_version: 1, installed_at: "2026-12-03T10:00:00Z" }),
  inst({ id: "c", repo: "acme/docs", status: "failed", pr_url: null, pr_number: null, installed_at: "2026-12-02T10:00:00Z" }),
];

function setup(installations: ApiHandler | CiInstallation[], extra: Record<string, ApiHandler> = {}, agent = AGENT) {
  const http = mockApi({
    "GET /agents/ag1/ci-installations": Array.isArray(installations) ? () => ({ body: installations }) : installations,
    "GET /repos": () => ({ body: [REPO("api"), REPO("web")] }),
    "GET /agents": () => ({ body: [agent] }),
    "GET /ci/installations": () => ({ body: [] }),
    "PUT /agents/ag1": (req) => ({ body: { ...agent, ...(req.body as object), version: 4 } }),
    "POST /agents/ag1/ci-files": () => ({ body: { files: [], runner_files: [] } }),
    ...extra,
  });
  const { client } = renderWithProviders(<CiTab agent={agent} />);
  return Object.assign(http, { client });
}

describe("CiTab", () => {
  it("AC-71: shows a loading state while the installations load", () => {
    setup(() => new Promise(() => {}));
    expect(screen.getByRole("status", { name: "Loading CI deployments…" })).toBeInTheDocument();
  });

  it("AC-105: a failed load shows an error and Retry requests again", async () => {
    let calls = 0;
    const http = setup(() => {
      calls += 1;
      return calls === 1 ? { status: 500, body: { error: { code: "internal_error", message: "x" } } } : { body: [] };
    });
    expect(await screen.findByText("Could not load the CI deployments")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Not in CI yet")).toBeInTheDocument();
    expect(http.sent("GET", "/agents/ag1/ci-installations")).toHaveLength(2);
  });

  it("AC-66: without installations shows the empty state and Add to CI", async () => {
    setup([]);
    expect(await screen.findByText("Not in CI yet")).toBeInTheDocument();
    expect(
      screen.getByText("Deploy this agent to run automatically on every pull request in a repo's CI pipeline."),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add to CI" })).toBeInTheDocument();
  });

  it("AC-65: one row per repository with badge, status, version, PR link and the active count", async () => {
    setup(MIXED);
    expect(await screen.findByText("CI deployment")).toBeInTheDocument();
    // only acme/api's latest installation is merged
    expect(screen.getByText("Active in 1 repos")).toBeInTheDocument();
    const rows = screen.getAllByRole("listitem");
    const api = rows.find((r) => within(r).queryByText("v2"))!;
    // the row of acme/api: repository, badge, status, version, link
    expect(within(api).getByText("acme/api")).toBeInTheDocument();
    expect(within(api).getByText("GitHub Actions")).toBeInTheDocument();
    expect(within(api).getByText("Merged")).toBeInTheDocument();
    const link = within(api).getByRole("link", { name: "PR #7" });
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    // statuses of the other repos
    expect(screen.getAllByText("PR open").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Failed").length).toBeGreaterThan(0);
    // a failed installation has no PR link
    const docs = rows.find((r) => within(r).queryByText("acme/docs"))!;
    expect(within(docs).queryByRole("link")).toBeNull();
  });

  it("AC-69: the export history lists every export, newest first", async () => {
    setup(MIXED);
    const heading = await screen.findByText("Export history");
    const history = heading.closest("section")!;
    const items = within(history).getAllByRole("listitem");
    // newest first by install time: api v2, web, docs, api v1
    expect(items.map((i) => i.textContent)).toEqual([
      expect.stringContaining("acme/api"),
      expect.stringContaining("acme/web"),
      expect.stringContaining("acme/docs"),
      expect.stringContaining("acme/api"),
    ]);
    expect(items[0]).toHaveTextContent("v2");
    expect(items[3]).toHaveTextContent("v1");
  });

  it("AC-67: Fail CI on has four options bound to the agent and a change sends only the agent update (AC-104)", async () => {
    const http = setup([]);
    await screen.findByText("Not in CI yet");
    const select = screen.getByRole("combobox");
    expect(within(select).getAllByRole("option").map((o) => o.textContent)).toEqual([
      "Critical",
      "Warning+",
      "Any finding",
      "Never",
    ]);
    expect(select).toHaveValue("critical");
    expect(
      screen.getByText("Exit non-zero when a finding at or above this severity lands. Pair with a required status check to block merges."),
    ).toBeInTheDocument();
    fireEvent.change(select, { target: { value: "any" } });
    await waitFor(() => expect(http.sent("PUT", "/agents/ag1")).toHaveLength(1));
    expect(http.sent("PUT", "/agents/ag1")[0]!.body).toEqual({ ci_fail_on: "any" });
    // no export, no installation call
    expect(http.requests.filter((r) => r.method === "POST")).toHaveLength(0);
  });

  it("AC-68: a row whose exported fail-on differs shows the drift notice", async () => {
    setup([inst({ id: "a", fail_on: "any" }), inst({ id: "b", repo: "acme/web", fail_on: "critical" })]);
    expect(await screen.findByText("acme/api uses Any finding; update CI config to apply")).toBeInTheDocument();
    // the row that matches shows none
    expect(screen.queryByText(/acme\/web uses/)).toBeNull();
  });

  it("AC-13: Add to CI opens the Export to CI wizard", async () => {
    setup([]);
    fireEvent.click(await screen.findByRole("button", { name: "Add to CI" }));
    expect(await screen.findByRole("dialog", { name: "Export to CI" })).toBeInTheDocument();
  });

  it("AC-70: Update CI config opens the wizard with the repository and the next version", async () => {
    setup([inst({ id: "a", repo: "acme/web", workflow_version: 2 })], {
      "GET /ci/installations": () => ({ body: [inst({ id: "a", repo: "acme/web", workflow_version: 2 })] }),
    });
    fireEvent.click(await screen.findByRole("button", { name: "Update CI config" }));
    const dialog = await screen.findByRole("dialog", { name: "Export to CI" });
    await waitFor(() => expect(within(dialog).getByRole("combobox")).toHaveValue("acme/web"));
    expect(await within(dialog).findByText("Workflow version v3")).toBeInTheDocument();
  });

  it("a refetch that flips the tab from the list to the empty state keeps the open wizard", async () => {
    let list: CiInstallation[] = [inst({ id: "a" })];
    const http = setup(() => ({ body: list }));
    fireEvent.click(await screen.findByRole("button", { name: "Update CI config" }));
    await screen.findByRole("dialog", { name: "Export to CI" });
    // the list is empty on the next fetch; the tab changes branch while the dialog is open
    list = [];
    await http.client.invalidateQueries({ queryKey: ["ci", "installations"] });
    expect(await screen.findByText("Not in CI yet")).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Export to CI" })).toBeInTheDocument();
  });

  it("AC-62: repository names and the PR link render as text, not HTML", async () => {
    const hostile = "<img src=x onerror=alert(1)>/repo";
    setup([inst({ id: "h", repo: hostile, pr_url: "javascript:alert(1)" })]);
    expect(await screen.findAllByText(hostile)).not.toHaveLength(0);
    expect(document.querySelector("img")).toBeNull();
    // a non-http(s) PR url is not turned into a link
    expect(screen.queryByRole("link", { name: /^PR #/ })).toBeNull();
  });
});

function run(over: Partial<CiRun>): CiRun {
  return {
    id: "r",
    ci_installation_id: "a",
    agent_id: "ag1",
    agent_name: "Security Reviewer",
    agent_version: 2,
    repo: "acme/api",
    pr_number: 7,
    pr_id: null,
    pr_title: null,
    commit_sha: "abcdef0123456789",
    status: "succeeded",
    verdict: "comment",
    score: null,
    blockers: null,
    critical: 0,
    warning: 1,
    suggestion: 0,
    findings_count: 1,
    tokens_in: null,
    tokens_out: null,
    cost_usd: null,
    duration_ms: 1000,
    ran_at: "2026-12-10T10:00:00.000Z",
    actions_run_id: 1,
    actions_run_attempt: 1,
    job_url: null,
    runner_version: "1.0.0",
    model: "m",
    ...over,
  };
}

describe("CiTab CI runs", () => {
  const twelve = Array.from({ length: 12 }, (_, i) =>
    run({ id: `r${i}`, repo: "acme/web", ran_at: `2026-12-${String(20 - i).padStart(2, "0")}T10:00:00.000Z` }),
  );

  it("AC-69: lists the last 10 CI runs and links to CI Runs with agent=<id>", async () => {
    const http = setup(MIXED, { "GET /ci/runs": () => ({ body: { rows: twelve, next_cursor: null } }) });
    const heading = await screen.findByText("Recent CI runs");
    const section = heading.closest("section")!;
    await waitFor(() => expect(within(section).getAllByRole("listitem")).toHaveLength(10));
    expect(within(section).getByRole("link", { name: "View all in CI Runs" })).toHaveAttribute(
      "href",
      "/ci-runs?agent=ag1",
    );
    // the list is the agent's own: the request carries the agent filter
    expect(http.sent("GET", "/ci/runs")[0]!.query.agent).toBe("ag1");
  });

  it("AC-65: each installation row shows the time of the newest CI run of its repository", async () => {
    const rows = [
      run({ id: "n", repo: "acme/api", ran_at: "2026-12-10T10:00:00.000Z" }),
      run({ id: "o", repo: "acme/api", ran_at: "2026-12-09T10:00:00.000Z" }),
    ];
    setup(MIXED, { "GET /ci/runs": () => ({ body: { rows, next_cursor: null } }) });
    await screen.findByText("CI deployment");
    const api = screen.getAllByRole("listitem").find((r) => within(r).queryByText("v2"))!;
    await waitFor(() => expect(within(api).getByText(/^Last CI run /)).toBeInTheDocument());
    expect(within(api).getByText(/^Last CI run /).textContent).toBe(
      `Last CI run ${new Date("2026-12-10T10:00:00.000Z").toLocaleString()}`,
    );
    // a repository without a run says so
    const web = screen.getAllByRole("listitem").find((r) => within(r).queryByText("PR open"))!;
    expect(within(web).getByText("No CI run yet")).toBeInTheDocument();
  });

  it("AC-69: a failed runs request shows a notice and keeps the deployments", async () => {
    setup(MIXED, { "GET /ci/runs": () => ({ status: 500, body: { error: { code: "internal_error", message: "x" } } }) });
    expect(await screen.findByText("Could not load the CI runs.")).toBeInTheDocument();
    expect(screen.getByText("CI deployment")).toBeInTheDocument();
  });
});
