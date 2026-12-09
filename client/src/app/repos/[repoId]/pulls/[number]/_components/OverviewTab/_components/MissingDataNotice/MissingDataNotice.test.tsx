import React from "react";
import { describe, it, expect, afterEach } from "vitest";
import { screen, cleanup, within } from "@testing-library/react";
import { renderWithProviders } from "@/test/render";
import { MissingDataNotice } from "./MissingDataNotice";

afterEach(cleanup);

describe("MissingDataNotice", () => {
  it("AC-18: one line per missing input incl. spec path and section cut", () => {
    renderWithProviders(
      <MissingDataNotice
        entries={[
          { input: "intent", reason: "outdated" },
          { input: "blast_radius", reason: "partial:index_partial" },
          { input: "spec_document:docs/spec.md", reason: "too_large" },
          { input: "section:diff_stats", reason: "budget" },
          { input: "linked_issue", reason: "unavailable" },
        ]}
      />,
    );
    const lines = within(screen.getByRole("complementary", { name: "Missing data" })).getAllByRole("listitem");
    expect(lines.map((l) => l.textContent)).toEqual([
      "Intent: outdated, used as stored.",
      "Blast radius: partial (index incomplete).",
      "Spec document docs/spec.md: too large.",
      "Section changed files: cut to fit the input budget.",
      "Linked issue: unavailable.",
    ]);
  });

  it("renders nothing without entries", () => {
    renderWithProviders(<MissingDataNotice entries={[]} />);
    expect(screen.queryByRole("complementary")).not.toBeInTheDocument();
  });
});
