import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, fireEvent, within } from "@testing-library/react";
import { renderWithProviders } from "@/test/render";
import { BRIEF } from "@/test/brief-fixture";
import { ReviewFocusCard } from "./ReviewFocusCard";

afterEach(cleanup);

function card(over: Partial<React.ComponentProps<typeof ReviewFocusCard>> = {}) {
  const onOpen = vi.fn();
  renderWithProviders(<ReviewFocusCard items={BRIEF.review_focus} loading={false} onOpen={onOpen} {...over} />);
  return onOpen;
}

describe("ReviewFocusCard", () => {
  it("AC-06: the counter equals the number of items shown", () => {
    card();
    expect(screen.getByText("2 items")).toBeInTheDocument();
    expect(screen.getAllByRole("button")).toHaveLength(2);
  });

  it("AC-08: items with and without line keep stored order", () => {
    card();
    const names = screen.getAllByRole("button").map((b) => b.textContent);
    expect(names).toEqual([
      "src/payments/retry.ts:42 — key check removed",
      "README.md — no patch available",
    ]);
  });

  it("AC-74: an item without line calls onOpen(path, null); one with a line passes it", () => {
    const onOpen = card();
    fireEvent.click(screen.getByRole("button", { name: /README\.md/ }));
    expect(onOpen).toHaveBeenLastCalledWith("README.md", null);
    fireEvent.click(screen.getByRole("button", { name: /retry\.ts:42/ }));
    expect(onOpen).toHaveBeenLastCalledWith("src/payments/retry.ts", 42);
  });

  it("AC-13: an empty list shows the 'no review focus items' message and a zero counter", () => {
    card({ items: [] });
    expect(screen.getByText("No review focus items for this pull request.")).toBeInTheDocument();
    expect(screen.getByText("0 items")).toBeInTheDocument();
  });

  it("AC-21: items are native buttons", () => {
    card();
    for (const b of within(screen.getByRole("region", { name: "Review focus" })).getAllByRole("button")) {
      expect(b.tagName).toBe("BUTTON");
    }
  });

  it("NFR-07: HTML in a reason renders as text", () => {
    card({ items: [{ file: "a.ts", line: 1, reason: "<img src=x onerror=alert(1)>" }] });
    expect(screen.getByRole("button")).toHaveTextContent("<img src=x onerror=alert(1)>");
    expect(document.querySelector("img")).toBeNull();
  });
});
