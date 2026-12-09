import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, fireEvent, waitFor, within } from "@testing-library/react";
import type { Agent, AgentContext, ProjectDocument, ProjectDocumentList } from "@devdigest/shared";
import { mockApi, renderWithProviders } from "@/test/render";
import { ContextTab } from "./ContextTab";

let activeRepo: string | null = "r1";
vi.mock("@/lib/repo-context", () => ({
  useActiveRepo: () => ({ repoId: activeRepo, repos: [{ id: "r1", full_name: "acme/api" }], setRepoId: vi.fn() }),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  activeRepo = "r1";
});

const AGENT = { id: "ag1", name: "Reviewer" } as Agent;
const doc = (path: string, tokens: number): ProjectDocument => ({
  path,
  source: "docs",
  size_bytes: tokens,
  tokens,
  used_by: { agents: 0, skills: 0 },
});
const DOCS = [doc("docs/a.md", 100), doc("docs/b.md", 200), doc("docs/s.md", 40)];
const LIST: ProjectDocumentList = { repo_id: "r1", documents: DOCS, total_found: 3, tokens_total: 340 };

/** A fake server that stores the attached paths of agent ag1. */
function server(initial: string[], inherited: AgentContext["inherited"] = []) {
  let stored = initial;
  const ctx = (): AgentContext => ({
    agent_id: "ag1",
    repo_id: "r1",
    attached: stored.map((path) => {
      const d = DOCS.find((x) => x.path === path)!;
      return { path, source: d.source, tokens: d.tokens, missing: false };
    }),
    inherited,
    tokens_total: 0,
  });
  const http = mockApi({
    "GET /repos/r1/context": () => ({ body: LIST }),
    "GET /agents/ag1/context": () => ({ body: ctx() }),
    "PUT /agents/ag1/context": (req) => {
      stored = (req.body as { paths: string[] }).paths;
      return { body: ctx() };
    },
  });
  return { puts: () => http.sent("PUT", "/agents/ag1/context").map((r) => r.body) };
}

describe("agent ContextTab", () => {
  it("AC-08: lists documents with the attached ones first and the N of M badge", async () => {
    server(["docs/b.md"]);
    renderWithProviders(<ContextTab agent={AGENT} />);
    expect(await screen.findByText("1 of 3 attached")).toBeTruthy();
    const rows = screen.getAllByTestId("context-row").map((r) => r.querySelector("label")!.textContent!);
    expect(rows[0]).toContain("docs/b.md");
    expect(rows).toHaveLength(3);
  });

  it("AC-09: check stores the ordered paths only, and the checked state comes back from the API after a remount", async () => {
    const api = server([]);
    const first = renderWithProviders(<ContextTab agent={AGENT} />);
    fireEvent.click(await screen.findByRole("checkbox", { name: "Attach docs/a.md" }));
    await waitFor(() => expect(api.puts()).toEqual([{ paths: ["docs/a.md"] }]));
    first.unmount();
    renderWithProviders(<ContextTab agent={AGENT} />);
    const box = await screen.findByRole("checkbox", { name: "Attach docs/a.md" });
    await waitFor(() => expect(box.getAttribute("aria-checked")).toBe("true"));
  });

  it("AC-11: the total follows the toggle", async () => {
    server(["docs/a.md"]);
    renderWithProviders(<ContextTab agent={AGENT} />);
    await waitFor(() => expect(screen.getByTestId("context-total").textContent).toBe("≈ 100 tokens"));
    fireEvent.click(screen.getByRole("checkbox", { name: "Attach docs/b.md" }));
    await waitFor(() => expect(screen.getByTestId("context-total").textContent).toBe("≈ 300 tokens"));
  });

  it("AC-35: without an active repository it asks to select one and lists nothing", () => {
    activeRepo = null;
    mockApi({});
    renderWithProviders(<ContextTab agent={AGENT} />);
    expect(screen.getByText("Select a repository to attach its documents")).toBeTruthy();
    expect(screen.queryByTestId("context-row")).toBeNull();
  });

  it("AC-36: documents of linked skills are read-only under From skills", async () => {
    server(["docs/a.md"], [
      { path: "docs/s.md", source: "docs", tokens: 40, missing: false, skill_id: "sk1", skill_name: "owasp" },
    ]);
    renderWithProviders(<ContextTab agent={AGENT} />);
    const section = await screen.findByRole("region", { name: "From skills" });
    expect(within(section).getByText("docs/s.md")).toBeTruthy();
    expect(within(section).getByText("from owasp")).toBeTruthy();
    expect(within(section).queryByRole("checkbox")).toBeNull();
    await waitFor(() => expect(screen.getByTestId("context-total").textContent).toBe("≈ 140 tokens"));
    // From skills comes right after the attached rows and before the not-attached ones.
    const attachedBox = screen.getByRole("checkbox", { name: "Attach docs/a.md" });
    const otherBox = screen.getByRole("checkbox", { name: "Attach docs/b.md" });
    expect(attachedBox.compareDocumentPosition(section) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(section.compareDocumentPosition(otherBox) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("AC-15: the agent heading stays Project context", async () => {
    server([]);
    renderWithProviders(<ContextTab agent={AGENT} />);
    await screen.findByRole("checkbox", { name: "Attach docs/a.md" });
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("Project context");
  });
});
