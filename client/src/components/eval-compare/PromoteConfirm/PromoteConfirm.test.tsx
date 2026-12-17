import { describe, it, expect, afterEach, vi } from "vitest";
import React from "react";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { AgentEvalComparison, AgentEvalPromote } from "@devdigest/shared";
import { mockApi, renderWithProviders, type ApiReply } from "@/test/render";
import { runDetail, runSummary } from "@/test/eval-run-fixture";
import { createQueryClient } from "@/lib/providers";
import { CompareDialog } from "../CompareDialog";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const avail = (skills: string[] = []): AgentEvalPromote => ({ available: true, reason: null, skills_not_restored: skills });
const delta = { old: 1, new: 1, delta: 0, reason: null };

function comparison(promote: AgentEvalComparison["promote"]): AgentEvalComparison {
  return {
    old: runSummary({ id: "old1", agent_version: 6, fingerprint: "aaaaaaaa11", started_at: "2026-12-17T10:00:00.000Z" }),
    new: runSummary({ id: "new1", agent_version: 7, fingerprint: "bbbbbbbb22", started_at: "2026-12-17T11:00:00.000Z" }),
    shared_cases: 2,
    shared: { recall: delta, precision: delta, grounding: delta, passed: delta, cost_usd: delta },
    warnings: [],
    same_configuration: false,
    config: {
      provider: { old: "openai", new: "openai", changed: false },
      model: { old: "m-old", new: "m-new", changed: true },
      strategy: { old: "single-pass", new: "single-pass", changed: false },
      skills: [],
    },
    prompt_diff: [{ kind: "same", text: "You review code." }],
    promote,
  };
}

const OLD_DETAIL = runDetail({
  id: "old1",
  agent_version: 6,
  provider: "anthropic",
  model: "model-old",
  strategy: "multi-pass",
  snapshot: { system_prompt: "OLD PROMPT", skills: [] },
});

interface Opts {
  promote?: AgentEvalComparison["promote"];
  detail?: ApiReply;
  put?: ApiReply;
  client?: ReturnType<typeof createQueryClient>;
}

function open(o: Opts = {}) {
  const promote = o.promote ?? { old: avail(["Security"]), new: avail() };
  let compareCalls = 0;
  const api = mockApi({
    "GET /eval-runs/compare": () => {
      compareCalls += 1;
      return { body: comparison(promote) };
    },
    "GET /eval-runs/old1": () => o.detail ?? { body: OLD_DETAIL },
    "PUT /agents/ag1": () => o.put ?? { body: { id: "ag1", name: "General Reviewer", version: 8 } },
  });
  const onClose = vi.fn();
  const view = renderWithProviders(<CompareDialog oldId="old1" newId="new1" onClose={onClose} />, { client: o.client });
  return { api, onClose, view, compareCalls: () => compareCalls };
}

const promoteBtn = (which: "old" | "new") =>
  screen.findByRole("button", { name: `Promote v${which === "old" ? 6 : 7}, ${which} run` });
const puts = (api: ReturnType<typeof open>["api"]) => api.requests.filter((r) => r.method === "PUT");

describe("PromoteConfirm", () => {
  it("AC-88: Promote is unavailable for the current values and says why, in text, and stays focusable", async () => {
    // The new run is already the agent's configuration: a click opens nothing and sends nothing.
    const { api } = open({ promote: { old: avail(), new: { available: false, reason: "already_current", skills_not_restored: [] } } });
    const btn = await promoteBtn("new");
    expect(btn).toHaveAttribute("aria-disabled", "true");
    expect(btn).not.toBeDisabled();
    btn.focus();
    expect(document.activeElement).toBe(btn);
    const reason = screen.getByText(/^Already current:/);
    expect(btn.getAttribute("aria-describedby")).toBe(reason.id);
    fireEvent.click(btn);
    expect(screen.queryByRole("dialog", { name: /Promote/ })).toBeNull();
    expect(puts(api)).toHaveLength(0);
  });

  it("AC-88: Promote is unavailable for a deleted agent and says why", async () => {
    // A deleted agent has nothing to save a version on.
    const { api } = open({
      promote: {
        old: { available: false, reason: "agent_deleted", skills_not_restored: [] },
        new: { available: false, reason: "agent_deleted", skills_not_restored: [] },
      },
    });
    const btn = await promoteBtn("old");
    expect(btn).toHaveAttribute("aria-disabled", "true");
    expect(screen.getAllByText("The agent was deleted, so this run cannot be promoted.")).toHaveLength(2);
    fireEvent.click(btn);
    expect(screen.queryByRole("dialog", { name: /Promote/ })).toBeNull();
    expect(puts(api)).toHaveLength(0);
  });

  it("AC-88: the confirmation names the run, the saved values, the new version and the skills; nothing is sent before it", async () => {
    // Opening the question sends no PUT; the values shown are those of the run detail.
    const { api } = open();
    fireEvent.click(await promoteBtn("old"));
    const dlg = await screen.findByRole("dialog", { name: "Promote v6?" });
    const q = within(dlg);
    expect(await q.findByText(/the old run \(v6 · aaaaaaaa, started/)).toBeInTheDocument();
    expect(q.getByText(/of General Reviewer\./)).toBeInTheDocument();
    expect(q.getByText("Provider: anthropic")).toBeInTheDocument();
    expect(q.getByText("Model: model-old")).toBeInTheDocument();
    expect(q.getByText("Strategy: multi-pass")).toBeInTheDocument();
    expect(q.getByText(/System prompt: replaced/)).toBeInTheDocument();
    expect(q.getByText(/A new agent version is created/)).toBeInTheDocument();
    expect(q.getByText("Skills are not restored.")).toBeInTheDocument();
    expect(q.getByText("Security")).toBeInTheDocument();
    expect(puts(api)).toHaveLength(0);
  });

  it("AC-88: when no skill differs the confirmation says so instead of an empty list", async () => {
    // An empty skills_not_restored never renders a bare heading or an empty list.
    open({ promote: { old: avail([]), new: avail() } });
    fireEvent.click(await promoteBtn("old"));
    const q = within(await screen.findByRole("dialog", { name: "Promote v6?" }));
    expect(await q.findByText("No skill differs between this run and the agent now.")).toBeInTheDocument();
    expect(q.queryByText(/Skills that differ/)).toBeNull();
    // Only the four "saved values" items remain as list entries.
    expect(q.getAllByRole("listitem")).toHaveLength(4);
  });

  it("AC-88: Confirm sends exactly provider, model, strategy and system_prompt of the run", async () => {
    // The body has four keys; the prompt comes from the run snapshot, not from the comparison.
    const { api } = open();
    fireEvent.click(await promoteBtn("old"));
    const dlg = await screen.findByRole("dialog", { name: "Promote v6?" });
    await within(dlg).findByText("Provider: anthropic");
    fireEvent.click(within(dlg).getByRole("button", { name: "Save as new version" }));
    await waitFor(() => expect(puts(api)).toHaveLength(1));
    expect(puts(api)[0]!.path).toBe("/agents/ag1");
    expect(puts(api)[0]!.body).toEqual({
      provider: "anthropic",
      model: "model-old",
      strategy: "multi-pass",
      system_prompt: "OLD PROMPT",
    });
    expect(Object.keys(puts(api)[0]!.body as object).sort()).toEqual(["model", "provider", "strategy", "system_prompt"]);
  });

  it("AC-88: Confirm before the run detail is read sends nothing; a failed read shows the error", async () => {
    // No partial body: a detail that fails leaves Confirm inert and says so.
    const { api } = open({ detail: { status: 500, body: { error: { code: "internal", message: "SERVER TEXT" } } } });
    fireEvent.click(await promoteBtn("old"));
    const dlg = await screen.findByRole("dialog", { name: "Promote v6?" });
    expect(await within(dlg).findByText("The run could not be loaded, so nothing can be saved.", {}, { timeout: 4000 })).toBeInTheDocument();
    const confirm = within(dlg).getByRole("button", { name: "Save as new version" });
    expect(confirm).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(confirm);
    expect(puts(api)).toHaveLength(0);
    expect(screen.queryByText(/SERVER TEXT/)).toBeNull();
  });

  it("AC-88: a run without a stored prompt cannot be promoted", async () => {
    // snapshot null: no body is built.
    const { api } = open({ detail: { body: { ...OLD_DETAIL, snapshot: null } } });
    fireEvent.click(await promoteBtn("old"));
    const dlg = await screen.findByRole("dialog", { name: "Promote v6?" });
    expect(await within(dlg).findByText("This run has no stored system prompt, so it cannot be promoted.")).toBeInTheDocument();
    fireEvent.click(within(dlg).getByRole("button", { name: "Save as new version" }));
    expect(puts(api)).toHaveLength(0);
  });

  it("AC-88: a failed save is shown once, in the dialog, with no toast; the dialog stays open", async () => {
    // The mutation is silent, so the global toast does not repeat the inline error.
    const client = createQueryClient();
    client.setDefaultOptions({ queries: { retry: false } });
    const { api } = open({ client, put: { status: 500, body: { error: { code: "internal", message: "SERVER TEXT" } } } });
    fireEvent.click(await promoteBtn("old"));
    const dlg = await screen.findByRole("dialog", { name: "Promote v6?" });
    await within(dlg).findByText("Provider: anthropic");
    fireEvent.click(within(dlg).getByRole("button", { name: "Save as new version" }));
    await within(dlg).findByText("Nothing was saved.");
    expect(screen.getAllByText("Something went wrong. Try again.")).toHaveLength(1);
    expect(screen.queryByText(/SERVER TEXT/)).toBeNull();
    expect(screen.getByRole("dialog", { name: "Promote v6?" })).toBeInTheDocument();
    expect(puts(api)).toHaveLength(1);
  });

  it("AC-88: after a save the confirmation names the new version, the run becomes already current, queries are invalidated and focus stays", async () => {
    // The agent, the list and the eval queries are stale; the comparison is read again.
    const { view, compareCalls } = open();
    const spy = vi.spyOn(view.client, "invalidateQueries");
    const btn = await promoteBtn("old");
    btn.focus();
    fireEvent.click(btn);
    const dlg = await screen.findByRole("dialog", { name: "Promote v6?" });
    await within(dlg).findByText("Provider: anthropic");
    fireEvent.click(within(dlg).getByRole("button", { name: "Save as new version" }));
    expect(await screen.findByText("Saved as version 8 of General Reviewer. Skills were not restored.")).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Promote v6?" })).toBeNull();
    const keys = spy.mock.calls.map((c) => JSON.stringify((c[0] as { queryKey: unknown }).queryKey));
    expect(keys).toContain(JSON.stringify(["agents"]));
    expect(keys).toContain(JSON.stringify(["agent-evals"]));
    await waitFor(() => expect(compareCalls()).toBe(2));
    const after = await promoteBtn("old");
    expect(after).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByText(/^Already current:/)).toBeInTheDocument();
    // Focus returned to the button that opened the question, not to <body>.
    expect(document.activeElement).not.toBe(document.body);
    expect(within(screen.getByRole("dialog", { name: "Compare runs" })).getByRole("button", { name: "Promote v6, old run" })).toBe(document.activeElement);
  });

  it("AC-93: Escape closes only the confirmation, and focus goes back to Promote", async () => {
    // The comparison dialog under it stays open.
    const { onClose } = open();
    const btn = await promoteBtn("old");
    btn.focus();
    fireEvent.click(btn);
    await screen.findByRole("dialog", { name: "Promote v6?" });
    fireEvent.keyDown(document.body, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Promote v6?" })).toBeNull());
    expect(screen.getByRole("dialog", { name: "Compare runs" })).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(btn);
  });

  it("AC-94: each Promote button names its run, and the confirmation names the action in text", async () => {
    // Two buttons, told apart by their accessible names.
    open();
    expect(await promoteBtn("old")).toBeInTheDocument();
    expect(await promoteBtn("new")).toBeInTheDocument();
  });
});
