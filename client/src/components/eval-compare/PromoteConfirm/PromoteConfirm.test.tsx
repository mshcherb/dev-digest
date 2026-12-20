import { describe, it, expect, afterEach, vi } from "vitest";
import React from "react";
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { AgentEvalComparison, AgentEvalPromote } from "@devdigest/shared";
import { mockApi, renderWithProviders, type ApiReply } from "@/test/render";
import { runDetail, runSummary } from "@/test/eval-run-fixture";
import { createQueryClient } from "@/lib/providers";
import { CompareDialog } from "../CompareDialog";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const avail = (skills: string[] = [], version = 7): AgentEvalPromote => ({ available: true, reason: null, agent_version: version, skills_not_restored: skills });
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

/** What the server says once the old run's values are the agent's own (version 8). */
const current = (version: number): AgentEvalPromote => ({ available: false, reason: "already_current", agent_version: version, skills_not_restored: [] });

interface Opts {
  /** Called when the PUT arrives. */
  afterPut?: () => void;
  /** Overrides the comparison's promote data for a read, when it returns something. */
  promoteNow?: () => AgentEvalComparison["promote"] | undefined;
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
      return { body: comparison(o.promoteNow?.() ?? promote) };
    },
    "GET /eval-runs/old1": () => o.detail ?? { body: OLD_DETAIL },
    "PUT /agents/ag1": () => {
      o.afterPut?.();
      return o.put ?? { body: { id: "ag1", name: "General Reviewer", version: 8 } };
    },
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
    const { api } = open({ promote: { old: avail(), new: { available: false, reason: "already_current", agent_version: 7, skills_not_restored: [] } } });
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
        old: { available: false, reason: "agent_deleted", agent_version: null, skills_not_restored: [] },
        new: { available: false, reason: "agent_deleted", agent_version: null, skills_not_restored: [] },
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
    // `expected_version` is the version the comparison showed when the question opened (a precondition).
    expect(puts(api)[0]!.body).toEqual({
      provider: "anthropic",
      model: "model-old",
      strategy: "multi-pass",
      system_prompt: "OLD PROMPT",
      expected_version: 7,
    });
    expect(Object.keys(puts(api)[0]!.body as object).sort()).toEqual(["expected_version", "model", "provider", "strategy", "system_prompt"]);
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
    let saved = false;
    const { view, compareCalls } = open({ afterPut: () => (saved = true), promoteNow: () => (saved ? { old: current(8), new: avail([], 8) } : undefined) });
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
    // initial read, the re-read at confirm, and the read after the save
    await waitFor(() => expect(compareCalls()).toBe(3));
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

describe("PromoteConfirm: state that is never stale", () => {
  const unavailable = (): AgentEvalComparison["promote"] => ({
    old: { available: false, reason: "already_current", agent_version: 7, skills_not_restored: [] },
    new: { available: false, reason: "already_current", agent_version: 7, skills_not_restored: [] },
  });

  it("AC-88: reopening a comparison reads it again and offers no Promote on the cached answer meanwhile", async () => {
    // First open: Promote is available. The agent then changes; the second open shows the cached
    // answer at once, but Promote is off ("Checking") until the new answer arrives.
    const client = createQueryClient();
    client.setDefaultOptions({ queries: { retry: false } });
    let answer = comparison({ old: avail(), new: avail() });
    let release: () => void = () => undefined;
    let hold: Promise<void> | null = null;
    mockApi({
      "GET /eval-runs/compare": async () => {
        if (hold) await hold;
        return { body: answer };
      },
    });
    const first = renderWithProviders(<CompareDialog oldId="old1" newId="new1" onClose={() => undefined} />, { client });
    expect(await promoteBtn("old")).not.toHaveAttribute("aria-disabled");
    first.unmount();
    answer = comparison(unavailable());
    hold = new Promise<void>((r) => (release = r));
    renderWithProviders(<CompareDialog oldId="old1" newId="new1" onClose={() => undefined} />, { client });
    const btn = await promoteBtn("old");
    expect(btn).toHaveAttribute("aria-disabled", "true");
    expect(screen.getAllByText(/^Checking whether this run can still be promoted/)).toHaveLength(2);
    fireEvent.click(btn);
    expect(screen.queryByRole("dialog", { name: /Promote v6\?/ })).toBeNull();
    release();
    await waitFor(() => expect(screen.getAllByText(/^Already current:/)).toHaveLength(2));
    expect(screen.queryByText(/^Checking whether/)).toBeNull();
  });

  it("AC-88: the state changed between opening and confirm: nothing is saved and the user is told", async () => {
    // The question is open on an available run; the next read says "already current".
    let answer = comparison({ old: avail(), new: avail() });
    const api = mockApi({
      "GET /eval-runs/compare": () => ({ body: answer }),
      "GET /eval-runs/old1": () => ({ body: OLD_DETAIL }),
      "PUT /agents/ag1": () => ({ body: { id: "ag1", name: "General Reviewer", version: 8 } }),
    });
    renderWithProviders(<CompareDialog oldId="old1" newId="new1" onClose={() => undefined} />);
    fireEvent.click(await promoteBtn("old"));
    const dlg = await screen.findByRole("dialog", { name: "Promote v6?" });
    await within(dlg).findByText("Provider: anthropic");
    answer = comparison(unavailable());
    fireEvent.click(within(dlg).getByRole("button", { name: "Save as new version" }));
    expect(await within(dlg).findByText(/The agent changed since this comparison was opened/)).toBeInTheDocument();
    expect(puts(api)).toHaveLength(0);
  });

  it("AC-88: when the state cannot be read at confirm, nothing is saved", async () => {
    // The re-read fails: no PUT, a message that says so.
    const client = createQueryClient();
    client.setDefaultOptions({ queries: { retry: false } });
    let fail = false;
    const api = mockApi({
      "GET /eval-runs/compare": () =>
        fail ? { status: 500, body: { error: { code: "internal", message: "x" } } } : { body: comparison({ old: avail(), new: avail() }) },
      "GET /eval-runs/old1": () => ({ body: OLD_DETAIL }),
      "PUT /agents/ag1": () => ({ body: { id: "ag1", name: "General Reviewer", version: 8 } }),
    });
    renderWithProviders(<CompareDialog oldId="old1" newId="new1" onClose={() => undefined} />, { client });
    fireEvent.click(await promoteBtn("old"));
    const dlg = await screen.findByRole("dialog", { name: "Promote v6?" });
    await within(dlg).findByText("Provider: anthropic");
    fail = true;
    fireEvent.click(within(dlg).getByRole("button", { name: "Save as new version" }));
    expect(await within(dlg).findByText(/could not be read, so nothing was saved/, {}, { timeout: 4000 })).toBeInTheDocument();
    expect(puts(api)).toHaveLength(0);
  });

  it("AC-88: an unavailable Promote looks disabled, an available one does not; the reason keeps full strength", async () => {
    // Same look as a disabled Button (opacity .6, not-allowed); the reason text is not dimmed.
    open({ promote: { old: avail(), new: { available: false, reason: "already_current", agent_version: 7, skills_not_restored: [] } } });
    const on = await promoteBtn("old");
    const off = await promoteBtn("new");
    expect(on.style.opacity).not.toBe("0.6");
    expect(off.style.opacity).toBe("0.6");
    expect(off.style.cursor).toBe("not-allowed");
    expect(off).not.toBeDisabled();
    expect(screen.getByText(/^Already current:/).style.opacity).toBe("");
  });

  it("AC-88: 'Saved as version N' appears in the block of the promoted run, next to its Promote button", async () => {
    // Not at the top of the dialog body, which may be scrolled out of sight.
    open();
    fireEvent.click(await promoteBtn("old"));
    const dlg = await screen.findByRole("dialog", { name: "Promote v6?" });
    await within(dlg).findByText("Provider: anthropic");
    fireEvent.click(within(dlg).getByRole("button", { name: "Save as new version" }));
    const line = await screen.findByText("Saved as version 8 of General Reviewer. Skills were not restored.");
    const block = line.closest("section")!;
    expect(block).toHaveAttribute("aria-label", "Old run");
    expect(within(block).getByRole("button", { name: "Promote v6, old run" })).toBeInTheDocument();
    expect(line).toHaveAttribute("role", "status");
  });

  const skillsFlow = async (shown: string[], later: string[]) => {
    let answer = comparison({ old: avail(shown), new: avail() });
    const api = mockApi({
      "GET /eval-runs/compare": () => ({ body: answer }),
      "GET /eval-runs/old1": () => ({ body: OLD_DETAIL }),
      "PUT /agents/ag1": () => ({ body: { id: "ag1", name: "General Reviewer", version: 8 } }),
    });
    renderWithProviders(<CompareDialog oldId="old1" newId="new1" onClose={() => undefined} />);
    fireEvent.click(await promoteBtn("old"));
    const dlg = await screen.findByRole("dialog", { name: "Promote v6?" });
    await within(dlg).findByText("Provider: anthropic");
    answer = comparison({ old: avail(later), new: avail() });
    fireEvent.click(within(dlg).getByRole("button", { name: "Save as new version" }));
    return { api, dlg };
  };

  it("AC-88: the skills that are not restored changed since the question opened: nothing is saved, the list is updated, a second confirm saves", async () => {
    // Shown: Security. At confirm the server says: Security and Style.
    const { api, dlg } = await skillsFlow(["Security"], ["Security", "Style"]);
    expect(await within(dlg).findByText(/The skills that differ have changed/)).toBeInTheDocument();
    expect(puts(api)).toHaveLength(0);
    await within(dlg).findByText("Style");
    fireEvent.click(within(dlg).getByRole("button", { name: "Save as new version" }));
    await waitFor(() => expect(puts(api)).toHaveLength(1));
  });

  it("AC-88: the same skills in another order do not stop the save", async () => {
    const { api, dlg } = await skillsFlow(["Security", "Style"], ["Style", "Security"]);
    await waitFor(() => expect(puts(api)).toHaveLength(1));
    expect(within(dlg).queryByText(/The skills that differ have changed/)).toBeNull();
  });
  it("AC-88: the agent became a third configuration while the question was open: nothing is overwritten, the user is told, a second confirm saves against the fresh version", async () => {
    // Shown at open: version 7. At confirm the agent is at version 8 (same availability, same skills):
    // the old check saw no difference and overwrote it.
    let answer = comparison({ old: avail([], 7), new: avail([], 7) });
    const api = mockApi({
      "GET /eval-runs/compare": () => ({ body: answer }),
      "GET /eval-runs/old1": () => ({ body: OLD_DETAIL }),
      "PUT /agents/ag1": () => ({ body: { id: "ag1", name: "General Reviewer", version: 9 } }),
    });
    renderWithProviders(<CompareDialog oldId="old1" newId="new1" onClose={() => undefined} />);
    fireEvent.click(await promoteBtn("old"));
    const dlg = await screen.findByRole("dialog", { name: "Promote v6?" });
    await within(dlg).findByText("Provider: anthropic");
    answer = comparison({ old: avail([], 8), new: avail([], 8) });
    fireEvent.click(within(dlg).getByRole("button", { name: "Save as new version" }));
    expect(await within(dlg).findByText(/The agent changed since this comparison was opened/)).toBeInTheDocument();
    expect(puts(api)).toHaveLength(0);
    // The user has seen the fresh state; the second confirm names the version it now shows.
    await waitFor(() => expect(within(dlg).getByRole("button", { name: "Save as new version" })).not.toHaveAttribute("aria-busy"));
    fireEvent.click(within(dlg).getByRole("button", { name: "Save as new version" }));
    await waitFor(() => expect(puts(api)).toHaveLength(1));
    expect((puts(api)[0]!.body as { expected_version: number }).expected_version).toBe(8);
  });

  it("G3: a background refetch while the question is open does not move what the user saw: confirm saves nothing and says changed", async () => {
    // Shown at open: version 7. A refetch (focus, interval) brings version 8 while the question is open;
    // the user confirms what they read (v7): the fresh state must be shown first, not accepted silently.
    let answer = comparison({ old: avail([], 7), new: avail([], 7) });
    const client = createQueryClient();
    const api = mockApi({
      "GET /eval-runs/compare": () => ({ body: answer }),
      "GET /eval-runs/old1": () => ({ body: OLD_DETAIL }),
      "PUT /agents/ag1": () => ({ body: { id: "ag1", name: "General Reviewer", version: 9 } }),
    });
    renderWithProviders(<CompareDialog oldId="old1" newId="new1" onClose={() => undefined} />, { client });
    fireEvent.click(await promoteBtn("old"));
    const dlg = await screen.findByRole("dialog", { name: "Promote v6?" });
    await within(dlg).findByText("Provider: anthropic");
    answer = comparison({ old: avail([], 8), new: avail([], 8) });
    // The background refetch lands: the open question now receives version 8 as its prop.
    await act(async () => {
      client.setQueryData(["agent-evals", "compare", "old1", "new1"], answer);
      await new Promise((r) => setTimeout(r, 20));
    });
    fireEvent.click(within(dlg).getByRole("button", { name: "Save as new version" }));
    expect(await within(dlg).findByText(/The agent changed since this comparison was opened/)).toBeInTheDocument();
    expect(puts(api)).toHaveLength(0);
  });

  it("AC-88: the server answers 409 agent_version_conflict: one plain message, no second error line, a second confirm works", async () => {
    // The agent changed between the re-read and the PUT: the PUT refuses and nothing is saved.
    let conflict = true;
    const api = mockApi({
      "GET /eval-runs/compare": () => ({ body: comparison(puts(api).length > 0 ? { old: avail([], 8), new: avail([], 8) } : { old: avail(), new: avail() }) }),
      "GET /eval-runs/old1": () => ({ body: OLD_DETAIL }),
      "PUT /agents/ag1": () =>
        conflict
          ? { status: 409, body: { error: { code: "agent_version_conflict", message: "SERVER TEXT", details: { current_version: 8 } } } }
          : { body: { id: "ag1", name: "General Reviewer", version: 9 } },
    });
    renderWithProviders(<CompareDialog oldId="old1" newId="new1" onClose={() => undefined} />);
    fireEvent.click(await promoteBtn("old"));
    const dlg = await screen.findByRole("dialog", { name: "Promote v6?" });
    await within(dlg).findByText("Provider: anthropic");
    fireEvent.click(within(dlg).getByRole("button", { name: "Save as new version" }));
    expect(await within(dlg).findByText(/The agent changed since this comparison was opened/)).toBeInTheDocument();
    expect(puts(api)).toHaveLength(1);
    expect(within(dlg).queryByText("Nothing was saved.")).toBeNull();
    expect(screen.queryByText(/SERVER TEXT/)).toBeNull();
    conflict = false;
    await waitFor(() => expect(within(dlg).getByRole("button", { name: "Save as new version" })).not.toHaveAttribute("aria-busy"));
    fireEvent.click(within(dlg).getByRole("button", { name: "Save as new version" }));
    expect(await screen.findByText("Saved as version 9 of General Reviewer. Skills were not restored.")).toBeInTheDocument();
    // The second PUT carries the version from the refusal: no extra "changed" round.
    expect(puts(api)).toHaveLength(2);
    expect(puts(api)[1]).toMatchObject({ body: { expected_version: 8 } });
  });

  it("AC-88: after a save the override 'already current' holds only while the comparison is being read again", async () => {
    // The agent is edited right after the save: the refetched comparison says the run may be promoted
    // again, and Promote must follow it instead of staying off.
    let saved = false;
    open({ afterPut: () => (saved = true), promoteNow: () => (saved ? { old: avail([], 9), new: avail([], 9) } : undefined) });
    fireEvent.click(await promoteBtn("old"));
    const dlg = await screen.findByRole("dialog", { name: "Promote v6?" });
    await within(dlg).findByText("Provider: anthropic");
    fireEvent.click(within(dlg).getByRole("button", { name: "Save as new version" }));
    await screen.findByText("Saved as version 8 of General Reviewer. Skills were not restored.");
    await waitFor(() => expect(screen.queryByText(/^Checking whether/)).toBeNull());
    await waitFor(() => expect(screen.getByRole("button", { name: "Promote v6, old run" })).not.toHaveAttribute("aria-disabled"));
    expect(screen.queryByText(/^Already current:/)).toBeNull();
  });
});
