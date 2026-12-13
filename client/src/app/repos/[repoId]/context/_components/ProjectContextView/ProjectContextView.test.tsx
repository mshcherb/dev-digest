import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, fireEvent, waitFor, within } from "@testing-library/react";
import type { ProjectDocument, ProjectDocumentList } from "@devdigest/shared";
import { mockApi, renderWithProviders } from "@/test/render";
import { ProjectContextView } from "./ProjectContextView";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/components/app-shell", () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("@/lib/repo-context", () => ({
  useActiveRepo: () => ({ repos: [{ id: "r1", full_name: "acme/api", default_branch: "main" }] }),
  useRepoNotFound: () => false,
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const doc = (path: string, tokens: number, source: ProjectDocument["source"] = "specs"): ProjectDocument => ({
  path,
  source,
  size_bytes: tokens * 4,
  tokens,
  used_by: { agents: 2, skills: 1 },
});
const listOf = (documents: ProjectDocument[], extra: Partial<ProjectDocumentList> = {}): ProjectDocumentList => ({
  repo_id: "r1",
  documents,
  total_found: documents.length,
  tokens_total: documents.reduce((n, d) => n + d.tokens, 0),
  ...extra,
});
const FIXTURE = listOf([
  doc("client/insights.md", 30, "insights"),
  doc("server/docs/b.MD", 20, "docs"),
  doc("specs/a.md", 100, "specs"),
]);
const LIST = "GET /repos/r1/context";
const FILE = "GET /repos/r1/context/file";
const REINDEX = "POST /repos/r1/context/reindex";
const apiError = (code: string, status = 409) => ({
  status,
  body: { error: { code, message: `boom ${code}` } },
});
const fileReply = () => ({
  body: { ...doc("specs/a.md", 100), text: "# Spec A\n\nBody of the spec." },
});

describe("ProjectContextView", () => {
  it("AC-01: lists every document as a tree with source label and token count", async () => {
    mockApi({ [LIST]: () => ({ body: FIXTURE }) });
    renderWithProviders(<ProjectContextView repoId="r1" />);
    const tree = await screen.findByRole("tree");
    const items = within(tree).getAllByRole("treeitem");
    expect(items.map((i) => i.getAttribute("aria-label"))).toEqual([
      "client/insights.md",
      "server/docs/b.MD",
      "specs/a.md",
    ]);
    expect(within(items[0]!).getByText("Insights")).toBeTruthy();
    expect(within(items[0]!).getByText("≈ 30 tokens")).toBeTruthy();
    expect(within(items[1]!).getByText("Docs")).toBeTruthy();
    expect(within(items[2]!).getByText("≈ 100 tokens")).toBeTruthy();
    expect(within(tree).getByText("server/")).toBeTruthy();
  });

  it("AC-02: preview is read-only with no Edit, New file, New folder or Upload control", async () => {
    mockApi({ [LIST]: () => ({ body: FIXTURE }), [FILE]: fileReply });
    renderWithProviders(<ProjectContextView repoId="r1" />);
    fireEvent.click(await screen.findByRole("treeitem", { name: "specs/a.md" }));
    expect(await screen.findByText("Body of the spec.")).toBeTruthy();
    for (const name of [/edit/i, /new file/i, /new folder/i, /upload/i]) {
      expect(screen.queryByRole("button", { name })).toBeNull();
    }
    expect(document.querySelector("textarea, input[type=file]")).toBeNull();
  });

  it("AC-03: the preview shows Used by N agents · M skills", async () => {
    const api = mockApi({ [LIST]: () => ({ body: FIXTURE }), [FILE]: fileReply });
    renderWithProviders(<ProjectContextView repoId="r1" />);
    fireEvent.click(await screen.findByRole("treeitem", { name: "specs/a.md" }));
    expect(await screen.findByText("Used by 2 agents · 1 skill")).toBeTruthy();
    expect(api.sent("GET", "/repos/r1/context/file")[0]).toBeTruthy();
  });

  it("AC-04: the footer shows the file count and the token total", async () => {
    mockApi({ [LIST]: () => ({ body: FIXTURE }) });
    renderWithProviders(<ProjectContextView repoId="r1" />);
    expect(await screen.findByText("3 files · ≈ 150 tokens total")).toBeTruthy();
  });

  it("AC-04: footer and tree tokens use a thousands separator", async () => {
    mockApi({ [LIST]: () => ({ body: { ...listOf([doc("specs/a.md", 12345)]), tokens_total: 12345 } }) });
    renderWithProviders(<ProjectContextView repoId="r1" />);
    expect(await screen.findByText("1 file · ≈ 12,345 tokens total")).toBeTruthy();
    expect(screen.getByText("≈ 12,345 tokens")).toBeTruthy();
  });

  it("AC-02: tree rows carry the full path as a title and the footer sits in the tree column", async () => {
    mockApi({ [LIST]: () => ({ body: FIXTURE }) });
    renderWithProviders(<ProjectContextView repoId="r1" />);
    const item = await screen.findByRole("treeitem", { name: "specs/a.md" });
    expect(item.getAttribute("title")).toBe("specs/a.md");
    const footer = screen.getByText("3 files · ≈ 150 tokens total").parentElement!;
    expect(screen.getByRole("tree").closest("div")!.parentElement!.contains(footer)).toBe(true);
    expect(screen.getByTestId("preview-pane").contains(footer)).toBe(false);
  });

  it("AC-05: the empty state names the scanned folders and offers a rescan", async () => {
    const api = mockApi({
      [LIST]: () => ({ body: listOf([]) }),
      [REINDEX]: () => ({ body: listOf([]) }),
    });
    renderWithProviders(<ProjectContextView repoId="r1" />);
    const body = await screen.findByText(/specs\/, docs\/ and insights\//);
    expect(body.textContent).toContain("insights.md");
    expect(body.textContent).toMatch(/spaces or non-ASCII/);
    fireEvent.click(screen.getByRole("button", { name: "Rescan" }));
    await waitFor(() => expect(api.sent("POST", "/repos/r1/context/reindex")).toHaveLength(1));
  });

  it("AC-06: a rescan rebuilds the list in place, without a reload or a refetch", async () => {
    const api = mockApi({
      [LIST]: () => ({ body: listOf([doc("specs/a.md", 10)]) }),
      [REINDEX]: () => ({ body: listOf([doc("specs/a.md", 10), doc("specs/new.md", 7)]) }),
    });
    renderWithProviders(<ProjectContextView repoId="r1" />);
    await screen.findByRole("treeitem", { name: "specs/a.md" });
    fireEvent.click(screen.getByRole("button", { name: "Rescan" }));
    expect(await screen.findByRole("treeitem", { name: "specs/new.md" })).toBeTruthy();
    expect(screen.getByText("2 files · ≈ 17 tokens total")).toBeTruthy();
    expect(api.sent("GET", "/repos/r1/context")).toHaveLength(1);
  });

  it("AC-07: repo_not_cloned and repo_clone_unreadable name the cause and show no list", async () => {
    mockApi({ [LIST]: () => apiError("repo_not_cloned") });
    renderWithProviders(<ProjectContextView repoId="r1" />);
    expect(await screen.findByText(/not cloned yet/)).toBeTruthy();
    expect(screen.queryByRole("tree")).toBeNull();
    cleanup();

    mockApi({ [LIST]: () => apiError("repo_clone_unreadable") });
    renderWithProviders(<ProjectContextView repoId="r1" />);
    expect(await screen.findByText(/cannot be read/)).toBeTruthy();
    expect(screen.queryByRole("tree")).toBeNull();
  });

  it("AC-07: an error after a successful load (refetch or failed rescan) hides the list", async () => {
    let fail = false;
    mockApi({
      [LIST]: () => (fail ? apiError("repo_clone_unreadable") : { body: FIXTURE }),
      [REINDEX]: () => apiError("repo_not_cloned"),
    });
    renderWithProviders(<ProjectContextView repoId="r1" />);
    await screen.findByRole("tree");

    // A failed rescan.
    fireEvent.click(screen.getByRole("button", { name: "Rescan" }));
    expect(await screen.findByText(/not cloned yet/)).toBeTruthy();
    expect(screen.queryByRole("tree")).toBeNull();
    cleanup();

    // A failed refetch keeps `data` in the cache, but the list stays hidden.
    mockApi({ [LIST]: () => (fail ? apiError("repo_clone_unreadable") : { body: FIXTURE }) });
    const second = renderWithProviders(<ProjectContextView repoId="r1" />);
    await screen.findByRole("tree");
    fail = true;
    await second.client.refetchQueries({ queryKey: ["context", "r1"] });
    expect(await screen.findByText(/cannot be read/)).toBeTruthy();
    expect(screen.queryByRole("tree")).toBeNull();
  });

  it("AC-34: shows the first documents and a 'showing 500 of N' notice", async () => {
    const docs = Array.from({ length: 500 }, (_, i) => doc(`docs/d${String(i).padStart(3, "0")}.md`, 1, "docs"));
    mockApi({ [LIST]: () => ({ body: listOf(docs, { total_found: 731 }) }) });
    renderWithProviders(<ProjectContextView repoId="r1" />);
    expect(await screen.findByText("showing 500 of 731")).toBeTruthy();
    expect(screen.getByText("500 files · ≈ 500 tokens total")).toBeTruthy();
  });
});
