/* Every way of closing × unsaved edits, in the three editors that hold them. */
import { describe, it, expect, afterEach, vi } from "vitest";
import React from "react";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { AgentEvalCase, AgentEvalCasePreview } from "@devdigest/shared";
import { mockApi, renderWithProviders, type ApiHandler } from "@/test/render";
import { createQueryClient } from "@/lib/providers";
import { notify } from "@/lib/toast";
import { CaseDialog, CasePreviewDialog, NewCaseDialog } from "@/components/eval-case";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const DIFF = "diff --git a/src/a.ts b/src/a.ts\n--- a/src/a.ts\n+++ b/src/a.ts\n@@ -1,2 +1,3 @@\n a\n+b\n c";
const EXPECTATION = { file: "src/a.ts", start_line: 2, end_line: 2, severity: null, category: null, title: null };
const CASE: AgentEvalCase = {
  id: "c1",
  agent_id: "ag1",
  name: "My case",
  kind: "must_find",
  state: "confirmed",
  note: null,
  pr: { number: 7, title: "PR", author: null, body: null },
  diff: DIFF,
  expectations: [EXPECTATION],
  provenance: null,
  content_hash: "h",
  created_at: "2026-12-17T10:00:00Z",
  updated_at: "2026-12-17T10:00:00Z",
};
const PREVIEW: AgentEvalCasePreview = {
  finding_id: "f1",
  agent: { id: "ag1", name: "agent-1" },
  name: "Finding title",
  kind: "must_find",
  state: "confirmed",
  expectation: EXPECTATION,
  pr: { number: 7, title: "PR title", author: "ann", body: null },
  diff: DIFF,
  diff_source: "clone",
  warnings: [],
};

const question = () => screen.queryByRole("dialog", { name: "Discard changes?" });
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

/** The ways to close: each returns once the user's gesture is done. */
const WAYS = {
  Escape: () => fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" }),
  "the cross": () => fireEvent.click(within(screen.getAllByRole("dialog").at(0)!).getByRole("button", { name: "Close" })),
  "a click outside": () => fireEvent.click(screen.getAllByRole("dialog").at(0)!.previousElementSibling!),
  Cancel: () => fireEvent.click(screen.getByRole("button", { name: "Cancel" })),
} as const;

interface Editor {
  name: string;
  mount: (onClose: () => void) => Promise<void>;
  /** The first field the user types into; the same field shows the edit. */
  field: string;
  /** What each way of closing does once the edit may be dropped. */
  closes: (way: keyof typeof WAYS) => "dialog" | "edit mode";
  /** True while the editor is still open in its editing state. */
  editing: () => boolean;
}

const editors: Editor[] = [
  {
    name: "CaseDialog (edit mode)",
    field: "Name",
    mount: async (onClose) => {
      mockApi({ "GET /eval-cases/c1": () => ({ body: CASE }) });
      renderWithProviders(<CaseDialog caseId="c1" onClose={onClose} />);
      fireEvent.click(await screen.findByRole("button", { name: "Edit" }));
      await screen.findByLabelText("Name");
    },
    closes: (way) => (way === "Cancel" ? "edit mode" : "dialog"),
    editing: () => screen.queryByLabelText("Name") != null,
  },
  {
    name: "NewCaseDialog",
    field: "Name",
    mount: async (onClose) => {
      mockApi({});
      renderWithProviders(<NewCaseDialog agentId="ag1" onClose={onClose} onCreated={() => {}} />);
    },
    closes: () => "dialog",
    editing: () => screen.queryByLabelText("Name") != null,
  },
  {
    name: "CasePreviewDialog",
    field: "Name",
    mount: async (onClose) => {
      mockApi({ "GET /findings/f1/eval-case": () => ({ body: PREVIEW }) });
      renderWithProviders(<CasePreviewDialog findingId="f1" onClose={onClose} />);
      await screen.findByDisplayValue("Finding title");
    },
    closes: () => "dialog",
    editing: () => screen.queryByLabelText("Name") != null,
  },
];

describe.each(editors)("$name: closing with and without unsaved edits", (editor) => {
  describe.each(Object.keys(WAYS) as (keyof typeof WAYS)[])("%s", (way) => {
    it(`AC-93: without edits it closes at once, no question`, async () => {
      const onClose = vi.fn();
      await editor.mount(onClose);
      WAYS[way]();
      expect(question()).toBeNull();
      if (editor.closes(way) === "dialog") expect(onClose).toHaveBeenCalledTimes(1);
      else {
        expect(onClose).not.toHaveBeenCalled();
        expect(editor.editing()).toBe(false);
      }
    });

    it(`AC-93: with edits it asks "Discard changes?", focus goes into the question and nothing is lost yet`, async () => {
      const onClose = vi.fn();
      await editor.mount(onClose);
      type(editor.field, "Typed but not saved");
      WAYS[way]();
      const q = await screen.findByRole("dialog", { name: "Discard changes?" });
      expect(onClose).not.toHaveBeenCalled();
      expect(editor.editing()).toBe(true);
      expect(q).toContainElement(document.activeElement as HTMLElement);
      expect(within(q).getByRole("button", { name: "Keep editing" })).toHaveFocus();
    });

    it(`AC-93: "Keep editing" closes only the question, keeps the edit and the focus stays inside the editor`, async () => {
      const onClose = vi.fn();
      await editor.mount(onClose);
      type(editor.field, "Typed but not saved");
      WAYS[way]();
      fireEvent.click(await screen.findByRole("button", { name: "Keep editing" }));
      await waitFor(() => expect(question()).toBeNull());
      expect(onClose).not.toHaveBeenCalled();
      expect(screen.getByLabelText(editor.field)).toHaveValue("Typed but not saved");
      const editorDialog = screen.getByRole("dialog");
      expect(editorDialog).toContainElement(document.activeElement as HTMLElement);
    });

    it(`AC-93: "Discard changes" does what the gesture meant`, async () => {
      const onClose = vi.fn();
      await editor.mount(onClose);
      type(editor.field, "Typed but not saved");
      WAYS[way]();
      fireEvent.click(await screen.findByRole("button", { name: "Discard changes" }));
      await waitFor(() => expect(question()).toBeNull());
      if (editor.closes(way) === "dialog") expect(onClose).toHaveBeenCalledTimes(1);
      else {
        expect(onClose).not.toHaveBeenCalled();
        expect(editor.editing()).toBe(false);
      }
    });
  });

  it("AC-93: Escape inside the question means keep editing and does not close the dialog beneath", async () => {
    const onClose = vi.fn();
    await editor.mount(onClose);
    type(editor.field, "Typed but not saved");
    WAYS.Escape();
    await screen.findByRole("dialog", { name: "Discard changes?" });
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    await waitFor(() => expect(question()).toBeNull());
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByLabelText(editor.field)).toHaveValue("Typed but not saved");
  });

  it("AC-93: the cross and a click outside the question also mean keep editing", async () => {
    const onClose = vi.fn();
    await editor.mount(onClose);
    type(editor.field, "Typed but not saved");
    WAYS.Escape();
    const q = await screen.findByRole("dialog", { name: "Discard changes?" });
    fireEvent.click(q.previousElementSibling!);
    await waitFor(() => expect(question()).toBeNull());
    WAYS.Escape();
    const again = await screen.findByRole("dialog", { name: "Discard changes?" });
    fireEvent.click(within(again).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(question()).toBeNull());
    expect(onClose).not.toHaveBeenCalled();
  });

  it("AC-93: an edit that is put back to the saved value is not an unsaved edit", async () => {
    const onClose = vi.fn();
    await editor.mount(onClose);
    const original = (screen.getByLabelText(editor.field) as HTMLInputElement).value;
    type(editor.field, "Typed");
    type(editor.field, original);
    WAYS.Escape();
    expect(question()).toBeNull();
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe("closing while a save is being sent", () => {
  function Host({ routes }: { routes: Record<string, ApiHandler> }) {
    mockApi(routes);
    const [open, setOpen] = React.useState(true);
    return open ? <NewCaseDialog agentId="ag1" onClose={() => setOpen(false)} onCreated={() => {}} /> : <div>closed</div>;
  }
  const fill = () => {
    type("Name", "By hand");
    type("Unified diff", DIFF);
    type("File", "src/a.ts");
  };
  const reply = (status: number, body: unknown) => async () => {
    await new Promise((r) => setTimeout(r, 20));
    return { status, body };
  };
  const failure = reply(500, { error: { code: "internal", message: "server text" } });

  function mount(post: ApiHandler) {
    const toast = vi.spyOn(notify, "error");
    renderWithProviders(<Host routes={{ "POST /agents/ag1/eval-cases": post }} />, { client: createQueryClient() });
    return toast;
  }

  it("AC-93: edits being sent are not unsaved: Escape closes at once, with no question", async () => {
    const toast = mount(failure);
    fill();
    fireEvent.click(screen.getByRole("button", { name: "Create case" }));
    await screen.findByRole("button", { name: "Creating…" });
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    expect(question()).toBeNull();
    expect(await screen.findByText("closed")).toBeInTheDocument();
    // Let the request end, so its failure does not leak into the next test.
    await waitFor(() => expect(toast).toHaveBeenCalledTimes(1));
  });

  it("AC-93: closed before the answer, then the save fails → exactly one toast, with our text", async () => {
    const toast = mount(failure);
    fill();
    fireEvent.click(screen.getByRole("button", { name: "Create case" }));
    await screen.findByRole("button", { name: "Creating…" });
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    await screen.findByText("closed");
    await waitFor(() => expect(toast).toHaveBeenCalledTimes(1));
    // The toast names the action that failed, in our words: not "Something went wrong", not the server's text.
    expect(toast).toHaveBeenCalledWith("Could not save the eval case.");
    await screen.findByText("Could not save the eval case.");
    expect(screen.getAllByText("Could not save the eval case.")).toHaveLength(1);
    expect(screen.queryByText(/server text/)).toBeNull();
  });

  it("AC-93: still open when the save fails → shown inline only, no toast", async () => {
    const toast = mount(failure);
    fill();
    fireEvent.click(screen.getByRole("button", { name: "Create case" }));
    const alert = await screen.findByText("Something went wrong. Try again.");
    expect(alert).toHaveAttribute("role", "alert");
    await new Promise((r) => setTimeout(r, 30));
    expect(toast).not.toHaveBeenCalled();
    expect(screen.getAllByText("Something went wrong. Try again.")).toHaveLength(1);
  });

  it("AC-93: closed before the answer, then the save succeeds → no error anywhere", async () => {
    const toast = mount(reply(201, CASE));
    fill();
    fireEvent.click(screen.getByRole("button", { name: "Create case" }));
    await screen.findByRole("button", { name: "Creating…" });
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    await screen.findByText("closed");
    await new Promise((r) => setTimeout(r, 60));
    expect(toast).not.toHaveBeenCalled();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
