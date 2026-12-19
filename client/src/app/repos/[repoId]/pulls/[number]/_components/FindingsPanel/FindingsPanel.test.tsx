import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import type { FindingRecord } from "@devdigest/shared";
import { mockApi } from "@/test/render";
import evalMessages from "../../../../../../../../messages/en/eval.json";
import messages from "../../../../../../../../messages/en/prReview.json";

// One shared mutate so assertions see the calls made by the component.
const { mutate } = vi.hoisted(() => ({ mutate: vi.fn() }));
vi.mock("@/lib/hooks/reviews", () => ({
  useFindingAction: () => ({ mutate, isPending: false }),
}));

import { FindingsPanel } from "./FindingsPanel";

beforeEach(() => {
  mutate.mockClear();
  // The cards read the PR's eval cases; none exist unless a test stubs otherwise.
  mockApi({ "GET /pulls/pr1/eval-cases": () => ({ body: { cases: [] } }) });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const make = (
  id: string,
  severity: FindingRecord["severity"],
  title: string,
  confidence = 0.95,
): FindingRecord => ({
  id,
  severity,
  category: "security",
  title,
  file: "src/config.ts",
  start_line: 11,
  end_line: 11,
  rationale: "A secret is committed.",
  suggestion: null,
  confidence,
  kind: "finding",
  trifecta_components: null,
  evidence: null,
  review_id: "r1",
  accepted_at: null,
  dismissed_at: null,
});

const FINDINGS: FindingRecord[] = [make("f1", "CRITICAL", "Hardcoded secret")];

// 2 CRITICAL (one low-confidence) · 2 WARNING · 0 SUGGESTION
const MIXED: FindingRecord[] = [
  make("c1", "CRITICAL", "Hardcoded secret"),
  make("c2", "CRITICAL", "Maybe SQL injection", 0.4),
  make("w1", "WARNING", "Missing null check"),
  make("w2", "WARNING", "Unbounded retry"),
];

function renderWithIntl(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrap = (node: React.ReactElement) => (
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale="en" messages={{ prReview: messages, eval: evalMessages }}>
        {node}
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
  const r = render(wrap(ui));
  return { ...r, rerender: (next: React.ReactElement) => r.rerender(wrap(next)) };
}

const counters = () => screen.getByRole("group", { name: "Filter findings by severity" });
const level = (name: "CRITICAL" | "WARNING" | "SUGGESTION") =>
  within(counters()).getByRole("button", { name: new RegExp(`${name}$`) });
const cardTitles = () =>
  ["Hardcoded secret", "Maybe SQL injection", "Missing null check", "Unbounded retry"].filter(
    (t) => screen.queryByText(t) !== null,
  );

describe("FindingsPanel (smoke)", () => {
  it("renders the toolbar + a finding card", () => {
    renderWithIntl(<FindingsPanel findings={FINDINGS} prId="pr1" />);
    expect(screen.getByText("Hide low confidence")).toBeInTheDocument();
    expect(screen.getByText("Hardcoded secret")).toBeInTheDocument();
  });

  it("shows the empty state when nothing matches", () => {
    renderWithIntl(<FindingsPanel findings={[]} prId="pr1" />);
    expect(screen.getByText("No findings match")).toBeInTheDocument();
  });
});

describe("FindingsPanel severity counters", () => {
  it("shows a count per level, including 0, with labels from messages", () => {
    renderWithIntl(<FindingsPanel findings={MIXED} prId="pr1" />);
    expect(level("CRITICAL")).toHaveAccessibleName("2 CRITICAL");
    expect(level("WARNING")).toHaveAccessibleName("2 WARNING");
    expect(level("SUGGESTION")).toHaveAccessibleName("0 SUGGESTION");
    expect(within(counters()).queryAllByRole("button", { pressed: true })).toHaveLength(0);
  });

  it("filters to a level on click and restores the full list on a second click", () => {
    renderWithIntl(<FindingsPanel findings={MIXED} prId="pr1" />);
    fireEvent.click(level("WARNING"));
    expect(cardTitles()).toEqual(["Missing null check", "Unbounded retry"]);
    expect(level("WARNING")).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(level("WARNING"));
    expect(cardTitles()).toHaveLength(4);
    expect(within(counters()).queryAllByRole("button", { pressed: true })).toHaveLength(0);
  });

  it("moves the highlight to another level: exactly one active, in its SEV color, others dimmed", () => {
    renderWithIntl(<FindingsPanel findings={MIXED} prId="pr1" />);
    fireEvent.click(level("WARNING"));
    fireEvent.click(level("CRITICAL"));

    const pressed = within(counters()).getAllByRole("button", { pressed: true });
    expect(pressed).toEqual([level("CRITICAL")]);
    expect(level("CRITICAL").getAttribute("style")).toContain("var(--crit)");
    expect(level("CRITICAL").style.opacity).toBe("1");
    // The previously active level loses its colored border (regression: shorthand/longhand mix).
    expect(level("WARNING").style.borderColor).toBe("transparent");
    expect(level("WARNING").style.opacity).toBe("0.5");
    expect(level("SUGGESTION").style.opacity).toBe("0.5");
    expect(cardTitles()).toEqual(["Hardcoded secret", "Maybe SQL injection"]);
  });

  it("works together with Hide low confidence (counts and list)", () => {
    renderWithIntl(<FindingsPanel findings={MIXED} prId="pr1" />);
    fireEvent.click(level("CRITICAL"));
    fireEvent.click(screen.getByRole("switch"));

    expect(level("CRITICAL")).toHaveAccessibleName("1 CRITICAL");
    expect(cardTitles()).toEqual(["Hardcoded secret"]);
  });

  it("shows the existing empty state when the level has no findings", () => {
    renderWithIntl(<FindingsPanel findings={MIXED} prId="pr1" />);
    fireEvent.click(level("SUGGESTION"));
    expect(screen.getByText("No findings match")).toBeInTheDocument();
    expect(cardTitles()).toHaveLength(0);
  });

  it("expands the first card of the new list after a filter change", () => {
    renderWithIntl(<FindingsPanel findings={MIXED} prId="pr1" />);
    // Only the first card is expanded, so its rationale is the only one shown.
    expect(screen.getAllByText("A secret is committed.")).toHaveLength(1);
    fireEvent.click(level("WARNING"));
    expect(screen.getAllByText("A secret is committed.")).toHaveLength(1);
  });

  it("keyboard actions target the filtered list", () => {
    renderWithIntl(<FindingsPanel findings={MIXED} prId="pr1" />);
    fireEvent.click(level("WARNING"));
    fireEvent.keyDown(window, { key: "a" });
    expect(mutate).toHaveBeenCalledWith({ findingId: "w1", action: "accept", prId: "pr1" });
  });

  it("stays in sync after accept/dismiss refetch without a reload", () => {
    const { rerender } = renderWithIntl(<FindingsPanel findings={MIXED} prId="pr1" />);
    fireEvent.click(level("WARNING"));

    // What the refetch after accept/dismiss delivers: same findings, new timestamps.
    const refetched = MIXED.map((f) =>
      f.id === "w1" ? { ...f, dismissed_at: "2026-11-21T10:00:00Z" } : f.id === "c1" ? { ...f, accepted_at: "2026-11-21T10:00:00Z" } : f,
    );
    rerender(<FindingsPanel findings={refetched} prId="pr1" />);

    expect(level("CRITICAL")).toHaveAccessibleName("2 CRITICAL");
    expect(level("WARNING")).toHaveAccessibleName("2 WARNING");
    expect(level("WARNING")).toHaveAttribute("aria-pressed", "true");
    expect(cardTitles()).toEqual(["Missing null check", "Unbounded retry"]);

    // A finding leaving the run (e.g. re-run replaced it) is reflected immediately.
    rerender(<FindingsPanel findings={refetched.filter((f) => f.id !== "w2")} prId="pr1" />);
    expect(level("WARNING")).toHaveAccessibleName("1 WARNING");
    expect(cardTitles()).toEqual(["Missing null check"]);
  });
});

const DECIDED_AT = "2026-12-17T10:00:00Z";
const PREVIEW_BODY = {
  finding_id: "d1",
  agent: { id: "ag1", name: "agent-1" },
  name: "Hardcoded secret",
  kind: "must_find",
  state: "confirmed",
  expectation: { file: "src/config.ts", start_line: 11, end_line: 11, severity: "CRITICAL", category: "security", title: "Hardcoded secret" },
  pr: { number: 7, title: "PR title", author: "ann", body: null },
  diff: "diff --git a/src/config.ts b/src/config.ts\n--- a/src/config.ts\n+++ b/src/config.ts\n@@ -1 +1 @@\n+x",
  diff_source: "clone",
  warnings: [],
};
const DECIDED_LIST: FindingRecord[] = [
  { ...make("d1", "CRITICAL", "Hardcoded secret"), accepted_at: DECIDED_AT },
  make("d2", "WARNING", "Missing null check"),
];
/** The button is replaced when the cases arrive, so wait for the enabled one and take it afresh. */
const enabledAction = async () => {
  await waitFor(() => expect(screen.getByRole("button", { name: "Turn into eval case" })).toBeEnabled());
  return screen.getByRole("button", { name: "Turn into eval case" });
};
const focusedCards = () =>
  Array.from(document.querySelectorAll<HTMLElement>("[data-finding-id]"))
    .filter((el) => el.style.boxShadow !== "none")
    .map((el) => el.dataset.findingId);

describe("FindingsPanel eval action", () => {
  beforeEach(() => {
    mockApi({
      "GET /pulls/pr1/eval-cases": () => ({ body: { cases: [] } }),
      "GET /findings/d1/eval-case": () => ({ body: PREVIEW_BODY }),
    });
  });

  it("AC-01: an accepted finding offers the action in the card's action row", async () => {
    renderWithIntl(<FindingsPanel findings={DECIDED_LIST} prId="pr1" agentExists />);
    const button = await enabledAction();
    // The undecided second card is collapsed, so only the first card shows an action row.
    expect(button.parentElement).toContainElement(screen.getByRole("button", { name: "Accept" }));
  });

  it("AC-02: without an existing agent the card gives the reason as text", async () => {
    renderWithIntl(<FindingsPanel findings={DECIDED_LIST} prId="pr1" agentExists={false} />);
    expect(
      await screen.findByText("The agent that produced this finding no longer exists, so no eval case can be made."),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "Turn into eval case" })).toBeDisabled();
  });

  it("AC-93: a, d, j and k do nothing while a dialog is open, also with the focus on the page body", async () => {
    renderWithIntl(<FindingsPanel findings={DECIDED_LIST} prId="pr1" agentExists />);
    const button = await enabledAction();
    expect(focusedCards()).toEqual(["d1"]);
    fireEvent.click(button);
    await screen.findByRole("dialog");
    (document.activeElement as HTMLElement | null)?.blur();
    expect(document.activeElement).toBe(document.body);

    for (const key of ["a", "d", "j", "k"]) {
      fireEvent.keyDown(document.body, { key });
      fireEvent.keyDown(window, { key });
    }
    expect(mutate).not.toHaveBeenCalled();
    expect(focusedCards()).toEqual(["d1"]);

    // Closed again: the shortcuts work as before.
    fireEvent.keyDown(document.body, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    fireEvent.keyDown(window, { key: "d" });
    expect(mutate).toHaveBeenCalledWith({ findingId: "d1", action: "dismiss", prId: "pr1" });
  });

  it("AC-01: using the action does not collapse the card", async () => {
    renderWithIntl(<FindingsPanel findings={DECIDED_LIST} prId="pr1" agentExists />);
    const button = await enabledAction();
    fireEvent.click(button);
    await screen.findByRole("dialog");
    expect(screen.getAllByText("A secret is committed.")).not.toHaveLength(0);
    expect(screen.getByRole("button", { name: "Accept" })).toBeInTheDocument();
  });
});
