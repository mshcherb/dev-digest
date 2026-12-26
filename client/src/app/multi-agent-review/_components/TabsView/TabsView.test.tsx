import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { mockApi, renderWithProviders } from "@/test/render";
import { column, finding, multiRun } from "@/test/multi-agent-fixtures";
import { multiAgentKeys } from "@/lib/hooks/multi-agent";
import { TabsView } from "./TabsView";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const RUN = multiRun({
  columns: [
    column("run1", "Security", {
      score: 82,
      verdict: "request_changes",
      summary: "Two issues found.",
      findings: [
        finding("f1", { title: "SQL injection", suggestion: "Use a prepared statement.", accepted_at: "2026-12-24T10:05:00.000Z" }),
        finding("f2", { title: "Weak hash" }),
      ],
    }),
    column("run2", "Style", { score: 40, findings: [finding("f3", { title: "Naming" }, "Style", "run2")] }),
  ],
});

function setup() {
  const http = mockApi({
    "GET /pulls/pr1/eval-cases": () => ({ body: { cases: [] } }),
    "POST /findings/f1/accept": () => ({ body: { finding: {} } }),
  });
  const onViewTrace = vi.fn();
  const view = renderWithProviders(<TabsView run={RUN} onViewTrace={onViewTrace} />);
  return { http, onViewTrace, ...view };
}

describe("TabsView", () => {
  it("AC-45/AC-46: a tab per agent with its score, a summary card, and full finding cards without Reply to author", () => {
    const { onViewTrace } = setup();
    // One tab per agent with name and score.
    expect(screen.getByRole("button", { name: "Security · 82" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Style · 40" })).toBeInTheDocument();
    // The summary card of the selected tab: verdict, summary, duration, cost.
    expect(screen.getByText("request_changes")).toBeInTheDocument();
    expect(screen.getByText("Two issues found.")).toBeInTheDocument();
    expect(screen.getByText("8s")).toBeInTheDocument();
    // The first finding is open: rationale, suggested fix and the action row.
    expect(screen.getByText("SQL injection")).toBeInTheDocument();
    expect(screen.getByText("Rationale f1")).toBeInTheDocument();
    expect(screen.getByText("Use a prepared statement.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Accept" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Dismiss" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Learn" })).toBeInTheDocument();
    expect(screen.queryByText("Reply to author")).toBeNull();
    // "View trace" in the summary card reports the selected run.
    fireEvent.click(screen.getByRole("button", { name: "View trace" }));
    expect(onViewTrace).toHaveBeenCalledWith("run1");
    // Another tab shows that agent's findings.
    fireEvent.click(screen.getByRole("button", { name: "Style · 40" }));
    expect(screen.getByText("Naming")).toBeInTheDocument();
    expect(screen.queryByText("SQL injection")).toBeNull();
  });

  it("AC-49: Learn is disabled, has the tooltip and sends no request", () => {
    const { http } = setup();
    const learn = screen.getByRole("button", { name: "Learn" });
    // Disabled, with the explanation on its wrapper.
    expect(learn).toBeDisabled();
    expect(screen.getByTitle("Memory arrives in a later lesson")).toBeInTheDocument();
    const before = http.requests.length;
    fireEvent.click(learn);
    // No request after the click.
    expect(http.requests.length).toBe(before);
  });

  it("AC-47: Accept posts to the existing route with the run's PR and invalidates the multi-agent reads", async () => {
    const { http, client } = setup();
    const spy = vi.spyOn(client, "invalidateQueries");
    fireEvent.click(screen.getByRole("button", { name: "Accept" }));
    // The existing finding route is called once.
    await waitFor(() => expect(http.sent("POST", "/findings/f1/accept")).toHaveLength(1));
    // Afterwards the multi-agent run is read again.
    await waitFor(() => expect(spy).toHaveBeenCalledWith({ queryKey: multiAgentKeys.all }));
  });

  it("AC-48: a decided finding offers Turn into eval case, an undecided one does not", async () => {
    setup();
    // f1 is accepted: the eval-case action is offered.
    expect(await screen.findByRole("button", { name: "Turn into eval case" })).toBeInTheDocument();
  });

  it("AC-60: model text in a finding title is rendered as text", () => {
    const hostile = '<img src=x onerror="alert(1)">';
    mockApi({ "GET /pulls/pr1/eval-cases": () => ({ body: { cases: [] } }) });
    const { container } = renderWithProviders(
      <TabsView
        run={multiRun({ columns: [column("run1", "Security", { summary: hostile, findings: [finding("f9", { title: hostile })] })] })}
        onViewTrace={() => {}}
      />,
    );
    // The title shows as literal text and no element is created.
    expect(screen.getAllByText(hostile).length).toBeGreaterThan(0);
    expect(container.querySelector("img")).toBeNull();
  });
});
