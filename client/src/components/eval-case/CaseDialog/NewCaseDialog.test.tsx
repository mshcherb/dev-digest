import { describe, it, expect, afterEach, vi } from "vitest";
import React from "react";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import type { AgentEvalCase } from "@devdigest/shared";
import { mockApi, renderWithProviders, type ApiHandler, type ApiReply } from "@/test/render";
import { NewCaseDialog } from "./NewCaseDialog";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const DIFF = "diff --git a/src/a.ts b/src/a.ts\n--- a/src/a.ts\n+++ b/src/a.ts\n@@ -1,2 +1,3 @@\n a\n+b\n c";
const SAVED: AgentEvalCase = {
  id: "new1",
  agent_id: "ag1",
  name: "By hand",
  kind: "must_find",
  state: "confirmed",
  note: null,
  pr: { number: null, title: "", author: null, body: null },
  diff: DIFF,
  expectations: [{ file: "src/a.ts", start_line: 2, end_line: 2, severity: null, category: null, title: null }],
  provenance: null,
  content_hash: "h",
  created_at: "2026-12-17T10:00:00Z",
  updated_at: "2026-12-17T10:00:00Z",
};
const POST = "POST /agents/ag1/eval-cases";
const error = (status: number, code: string, details?: unknown): ApiReply => ({
  status,
  body: { error: { code, message: "server text", ...(details ? { details } : {}) } },
});

function mount(routes: Record<string, ApiHandler> = {}) {
  const onClose = vi.fn();
  const onCreated = vi.fn();
  const http = mockApi({ [POST]: () => ({ status: 201, body: SAVED }), ...routes });
  renderWithProviders(<NewCaseDialog agentId="ag1" onClose={onClose} onCreated={onCreated} />);
  return { http, onClose, onCreated };
}

const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

function fill() {
  type("Name", "By hand");
  type("Unified diff", DIFF);
  type("File", "src/a.ts");
  type("Start line", "2");
  type("End line", "2");
}

describe("NewCaseDialog", () => {
  it("AC-81: Create sends name, kind, diff, PR title and body and the expectations, then hands over the saved case", async () => {
    const { http, onCreated } = mount();
    fill();
    type("PR title (optional)", "Fix null check");
    type("PR description (optional)", "Longer text");
    fireEvent.click(screen.getByRole("button", { name: "Create case" }));
    await waitFor(() => expect(onCreated).toHaveBeenCalledWith(SAVED));
    expect(http.sent("POST", "/agents/ag1/eval-cases")[0]!.body).toEqual({
      name: "By hand",
      kind: "must_find",
      diff: DIFF,
      pr_title: "Fix null check",
      pr_body: "Longer text",
      expectations: [{ file: "src/a.ts", start_line: 2, end_line: 2, severity: null, category: null, title: null }],
    });
  });

  it("AC-81: a must-not-flag case is created as chosen and the form says it is saved as a draft", async () => {
    const { http } = mount();
    expect(screen.getByText("A must-find case is saved as confirmed and joins the next full run.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Kind"), { target: { value: "must_not_flag" } });
    expect(screen.getByText("A must-not-flag case is saved as a draft. Confirm it before it can run.")).toBeInTheDocument();
    fill();
    fireEvent.click(screen.getByRole("button", { name: "Create case" }));
    await waitFor(() => expect(http.sent("POST", "/agents/ag1/eval-cases")).toHaveLength(1));
    const body = http.sent("POST", "/agents/ag1/eval-cases")[0]!.body as Record<string, unknown>;
    expect(body.kind).toBe("must_not_flag");
    // Empty PR text is not sent.
    expect(body).not.toHaveProperty("pr_title");
    expect(body).not.toHaveProperty("pr_body");
  });

  it("AC-82: a paste without `diff --git` lines or hunks shows a hint instead of rows; a full diff shows rows", () => {
    mount();
    expect(screen.getByText("Paste a diff to see the preview.")).toBeInTheDocument();
    type("Unified diff", "just prose");
    expect(screen.getByText(/No hunk found/)).toBeInTheDocument();
    type("Unified diff", "--- a/a.ts\n+++ b/a.ts\n@@ -1 +1,2 @@\n a\n+b");
    expect(screen.getByText(/has no "diff --git" lines/)).toBeInTheDocument();
    expect(document.querySelectorAll("[data-kind]")).toHaveLength(0);
    type("Unified diff", DIFF);
    expect(screen.getByRole("heading", { name: "src/a.ts" })).toBeInTheDocument();
    expect(document.querySelectorAll("[data-kind=add]")).toHaveLength(1);
    expect(screen.queryByText(/No hunk found/)).toBeNull();
  });

  it("AC-82: the server refusing a diff with no readable file shows our text under the diff and keeps every edit", async () => {
    const { onCreated } = mount({ [POST]: () => error(422, "validation_error", { reason: "no_readable_file" }) });
    fill();
    type("PR title (optional)", "Kept");
    fireEvent.click(screen.getByRole("button", { name: "Create case" }));
    const alert = await screen.findByText("The diff has no readable file with a hunk. Paste a unified diff with at least one changed file.");
    expect(alert).toHaveAttribute("role", "alert");
    expect(screen.getByLabelText("Unified diff")).toHaveAttribute("aria-invalid", "true");
    expect(screen.queryByText("server text")).toBeNull();
    expect(screen.getByLabelText("Name")).toHaveValue("By hand");
    expect(screen.getByLabelText("Unified diff")).toHaveValue(DIFF);
    expect(screen.getByLabelText("PR title (optional)")).toHaveValue("Kept");
    expect(screen.getByLabelText("File")).toHaveValue("src/a.ts");
    expect(onCreated).not.toHaveBeenCalled();
    // The user can try again.
    expect(screen.getByRole("button", { name: "Create case" })).not.toHaveAttribute("aria-disabled");
  });

  it("AC-82: six files and a too large diff each say so under the diff", async () => {
    let reply = error(422, "validation_error", { reason: "too_many_files", max: 5 });
    mount({ [POST]: () => reply });
    fill();
    fireEvent.click(screen.getByRole("button", { name: "Create case" }));
    expect(await screen.findByText("The diff has more than 5 files. Keep at most 5.")).toBeInTheDocument();
    reply = error(422, "eval_diff_too_large", { limit: 100000 });
    fireEvent.click(screen.getByRole("button", { name: "Create case" }));
    expect(await screen.findByText("The diff of this file is too large for an eval case.")).toBeInTheDocument();
    expect(screen.queryByText("The diff has more than 5 files. Keep at most 5.")).toBeNull();
  });

  it("AC-83: a rejected expectation is shown beside it, edits are kept", async () => {
    mount({ [POST]: () => error(422, "validation_error", { expectation: 0, reason: "no_hunk_line" }) });
    fill();
    fireEvent.click(screen.getByRole("button", { name: "Create case" }));
    const alert = await screen.findByText("No changed line lies in this range.", { selector: "[role=alert]" });
    expect(alert.closest("fieldset")).not.toBeNull();
    expect(screen.getByLabelText("Name")).toHaveValue("By hand");
    expect(screen.getByLabelText("Unified diff")).toHaveValue(DIFF);
  });

  it("AC-81: another failure shows our text in the dialog (the mutation is silent, so no toast does)", async () => {
    mount({ [POST]: () => error(500, "internal") });
    fill();
    fireEvent.click(screen.getByRole("button", { name: "Create case" }));
    expect(await screen.findByText("Something went wrong. Try again.")).toBeInTheDocument();
    expect(screen.queryByText("server text")).toBeNull();
  });

  it("AC-93: the name has the focus, Create waits for a name and a diff, Escape with edits asks", () => {
    const { onClose } = mount();
    expect(screen.getByLabelText("Name")).toHaveFocus();
    expect(screen.getByRole("button", { name: "Create case" })).toBeDisabled();
    type("Name", "x");
    expect(screen.getByRole("button", { name: "Create case" })).toBeDisabled();
    type("Unified diff", "d");
    expect(screen.getByRole("button", { name: "Create case" })).toBeEnabled();
    // The form holds edits, so Escape asks first (see the discard tests below).
    fireEvent.keyDown(screen.getByLabelText("Name"), { key: "Escape" });
    expect(onClose).not.toHaveBeenCalled();
  });

  it("AC-93: while it saves, Create stays focusable and a second click sends nothing", async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => (release = r));
    const { http } = mount({ [POST]: async () => (await gate, { status: 201, body: SAVED }) });
    fill();
    const create = screen.getByRole("button", { name: "Create case" });
    create.focus();
    fireEvent.click(create);
    await waitFor(() => expect(screen.getByRole("button", { name: "Creating…" })).toHaveAttribute("aria-disabled", "true"));
    fireEvent.click(screen.getByRole("button", { name: "Creating…" }));
    expect(http.sent("POST", "/agents/ag1/eval-cases")).toHaveLength(1);
    release();
    await waitFor(() => expect(screen.getByRole("button", { name: "Create case" })).toBeInTheDocument());
  });

  it("AC-94: the kind is a labelled control with the names of both kinds", () => {
    mount();
    const select = screen.getByLabelText("Kind");
    expect(Array.from(select.querySelectorAll("option")).map((o) => o.textContent)).toEqual(["Must find", "Must not flag"]);
  });

  it("AC-93: the dialog exposes whether it has unsaved edits", () => {
    mount();
    const body = () => document.querySelector("[data-unsaved]");
    expect(body()).toBeNull();
    type("Name", "x");
    expect(body()).not.toBeNull();
    type("Name", "");
    expect(body()).toBeNull();
  });
});
