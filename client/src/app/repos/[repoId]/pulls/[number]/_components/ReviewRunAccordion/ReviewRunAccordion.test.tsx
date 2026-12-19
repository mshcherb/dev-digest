/* The review accordion hands the eval action its agent: the wire between `review.agent_name` and
   the card's "Turn into eval case". */
import { describe, it, expect, afterEach, vi } from "vitest";
import React from "react";
import { cleanup, screen, waitFor } from "@testing-library/react";
import type { ReviewRecord } from "@devdigest/shared";
import { mockApi, renderWithProviders } from "@/test/render";
import { ReviewRunAccordion } from "./ReviewRunAccordion";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const review = (agent_name: string | null): ReviewRecord => ({
  id: "rv1",
  pr_id: "pr1",
  agent_id: "agent-1",
  run_id: "run-1",
  agent_name,
  kind: "review",
  verdict: "comment",
  summary: "Summary",
  score: 80,
  model: "m",
  created_at: "2026-12-17T00:00:00Z",
  findings: [
    {
      id: "f1",
      review_id: "rv1",
      severity: "CRITICAL",
      category: "security",
      title: "Hardcoded secret",
      file: "src/config.ts",
      start_line: 11,
      end_line: 11,
      rationale: "A secret is committed.",
      suggestion: null,
      confidence: 0.95,
      kind: "finding",
      trifecta_components: null,
      evidence: null,
      accepted_at: "2026-12-17T10:00:00Z",
      dismissed_at: null,
    },
  ],
});

function show(agentName: string | null) {
  mockApi({ "GET /pulls/pr1/eval-cases": () => ({ body: { cases: [] } }) });
  renderWithProviders(<ReviewRunAccordion review={review(agentName)} prId="pr1" defaultOpen />);
}
const action = () => screen.getByRole("button", { name: "Turn into eval case" });

describe("ReviewRunAccordion eval action", () => {
  it("AC-01: a review with an agent offers an enabled Turn into eval case", async () => {
    show("General");
    await waitFor(() => expect(action()).toBeEnabled());
  });

  it("AC-02: a review whose agent is gone shows the reason as text and a disabled action", async () => {
    show(null);
    expect(
      await screen.findByText("The agent that produced this finding no longer exists, so no eval case can be made."),
    ).toBeVisible();
    expect(action()).toBeDisabled();
  });
});
