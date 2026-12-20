import { describe, it, expect, afterEach } from "vitest";
import { cleanup, screen, within } from "@testing-library/react";
import { renderWithProviders } from "@/test/render";
import { FrozenDiff } from "./FrozenDiff";

afterEach(cleanup);

const exp = (file: string, start: number | null, end: number | null) => ({
  file,
  start_line: start,
  end_line: end,
  severity: null,
  category: null,
  title: null,
});

const DIFF = [
  "diff --git a/src/a.ts b/src/a.ts",
  "--- a/src/a.ts",
  "+++ b/src/a.ts",
  "@@ -1,2 +1,3 @@",
  "+first",
  " keep",
  "diff --git a/lib/b.ts b/lib/b.ts",
  "--- a/lib/b.ts",
  "+++ b/lib/b.ts",
  "@@ -10,2 +10,1 @@",
  "--- x",
  " tail",
].join("\n");

describe("FrozenDiff", () => {
  it("AC-03: no row comes from the file header and each file gets its own heading and numbers", () => {
    renderWithProviders(<FrozenDiff diff={DIFF} expectations={[]} />);
    expect(screen.getAllByRole("heading", { level: 4 }).map((h) => h.textContent)).toEqual(["src/a.ts", "lib/b.ts"]);
    expect(screen.queryByText(/^\+\+\+/)).toBeNull();
    expect(screen.queryByText(/^--- a\//)).toBeNull();
    // `--- x` is the removed line "-- x" of the second file, numbered by its own hunk.
    const removed = screen.getByText("-- x").closest("[data-kind]")!;
    expect(removed.getAttribute("data-kind")).toBe("del");
    expect(within(removed as HTMLElement).getByText("10")).toBeInTheDocument();
    const first = screen.getByText("first").closest("[data-kind]")!;
    expect(within(first as HTMLElement).getByText("1")).toBeInTheDocument();
  });

  it("AC-03: an expectation on line 1 marks the first new line only", () => {
    renderWithProviders(<FrozenDiff diff={DIFF} expectations={[exp("src/a.ts", 1, 1)]} />);
    const marked = document.querySelectorAll("[data-expected=true]");
    expect(marked).toHaveLength(1);
    expect(marked[0]!.textContent).toContain("first");
  });

  it("AC-94: added and removed lines carry a sign with a text name, expected lines the word \"expected\"", () => {
    renderWithProviders(<FrozenDiff diff={DIFF} expectations={[exp("src/a.ts", 1, 1)]} />);
    expect(screen.getAllByRole("img", { name: "Added line" })).toHaveLength(1);
    expect(screen.getByRole("img", { name: "Removed line" })).toHaveTextContent("−");
    expect(screen.getByRole("img", { name: "Added line" })).toHaveTextContent("+");
    expect(screen.getAllByText("expected")).toHaveLength(1);
  });

  it("AC-94: a whole-file expectation is marked in the heading by text", () => {
    renderWithProviders(<FrozenDiff diff={DIFF} expectations={[exp("lib/b.ts", null, null)]} />);
    const heading = screen.getByRole("heading", { name: /lib\/b\.ts/ });
    expect(within(heading).getByText("expected")).toBeInTheDocument();
    expect(document.querySelectorAll("[data-expected=true]")).toHaveLength(0);
  });

  it("NFR-06: <script> and <img onerror> in the diff are text, never elements", () => {
    const evil = [
      "diff --git a/<img src=x onerror=alert(1)>.ts b/<img src=x onerror=alert(1)>.ts",
      "--- a/x.ts",
      "+++ b/<img src=x onerror=alert(1)>.ts",
      "@@ -1 +1 @@",
      "+<script>window.__pwned = 1</script>",
      "+<img src=x onerror=\"window.__pwned = 2\">",
    ].join("\n");
    const { container } = renderWithProviders(<FrozenDiff diff={evil} expectations={[]} />);
    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector("img[src=x]")).toBeNull();
    expect(screen.getByText("<script>window.__pwned = 1</script>")).toBeInTheDocument();
    expect((window as unknown as { __pwned?: number }).__pwned).toBeUndefined();
  });
});
