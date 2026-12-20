/* One server answer, three screens: the Evals tab tiles, the agent's eval page tiles and the dashboard
   entry must print the same figures for the same run (AC-72, AC-73). They live in sibling routes that
   cannot import each other, so the check sits here, where imports are free. */
import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { cleanup, screen, within } from "@testing-library/react";
import type { Agent } from "@devdigest/shared";
import { mockApi, renderWithProviders } from "@/test/render";
import { METRICS, runSummary } from "@/test/eval-run-fixture";

vi.mock("@/components/app-shell", () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: () => {}, push: () => {} }),
  useSearchParams: () => new URLSearchParams("tab=evals"),
}));

import { EvalsTab } from "@/app/agents/_components/AgentEditor/_components/EvalsTab";
import { EvalDashboard } from "@/app/eval/_components/EvalDashboard";
import { AgentEvals } from "@/app/eval/[agentId]/_components/AgentEvals";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const AGENT: Agent = {
  id: "ag1",
  name: "Security Reviewer",
  description: "d",
  provider: "openai",
  model: "gpt-4.1",
  system_prompt: "p",
  output_schema: null,
  strategy: "single-pass",
  ci_fail_on: "critical",
  repo_intel: true,
  enabled: true,
  version: 1,
};

const RUN_CASES = [
  { name: "typical", metrics: { ...METRICS, recall: 0.8, precision: 0.5, grounding: 0.75, dropped: 3, passed: 4, total: 5 } },
  { name: "unknown ratios", metrics: { ...METRICS, recall: null, precision: null, grounding: null, dropped: 0, passed: 0, total: 2 } },
  { name: "a rounded third", metrics: { ...METRICS, recall: 1 / 3, precision: 2 / 3, grounding: 1, dropped: 1, passed: 1, total: 3 } },
];

describe("the same run on three screens", () => {
  for (const { name, metrics } of RUN_CASES) {
    it(`AC-72: ${name}: the dashboard entry, the eval page tiles and the Evals tab tiles show the same metrics`, async () => {
      const latest = runSummary({ id: "r1", agent_id: "ag1", metrics });
      mockApi({
        "GET /agents/ag1": () => ({ body: AGENT }),
        "GET /agents/ag1/eval-runs": () => ({ body: { runs: [latest], usable: [latest], newer_full: null } }),
        "GET /agents/ag1/eval-cases": () => ({ body: { cases: [], confirmed: 0, passing: 0 } }),
        "GET /eval-dashboard": () => ({
          body: {
            agents: [{ id: "ag1", name: "Security Reviewer", provider: "openai", model: "gpt-4.1", latest, newer_full: null }],
            runs: [latest],
          },
        }),
      });
      const tilesOf = async () => {
        await screen.findByRole("group", { name: "Recall" });
        return ["Recall", "Precision", "Grounding pass rate"].map((label) =>
          // The change line belongs to the page only; label, value and note are the metric.
          Array.from(screen.getByRole("group", { name: label }).children)
            .map((c) => c.textContent!)
            .filter((c) => !/^(No change shown|[+−]?\d+ pts)/.test(c))
            .join("|"),
        );
      };
      const metric = (text: string | null) => text!.split("|")[1]!;

      renderWithProviders(<EvalsTab agent={AGENT} />);
      const tab = await tilesOf();
      const tabPassed = screen.getByRole("group", { name: "Passed" }).textContent!.replace("Passed", "");
      cleanup();

      renderWithProviders(<AgentEvals agentId="ag1" />);
      const page = await tilesOf();
      cleanup();
      expect(page).toEqual(tab);

      renderWithProviders(<EvalDashboard />);
      const link = await screen.findByRole("link", { name: /Security Reviewer/ });
      const [recall, precision, grounding] = tab;
      expect(link).toHaveTextContent(`Recall ${metric(recall!)}`);
      expect(link).toHaveTextContent(`Precision ${metric(precision!)}`);
      expect(link).toHaveTextContent(`Grounding pass rate ${metric(grounding!)}`);
      expect(link).toHaveTextContent(`Passed ${tabPassed}`);
    });
  }
});
