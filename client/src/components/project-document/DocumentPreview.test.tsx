import React from "react";
import { describe, it, expect, afterEach } from "vitest";
import { screen, cleanup } from "@testing-library/react";
import { renderWithProviders } from "@/test/render";
import type { ProjectDocumentDetail } from "@/lib/types";
import { DocumentPreview } from "./DocumentPreview";

afterEach(cleanup);

const doc = (text: string): ProjectDocumentDetail => ({
  path: "docs/a.md",
  source: "docs",
  size_bytes: 10,
  tokens: 42,
  used_by: { agents: 2, skills: 1 },
  text,
});

describe("DocumentPreview", () => {
  it("AC-03: shows Used by N agents · M skills", () => {
    renderWithProviders(<DocumentPreview document={doc("# Title")} />);
    expect(screen.getByText("Used by 2 agents · 1 skill")).toBeTruthy();
    expect(screen.getByText("≈ 42 tokens")).toBeTruthy();
  });

  it("AC-03: plurals are singular for 1 and thousands are separated", () => {
    renderWithProviders(
      <DocumentPreview document={{ ...doc("x"), tokens: 1234, used_by: { agents: 1, skills: 0 } }} />,
    );
    expect(screen.getByText("Used by 1 agent · 0 skills")).toBeTruthy();
    expect(screen.getByText("≈ 1,234 tokens")).toBeTruthy();
  });

  it("NFR-05: <script> and <img onerror> render as text, no script or img element", () => {
    const { container } = renderWithProviders(
      <DocumentPreview
        document={doc('hello\n\n<script>alert(1)</script>\n\n<img src="x" onerror="alert(1)">\n')}
      />,
    );
    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("[onerror]")).toBeNull();
    expect(container.textContent).toContain("alert(1)");
  });
});
