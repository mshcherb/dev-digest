import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, fireEvent, waitFor, within } from "@testing-library/react";
import type {
  AttachedDocument,
  InheritedDocument,
  ProjectDocument,
  ProjectDocumentList,
} from "@devdigest/shared";
import { mockApi, renderWithProviders } from "@/test/render";
import { ContextAttachments } from "./ContextAttachments";

const setRepoId = vi.fn();
vi.mock("@/lib/repo-context", () => ({
  useActiveRepo: () => ({
    repos: [
      { id: "r1", full_name: "acme/api" },
      { id: "r2", full_name: "acme/web" },
    ],
    setRepoId,
  }),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  setRepoId.mockClear();
});

const doc = (path: string, tokens: number, source: ProjectDocument["source"] = "docs"): ProjectDocument => ({
  path,
  source,
  size_bytes: tokens * 4,
  tokens,
  used_by: { agents: 2, skills: 1 },
});
const att = (path: string, over: Partial<AttachedDocument> = {}): AttachedDocument => ({
  path,
  source: "docs",
  tokens: null,
  missing: false,
  ...over,
});
const list = (documents: ProjectDocument[]): ProjectDocumentList => ({
  repo_id: "r1",
  documents,
  total_found: documents.length,
  tokens_total: documents.reduce((n, d) => n + d.tokens, 0),
});
const ok = <T,>(data: T) => ({ data, isLoading: false, isError: false, error: null, refetch: vi.fn() });

const DOCS = [doc("docs/a.md", 100), doc("docs/b.md", 200), doc("specs/c.md", 300, "specs"), doc("docs/D.md", 50)];

/** Keeps the attached list in state like the optimistic hook does, and records every change. */
function Harness({
  initial = [],
  documents = DOCS,
  inherited = [],
  repoId = "r1",
  onChange,
}: {
  initial?: AttachedDocument[];
  documents?: ProjectDocument[];
  inherited?: InheritedDocument[];
  repoId?: string | null;
  onChange?: (paths: string[]) => void;
}) {
  const [attached, setAttached] = React.useState(initial);
  return (
    <ContextAttachments
      repoId={repoId}
      list={ok(list(documents))}
      context={ok({ attached, inherited })}
      onChange={(paths) => {
        onChange?.(paths);
        setAttached(paths.map((p) => attached.find((a) => a.path === p) ?? att(p)));
      }}
    />
  );
}

const rowPaths = () =>
  screen.getAllByTestId("context-row").map((r) => r.querySelector("label")?.textContent ?? r.textContent);

describe("ContextAttachments", () => {
  it("AC-08: lists attached documents first in saved order with checkbox, path, label, Preview and the N of M badge", () => {
    renderWithProviders(<Harness initial={[att("specs/c.md", { source: "specs" }), att("docs/a.md")]} />);
    expect(rowPaths().map((p) => p?.replace(/Specs|Docs|≈.*$/g, "").trim())).toEqual([
      "specs/c.md",
      "docs/a.md",
      "docs/b.md",
      "docs/D.md",
    ]);
    expect(screen.getByText("2 of 4 attached")).toBeTruthy();
    expect(screen.getByRole("checkbox", { name: "Attach specs/c.md" }).getAttribute("aria-checked")).toBe("true");
    expect(screen.getByRole("checkbox", { name: "Attach docs/b.md" }).getAttribute("aria-checked")).toBe("false");
    expect(screen.getByRole("button", { name: "Preview docs/b.md" })).toBeTruthy();
    expect(screen.getAllByText("Specs").length).toBeGreaterThan(0);
  });

  it("AC-10: Alt+ArrowDown moves an attached row and sends the full ordered list", () => {
    const onChange = vi.fn();
    renderWithProviders(<Harness initial={[att("docs/a.md"), att("docs/b.md")]} onChange={onChange} />);
    const first = screen.getAllByTestId("context-row")[0]!;
    fireEvent.keyDown(first, { key: "ArrowDown", altKey: true });
    expect(onChange).toHaveBeenCalledWith(["docs/b.md", "docs/a.md"]);
    expect(rowPaths().slice(0, 2).map((p) => p?.slice(0, 9))).toEqual(["docs/b.md", "docs/a.md"]);
  });

  it("AC-10: dropping a dragged row on another attached row reorders", () => {
    const onChange = vi.fn();
    renderWithProviders(<Harness initial={[att("docs/a.md"), att("docs/b.md"), att("specs/c.md")]} onChange={onChange} />);
    const rows = screen.getAllByTestId("context-row");
    fireEvent.dragStart(within(rows[0]!).getByRole("button", { name: /Reorder docs\/a.md/ }));
    fireEvent.dragOver(screen.getAllByTestId("context-row")[2]!);
    fireEvent.drop(screen.getAllByTestId("context-row")[2]!);
    expect(onChange).toHaveBeenCalledWith(["docs/b.md", "specs/c.md", "docs/a.md"]);
  });

  it("AC-11: total changes by the document's tokens on toggle", () => {
    renderWithProviders(<Harness initial={[att("docs/a.md")]} />);
    expect(screen.getByTestId("context-total").textContent).toBe("≈ 100 tokens");
    fireEvent.click(screen.getByRole("checkbox", { name: "Attach docs/b.md" }));
    expect(screen.getByTestId("context-total").textContent).toBe("≈ 300 tokens");
    fireEvent.click(screen.getByRole("checkbox", { name: "Attach docs/a.md" }));
    expect(screen.getByTestId("context-total").textContent).toBe("≈ 200 tokens");
  });

  it("AC-12: warning at 4 001 tokens and the attach is still sent", () => {
    const onChange = vi.fn();
    const docs = [doc("docs/a.md", 4000), doc("docs/b.md", 1)];
    renderWithProviders(<Harness documents={docs} initial={[att("docs/a.md")]} onChange={onChange} />);
    expect(screen.queryByText("over 4K soft cap")).toBeNull();
    fireEvent.click(screen.getByRole("checkbox", { name: "Attach docs/b.md" }));
    expect(screen.getByText("over 4K soft cap")).toBeTruthy();
    expect(onChange).toHaveBeenCalledWith(["docs/a.md", "docs/b.md"]);
  });

  it("AC-13: the filter shows rows whose path contains the text, case-insensitive, attachments unchanged", () => {
    const onChange = vi.fn();
    renderWithProviders(<Harness initial={[att("docs/a.md")]} onChange={onChange} />);
    fireEvent.change(screen.getByLabelText("Filter documents by path"), { target: { value: "d.MD" } });
    expect(rowPaths().map((p) => p?.slice(0, 9))).toEqual(["docs/D.md"]);
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByText("1 of 4 attached")).toBeTruthy();
    expect(screen.getByTestId("context-total").textContent).toBe("≈ 100 tokens");
    fireEvent.change(screen.getByLabelText("Filter documents by path"), { target: { value: "nothing" } });
    expect(screen.getByText("No document matches the filter.")).toBeTruthy();
  });

  it("AC-11: the attach checkbox has an accessible name and is a native, focusable button (Space/Enter toggle)", () => {
    const onChange = vi.fn();
    renderWithProviders(<Harness onChange={onChange} />);
    const box = screen.getByRole("checkbox", { name: "Attach docs/b.md" });
    expect(box.tagName).toBe("BUTTON");
    expect(box.getAttribute("type")).toBe("button");
    expect(box.hasAttribute("disabled")).toBe(false);
    fireEvent.click(box);
    expect(onChange).toHaveBeenCalledWith(["docs/b.md"]);
  });

  it("AC-11: the token total uses a thousands separator", () => {
    renderWithProviders(<Harness initial={[att("docs/big.md")]} documents={[doc("docs/big.md", 12345)]} />);
    expect(screen.getByTestId("context-total").textContent).toBe("≈ 12,345 tokens");
  });

  it("AC-14: Preview opens a read-only drawer with text, tokens, usage and an Attach toggle", async () => {
    const onChange = vi.fn();
    mockApi({
      "GET /repos/r1/context/file": () => ({ body: { ...doc("docs/b.md", 200), text: "# Doc B\n\nHello **world**." } }),
    });
    renderWithProviders(<Harness onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: "Preview docs/b.md" }));
    const dialog = await screen.findByRole("dialog");
    expect(await within(dialog).findByText("Doc B")).toBeTruthy();
    expect(within(dialog).getByText("Used by 2 agents · 1 skill")).toBeTruthy();
    expect(within(dialog).getByText("≈ 200 tokens")).toBeTruthy();
    expect(within(dialog).queryByRole("textbox")).toBeNull();
    fireEvent.click(within(dialog).getByRole("button", { name: "Attach" }));
    expect(onChange).toHaveBeenCalledWith(["docs/b.md"]);
    await waitFor(() => expect(within(screen.getByRole("dialog")).getByRole("button", { name: "Attached" })).toBeTruthy());
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("AC-31: a missing attached document is a greyed row with Detach and is not in the total", () => {
    const onChange = vi.fn();
    renderWithProviders(
      <Harness initial={[att("docs/a.md"), att("docs/gone.md", { source: null, missing: true })]} onChange={onChange} />,
    );
    const missing = screen.getAllByTestId("context-row").find((r) => r.getAttribute("data-missing"))!;
    expect(within(missing).getByText("missing")).toBeTruthy();
    expect(screen.getByText("1 of 4 attached")).toBeTruthy();
    expect(screen.getByTestId("context-total").textContent).toBe("≈ 100 tokens");
    fireEvent.click(within(missing).getByRole("button", { name: "Detach docs/gone.md" }));
    expect(onChange).toHaveBeenCalledWith(["docs/a.md"]);
  });

  it("AC-35: without a repository it shows the message and a picker, and no list", () => {
    renderWithProviders(<Harness repoId={null} />);
    expect(screen.getByText("Select a repository to attach its documents")).toBeTruthy();
    expect(screen.queryByTestId("context-row")).toBeNull();
    fireEvent.change(screen.getByRole("combobox", { name: "Repository" }), { target: { value: "r2" } });
    expect(setRepoId).toHaveBeenCalledWith("r2");
  });

  it("AC-36: documents of linked skills are listed read-only under From skills with the skill name", () => {
    const inherited: InheritedDocument[] = [
      { path: "docs/b.md", source: "docs", tokens: 200, missing: false, skill_id: "s1", skill_name: "security-skill" },
    ];
    renderWithProviders(<Harness initial={[att("docs/a.md")]} inherited={inherited} />);
    const section = screen.getByRole("region", { name: "From skills" });
    expect(within(section).getByText("docs/b.md")).toBeTruthy();
    expect(within(section).getByText("from security-skill")).toBeTruthy();
    expect(within(section).queryByRole("checkbox")).toBeNull();
    // not repeated in the own list, and counted once in the total
    expect(screen.getAllByTestId("context-row").map((r) => r.textContent).join()).not.toContain("docs/b.md");
    expect(screen.getByTestId("context-total").textContent).toBe("≈ 300 tokens");
  });
});
