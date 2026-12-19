import { describe, it, expect, afterEach, vi } from "vitest";
import React from "react";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { AgentEvalComparison, AgentEvalDelta } from "@devdigest/shared";
import { mockApi, renderWithProviders } from "@/test/render";
import { runSummary, METRICS } from "@/test/eval-run-fixture";
import { CompareDialog } from "./CompareDialog";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const ROUTE = "GET /eval-runs/compare";
const d = (o: number | null, n: number | null, delta: number | null, reason: AgentEvalDelta["reason"] = null): AgentEvalDelta => ({
  old: o,
  new: n,
  delta,
  reason,
});

function comparison(over: Partial<AgentEvalComparison> = {}): AgentEvalComparison {
  return {
    old: runSummary({ id: "old1", agent_version: 6, fingerprint: "aaaaaaaa11", case_count: 3, started_at: "2026-12-17T10:00:00.000Z" }),
    new: runSummary({
      id: "new1",
      agent_version: 7,
      fingerprint: "bbbbbbbb22",
      case_count: 2,
      cost_usd: 0.5,
      started_at: "2026-12-17T11:00:00.000Z",
      metrics: { ...METRICS, recall: 0.9, precision: 0.8, grounding: 0.7, passed: 2, total: 2 },
    }),
    shared_cases: 2,
    shared: {
      recall: d(0.8, 0.9, 0.1),
      precision: d(0.5, 0.8, 0.3),
      grounding: d(0.9, 0.7, -0.2),
      passed: d(1, 2, 1),
      cost_usd: d(0.2, 0.5, 0.3),
    },
    warnings: [],
    same_configuration: false,
    config: {
      provider: { old: "openai", new: "openai", changed: false },
      model: { old: "model-x", new: "model-y", changed: true },
      strategy: { old: "single-pass", new: "single-pass", changed: false },
      skills: [{ id: "s1", name: "Security", change: "text_changed" }],
    },
    prompt_diff: [
      { kind: "same", text: "You review code." },
      { kind: "removed", text: "Be brief." },
      { kind: "added", text: "Be thorough." },
    ],
    promote: {
      old: { available: true, reason: null, agent_version: 7, skills_not_restored: [] },
      new: { available: false, reason: "already_current", agent_version: 7, skills_not_restored: [] },
    },
    ...over,
  };
}

function open(body: AgentEvalComparison | { status: number; body: unknown }) {
  const reply = "old" in body ? { status: 200, body } : body;
  const api = mockApi({ [ROUTE]: () => reply });
  const onClose = vi.fn();
  renderWithProviders(<CompareDialog oldId="old1" newId="new1" onClose={onClose} />);
  return { api, onClose };
}

const row = (metric: string) => within(document.querySelector(`tr[data-metric="${metric}"]`) as HTMLElement);

describe("CompareDialog", () => {
  it("AC-74: shows a loading state, then the comparison; asks for the two ids", async () => {
    // The request carries old and new; until it answers, a loading text stands in.
    const { api } = open(comparison());
    expect(screen.getByText("Loading…")).toBeInTheDocument();
    expect(await screen.findByRole("table", { name: "On shared cases" })).toBeInTheDocument();
    const url = (fetch as unknown as { mock: { calls: [string][] } }).mock.calls[0]![0];
    expect(new URL(url).searchParams.get("old")).toBe("old1");
    expect(new URL(url).searchParams.get("new")).toBe("new1");
    expect(api.requests).toHaveLength(1);
  });

  it("AC-74: an error shows our own text and Retry reads again", async () => {
    // The server text never reaches the screen; Retry repeats the request.
    let calls = 0;
    mockApi({
      [ROUTE]: () => {
        calls += 1;
        return calls === 1
          ? { status: 422, body: { error: { code: "eval_run_not_comparable", message: "SERVER TEXT sk-secret" } } }
          : { status: 200, body: comparison() };
      },
    });
    renderWithProviders(<CompareDialog oldId="old1" newId="new1" onClose={vi.fn()} />);
    expect(await screen.findByText("Only two different finished runs of the same agent can be compared.", {}, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.queryByText(/SERVER TEXT/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByRole("table", { name: "On shared cases" })).toBeInTheDocument();
    expect(calls).toBe(2);
  });

  it("AC-57: the shared block shows old, new and the change; each run's own totals are labelled apart", async () => {
    // Deltas in points, count and dollars on the shared cases; totals of each run in its own block.
    open(comparison());
    await screen.findByRole("table", { name: "On shared cases" });
    expect(row("recall").getByText("80%")).toBeInTheDocument();
    expect(row("recall").getByText("90%")).toBeInTheDocument();
    expect(row("recall").getByText("+10 pts")).toBeInTheDocument();
    expect(row("grounding").getByText("−20 pts")).toBeInTheDocument();
    expect(row("passed").getByText("+1")).toBeInTheDocument();
    expect(row("cost").getByText("+$0.300")).toBeInTheDocument();
    expect(screen.getByText("Compared on 2 shared cases (old 3, new 2)")).toBeInTheDocument();
    const oldBlock = within(screen.getByRole("region", { name: "Old run" }));
    const newBlock = within(screen.getByRole("region", { name: "New run" }));
    expect(oldBlock.getByText(/v6 · aaaaaaaa/)).toBeInTheDocument();
    expect(oldBlock.getByText("3")).toBeInTheDocument();
    expect(newBlock.getByText(/v7 · bbbbbbbb/)).toBeInTheDocument();
    expect(newBlock.getByText("80%")).toBeInTheDocument();
    expect(newBlock.getByText("$0.500")).toBeInTheDocument();
  });

  it("AC-58: each cause gets a warning of its own, beside the shared-case line", async () => {
    // Dataset change, errors in the old run, errors in the new run: one named warning each.
    open(comparison({ warnings: ["dataset_differs", "old_has_errors", "new_has_errors"] }));
    const list = within(await screen.findByRole("list", { name: "Warnings" }));
    expect(list.getByText(/The runs used different datasets/)).toBeInTheDocument();
    expect(list.getByText(/The old run has cases that ended in an error/)).toBeInTheDocument();
    expect(list.getByText(/The new run has cases that ended in an error/)).toBeInTheDocument();
    expect(list.getAllByText(/Warning:/)).toHaveLength(3);
    expect(screen.getByText("Compared on 2 shared cases (old 3, new 2)")).toBeInTheDocument();
  });

  it("AC-59: with no shared case there are no deltas, the reason and next step show, the configuration still does", async () => {
    // No table, no "+x pts"; the model change and the prompt diff stay.
    open(
      comparison({
        shared_cases: 0,
        warnings: ["dataset_differs", "no_shared_cases"],
        shared: {
          recall: d(null, null, null, "no_shared_cases"),
          precision: d(null, null, null, "no_shared_cases"),
          grounding: d(null, null, null, "no_shared_cases"),
          passed: d(null, null, null, "no_shared_cases"),
          cost_usd: d(null, null, null, "no_shared_cases"),
        },
      }),
    );
    expect(await screen.findByText("The runs share no case, so there is nothing to compare.")).toBeInTheDocument();
    expect(screen.getByText("Run both on the same confirmed cases, then compare again.")).toBeInTheDocument();
    expect(screen.queryByRole("table", { name: "On shared cases" })).toBeNull();
    expect(screen.queryByText(/pts/)).toBeNull();
    expect(screen.getByText("Model: model-x → model-y")).toBeInTheDocument();
    expect(screen.getByText("Be thorough.")).toBeInTheDocument();
  });

  it("AC-60: a null metric shows n/a and no delta with its reason", async () => {
    // Precision is null on one side: "n/a" values and change, no "pts".
    open(comparison({ shared: { ...comparison().shared, precision: d(null, 0.8, null, "metric_null") } }));
    await screen.findByRole("table", { name: "On shared cases" });
    const p = row("precision");
    expect(p.getAllByText("n/a")).toHaveLength(2);
    expect(p.getByText("80%")).toBeInTheDocument();
    expect(p.getByText("A metric is n/a in at least one of the runs.")).toBeInTheDocument();
    expect(p.queryByText(/pts/)).toBeNull();
  });

  it("AC-60: an unknown case cost gives no delta and shows the known sums as lower bounds", async () => {
    // The sums are partial: "≥ $x", never presented as the full cost.
    open(comparison({ shared: { ...comparison().shared, cost_usd: d(0.2, 0.5, null, "cost_unknown") } }));
    await screen.findByRole("table", { name: "On shared cases" });
    const c = row("cost");
    expect(c.getByText("≥ $0.200")).toBeInTheDocument();
    expect(c.getByText("≥ $0.500")).toBeInTheDocument();
    expect(c.getByText("The cost of a shared case is unknown, so the totals are lower bounds.")).toBeInTheDocument();
    expect(c.queryByText(/\+\$|−\$/)).toBeNull();
  });

  it("AC-61: changes of model and skill are listed and the prompt diff has signs", async () => {
    // Unchanged provider and strategy are not listed.
    open(comparison());
    await screen.findByRole("table", { name: "On shared cases" });
    expect(screen.getByText("Model: model-x → model-y")).toBeInTheDocument();
    expect(screen.getByText("Skill Security: text changed")).toBeInTheDocument();
    expect(screen.queryByText(/Provider:/)).toBeNull();
    const diff = within(screen.getByRole("list", { name: "System prompt" }));
    expect(diff.getByText("Be brief.").closest("li")).toHaveTextContent("−Removed line:Be brief.");
    expect(diff.getByText("Be thorough.").closest("li")).toHaveTextContent("+Added line:Be thorough.");
  });

  it("AC-61: a skill name is plain text, not markup", async () => {
    // A hostile name creates no element.
    open(comparison({ config: { ...comparison().config, skills: [{ id: "s1", name: "<img src=x onerror=alert(1)>", change: "added" }] } }));
    await screen.findByRole("table", { name: "On shared cases" });
    expect(document.querySelector("img")).toBeNull();
    expect(screen.getByText(/<img src=x onerror=alert\(1\)>: added/)).toBeInTheDocument();
  });

  it("AC-62: the same fingerprint says 'Same configuration' and names model noise", async () => {
    // And lists no changes.
    open(
      comparison({
        same_configuration: true,
        config: { provider: { old: "o", new: "o", changed: false }, model: { old: "m", new: "m", changed: false }, strategy: { old: "s", new: "s", changed: false }, skills: [] },
        prompt_diff: [{ kind: "same", text: "x" }],
      }),
    );
    expect(await screen.findByText("Same configuration")).toBeInTheDocument();
    expect(screen.getByText("Differences on the shared cases are most likely model noise.")).toBeInTheDocument();
    expect(screen.queryByText(/Model:/)).toBeNull();
  });

  it("AC-62: when only the prompt changed the list names the prompt, not 'cannot name'", async () => {
    // Provider, model, strategy and skills are equal; the prompt diff has a changed line.
    open(
      comparison({
        same_configuration: false,
        config: { provider: { old: "o", new: "o", changed: false }, model: { old: "m", new: "m", changed: false }, strategy: { old: "s", new: "s", changed: false }, skills: [] },
      }),
    );
    expect(await screen.findByText(/System prompt: changed/)).toBeInTheDocument();
    expect(screen.queryByText(/cannot name/)).toBeNull();
  });

  it("AC-62: when nothing at all can be named the fallback stays", async () => {
    open(
      comparison({
        same_configuration: false,
        config: { provider: { old: "o", new: "o", changed: false }, model: { old: "m", new: "m", changed: false }, strategy: { old: "s", new: "s", changed: false }, skills: [] },
        prompt_diff: [{ kind: "same", text: "x" }],
      }),
    );
    expect(await screen.findByText(/cannot name/)).toBeInTheDocument();
  });

  it("AC-62: a different configuration does not claim 'Same configuration'", async () => {
    open(comparison());
    await screen.findByRole("table", { name: "On shared cases" });
    expect(screen.queryByText("Same configuration")).toBeNull();
    expect(screen.queryByText(/model noise/)).toBeNull();
  });

  it("AC-93: Escape and the Close button close the dialog; focus starts inside it", async () => {
    // Escape is sent to the body, as the focus trap listens on the document.
    const { onClose } = open(comparison());
    await screen.findByRole("table", { name: "On shared cases" });
    expect(screen.getByRole("dialog", { name: "Compare runs" }).contains(document.activeElement)).toBe(true);
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getAllByRole("button", { name: "Close" }).at(-1)!);
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("AC-94: every warning and every change is named in text", async () => {
    // Warnings start with the word, and the status of each run is text.
    open(comparison({ warnings: ["old_has_errors"] }));
    await screen.findByRole("table", { name: "On shared cases" });
    expect(screen.getByText("Warning:")).toBeInTheDocument();
    await waitFor(() => expect(screen.getAllByText("Completed").length).toBe(2));
  });

  it("AC-74: one shared case reads in the singular", async () => {
    open(comparison({ shared_cases: 1 }));
    expect(await screen.findByText("Compared on 1 shared case (old 3, new 2)")).toBeInTheDocument();
  });

  const tile = (name: string) => within(screen.getByRole("group", { name }));

  it("M5: four tiles show old → new, the signed change with an arrow, and a cost rise is red", async () => {
    // Recall +10 pts (green), grounding −20 pts (red), cost +$0.300 is a rise, so red as well.
    open(comparison());
    await screen.findByRole("table", { name: "On shared cases" });
    expect(tile("Recall").getByText("90%")).toBeInTheDocument();
    expect(tile("Recall").getByText("80% →")).toBeInTheDocument();
    expect(tile("Recall").getByText(/\+10 pts/).style.color).toBe("var(--ok)");
    expect(tile("Grounding pass rate").getByText(/−20 pts/).style.color).toBe("var(--crit)");
    expect(tile("Cost").getByText(/\+\$0\.300/)).toHaveTextContent("↑");
    expect(tile("Cost").getByText(/\+\$0\.300/).style.color).toBe("var(--crit)");
  });

  it("M5: an n/a change keeps n/a and its reason in the tile, and an unknown cost stays a lower bound", async () => {
    open(comparison({ shared: { ...comparison().shared, precision: d(null, 0.8, null, "metric_null"), cost_usd: d(0.2, 0.5, null, "cost_unknown") } }));
    await screen.findByRole("table", { name: "On shared cases" });
    const p = tile("Precision");
    expect(p.getByText("n/a")).toBeInTheDocument();
    expect(p.getByText("A metric is n/a in at least one of the runs.")).toBeInTheDocument();
    expect(p.queryByText(/pts/)).toBeNull();
    const c = tile("Cost");
    expect(c.getByText("≥ $0.500")).toBeInTheDocument();
    expect(c.getByText("The cost of a shared case is unknown, so the totals are lower bounds.")).toBeInTheDocument();
    expect(c.queryByTestId("delta-arrow")).toBeNull();
  });

  it("M5: the heading names both versions and the subtitle the dataset and shared cases", async () => {
    open(comparison());
    await screen.findByRole("table", { name: "On shared cases" });
    expect(screen.getByRole("dialog", { name: "Compare runs" })).toHaveTextContent("Compare runs · v6 → v7");
    expect(screen.getByText(/^Old prompt vs new — metric deltas and prompt diff on ds [0-9a-z]+ · 2 shared cases$/)).toBeInTheDocument();
  });

  it("M6: the diff has a legend naming both versions", async () => {
    open(comparison());
    await screen.findByRole("table", { name: "On shared cases" });
    expect(screen.getByText("System prompt diff")).toBeInTheDocument();
    expect(screen.getByText(/v6 \(old\)/)).toBeInTheDocument();
    expect(screen.getByText(/v7 \(new\)/)).toBeInTheDocument();
  });

  it("M5: the footer holds Close and the primary Promote of the new run; the old run's Promote stays in its block", async () => {
    open(comparison({ promote: { old: { available: true, reason: null, agent_version: 7, skills_not_restored: [] }, new: { available: true, reason: null, agent_version: 7, skills_not_restored: [] } } }));
    await screen.findByRole("table", { name: "On shared cases" });
    const newBtn = await screen.findByRole("button", { name: "Promote v7, new run" });
    await waitFor(() => expect(newBtn).not.toHaveAttribute("aria-disabled"));
    expect(newBtn.closest("section")).toBeNull();
    const oldBtn = screen.getByRole("button", { name: "Promote v6, old run" });
    expect(oldBtn.closest("section")).toHaveAttribute("aria-label", "Old run");
    expect(within(screen.getByRole("region", { name: "New run" })).queryByRole("button")).toBeNull();
  });
});
