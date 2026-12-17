import { describe, it, expect, afterEach, vi } from "vitest";
import React from "react";
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { AgentEvalCase } from "@devdigest/shared";
import { mockApi, renderWithProviders, type ApiReply } from "@/test/render";
import { CaseDialog } from "./CaseDialog";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const CASE: AgentEvalCase = {
  id: "c1",
  agent_id: "ag1",
  name: "My case",
  kind: "must_find",
  state: "confirmed",
  note: "Remember this",
  pr: { number: 7, title: "PR title", author: "ann", body: "PR body" },
  diff: "diff --git a/src/a.ts b/src/a.ts\n--- a/src/a.ts\n+++ b/src/a.ts\n@@ -1,2 +1,3 @@\n a\n+b\n c",
  expectations: [{ file: "src/a.ts", start_line: 2, end_line: 2, severity: "warning", category: "bug", title: "Null deref" }],
  provenance: { finding_id: "f1", repo: "acme/web", pr_number: 7, head_sha: "h1", decision: "accepted", diff_source: "stored_patches" },
  content_hash: "h",
  created_at: "2026-12-17T10:00:00Z",
  updated_at: "2026-12-17T10:00:00Z",
};
const DRAFT: AgentEvalCase = { ...CASE, kind: "must_not_flag", state: "draft", provenance: { ...CASE.provenance!, decision: "dismissed" } };

const error = (status: number, code: string, details?: unknown): ApiReply => ({
  status,
  body: { error: { code, message: "server text", ...(details ? { details } : {}) } },
});

const GET = "GET /eval-cases/c1";
const PATCH = "PATCH /eval-cases/c1";
const CONFIRM = "POST /eval-cases/c1/confirm";
const DELETE = "DELETE /eval-cases/c1";

async function openEdit() {
  await screen.findByText("Eval case · My case");
  fireEvent.click(screen.getByRole("button", { name: "Edit" }));
  return screen.findByLabelText("Name");
}

describe("CaseDialog", () => {
  it("AC-17: shows kind, state, expectations, frozen diff, PR meta and provenance", async () => {
    mockApi({ [GET]: () => ({ body: CASE }) });
    renderWithProviders(<CaseDialog caseId="c1" onClose={() => {}} />);
    expect(await screen.findByText("Eval case · My case")).toBeInTheDocument();
    expect(screen.getByText("Must find")).toBeInTheDocument();
    expect(screen.getByText("Confirmed")).toBeInTheDocument();
    expect(screen.getByText("Remember this")).toBeInTheDocument();
    expect(screen.getByText("PR #7 · PR title")).toBeInTheDocument();
    expect(screen.getByText("Author: ann")).toBeInTheDocument();
    expect(screen.getByText("PR body")).toBeInTheDocument();
    expect(screen.getByText("Made from an accepted finding in acme/web")).toBeInTheDocument();
    expect(screen.getByText("Null deref")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "src/a.ts" })).toBeInTheDocument();
    expect(document.querySelectorAll("[data-expected=true]")).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Confirm" })).toBeNull();
  });

  it("AC-17: a draft says it is not part of full runs", async () => {
    mockApi({ [GET]: () => ({ body: DRAFT }) });
    renderWithProviders(<CaseDialog caseId="c1" onClose={() => {}} />);
    expect(await screen.findByText("Draft: not part of full runs until confirmed.")).toBeInTheDocument();
    expect(screen.getByText("Made from a dismissed finding in acme/web")).toBeInTheDocument();
  });

  it("AC-64: a case that no longer exists shows the message and Close, not Retry", async () => {
    mockApi({ [GET]: () => error(404, "not_found") });
    const onClose = vi.fn();
    renderWithProviders(<CaseDialog caseId="c1" onClose={onClose} />);
    expect(await screen.findByText("This case no longer exists.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
    fireEvent.click(screen.getAllByRole("button", { name: "Close" }).at(-1)!);
    expect(onClose).toHaveBeenCalled();
  });

  it("AC-16: another failure to load shows our text with Retry", async () => {
    let fail = true;
    mockApi({ [GET]: () => (fail ? error(503, "internal") : { body: CASE }) });
    renderWithProviders(<CaseDialog caseId="c1" onClose={() => {}} />);
    const alert = await screen.findByRole("alert", {}, { timeout: 4000 });
    expect(alert).toHaveTextContent("Something went wrong. Try again.");
    fail = false;
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Eval case · My case")).toBeInTheDocument();
  });

  it("AC-18: edits to name, note and expectations are sent, state and kind are not", async () => {
    const api = mockApi({ [GET]: () => ({ body: CASE }), [PATCH]: () => ({ body: { ...CASE, name: "Renamed" } }) });
    renderWithProviders(<CaseDialog caseId="c1" onClose={() => {}} />);
    fireEvent.change(await openEdit(), { target: { value: "Renamed" } });
    fireEvent.change(screen.getByLabelText("Note"), { target: { value: "New note" } });
    fireEvent.click(screen.getByRole("button", { name: "Add expectation" }));
    fireEvent.change(screen.getAllByLabelText("File")[1]!, { target: { value: "src/b.ts" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await screen.findByText("Eval case · Renamed");
    const body = api.sent("PATCH", "/eval-cases/c1")[0]!.body as Record<string, unknown>;
    expect(Object.keys(body).sort()).toEqual(["expectations", "name", "note"]);
    expect(body.name).toBe("Renamed");
    expect(body.note).toBe("New note");
    expect(body.expectations).toEqual([
      CASE.expectations[0],
      { file: "src/b.ts", start_line: 1, end_line: 1, severity: null, category: null, title: null },
    ]);
    // Back in view mode.
    expect(screen.getByRole("button", { name: "Edit" })).toBeInTheDocument();
  });

  it("AC-18: removing an expectation is limited to 1 and an empty note is sent as null", async () => {
    const api = mockApi({ [GET]: () => ({ body: CASE }), [PATCH]: () => ({ body: CASE }) });
    renderWithProviders(<CaseDialog caseId="c1" onClose={() => {}} />);
    fireEvent.change(await openEdit(), { target: { value: "My case" } });
    expect(screen.getByRole("button", { name: "Remove expectation 1" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Note"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(api.sent("PATCH", "/eval-cases/c1")).toHaveLength(1));
    expect((api.sent("PATCH", "/eval-cases/c1")[0]!.body as { note: unknown }).note).toBeNull();
  });

  it("AC-18: Cancel leaves the case unchanged and sends nothing", async () => {
    const api = mockApi({ [GET]: () => ({ body: CASE }) });
    renderWithProviders(<CaseDialog caseId="c1" onClose={() => {}} />);
    fireEvent.change(await openEdit(), { target: { value: "Changed" } });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByText("Eval case · My case")).toBeInTheDocument();
    expect(api.sent("PATCH", "/eval-cases/c1")).toHaveLength(0);
  });

  it("AC-19: a rejected expectation is shown beside it and every edit is kept", async () => {
    mockApi({
      [GET]: () => ({ body: CASE }),
      [PATCH]: () => error(422, "validation_error", { expectation: 0, reason: "unknown_file" }),
    });
    renderWithProviders(<CaseDialog caseId="c1" onClose={() => {}} />);
    fireEvent.change(await openEdit(), { target: { value: "Edited name" } });
    fireEvent.change(screen.getByLabelText("File"), { target: { value: "nope.ts" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const group = await screen.findByRole("group", { name: "Expectation 1" });
    expect(await within(group).findByText("This file is not in the diff.")).toBeInTheDocument();
    expect(screen.getByLabelText("Name")).toHaveValue("Edited name");
    expect(screen.getByLabelText("File")).toHaveValue("nope.ts");
    expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
  });

  it("AC-16: a refetch of the case does not overwrite an edit in progress", async () => {
    let server = CASE;
    mockApi({ [GET]: () => ({ body: server }) });
    const { client } = renderWithProviders(<CaseDialog caseId="c1" onClose={() => {}} />);
    fireEvent.change(await openEdit(), { target: { value: "My unsaved edit" } });
    server = { ...CASE, name: "Changed elsewhere" };
    await act(async () => {
      await client.refetchQueries({ queryKey: ["agent-evals", "case"] });
    });
    expect(screen.getByLabelText("Name")).toHaveValue("My unsaved edit");
  });

  it("AC-93: after Save the focus stays inside the dialog, on Edit, not on <body>", async () => {
    // Save is removed when the edit ends; the focus it held must not fall to <body>.
    mockApi({ [GET]: () => ({ body: CASE }), [PATCH]: () => ({ body: { ...CASE, name: "Renamed" } }) });
    renderWithProviders(<CaseDialog caseId="c1" onClose={() => {}} />);
    fireEvent.change(await openEdit(), { target: { value: "Renamed" } });
    screen.getByRole("button", { name: "Save" }).focus();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await screen.findByText("Eval case · Renamed");
    await waitFor(() => expect(screen.getByRole("button", { name: "Edit" })).toHaveFocus());
  });

  it("AC-93: Save stays focused and enabled for the keyboard while it saves", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const api = mockApi({ [GET]: () => ({ body: CASE }), [PATCH]: async () => (await gate, { body: CASE }) });
    renderWithProviders(<CaseDialog caseId="c1" onClose={() => {}} />);
    await openEdit();
    screen.getByRole("button", { name: "Save" }).focus();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const busy = await screen.findByRole("button", { name: "Saving…" });
    expect(busy).not.toBeDisabled();
    expect(busy).toHaveAttribute("aria-disabled", "true");
    expect(busy).toHaveFocus();
    fireEvent.click(busy);
    expect(api.sent("PATCH", "/eval-cases/c1")).toHaveLength(1);
    release();
  });

  it("AC-93: after Confirm the focus stays inside the dialog, not on <body>", async () => {
    // Confirm goes away once the case is confirmed.
    let state: "draft" | "confirmed" = "draft";
    mockApi({
      [GET]: () => ({ body: { ...DRAFT, state } }),
      [CONFIRM]: () => ((state = "confirmed"), { body: { ...DRAFT, state } }),
    });
    renderWithProviders(<CaseDialog caseId="c1" onClose={() => {}} />);
    const confirm = await screen.findByRole("button", { name: "Confirm" });
    confirm.focus();
    fireEvent.click(confirm);
    await waitFor(() => expect(screen.queryByRole("button", { name: "Confirm" })).toBeNull());
    await waitFor(() => expect(screen.getByRole("dialog")).toContainElement(document.activeElement as HTMLElement));
    expect(document.activeElement).not.toBe(document.body);
  });

  it("AC-20: Confirm on a draft sets it to confirmed and the button goes away", async () => {
    const api = mockApi({ [GET]: () => ({ body: DRAFT }), [CONFIRM]: () => ({ body: { ...DRAFT, state: "confirmed" } }) });
    renderWithProviders(<CaseDialog caseId="c1" onClose={() => {}} />);
    fireEvent.click(await screen.findByRole("button", { name: "Confirm" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Confirm" })).toBeNull());
    expect(api.sent("POST", "/eval-cases/c1/confirm")).toHaveLength(1);
    expect(screen.getByText("Confirmed")).toBeInTheDocument();
    expect(screen.queryByText(/Draft: not part of full runs/)).toBeNull();
  });

  it("AC-21: nothing is sent before the question is answered; No keeps the case and the focus on Delete", async () => {
    const api = mockApi({ [GET]: () => ({ body: CASE }), [DELETE]: () => ({ body: { ok: true } }) });
    const onClose = vi.fn();
    renderWithProviders(<CaseDialog caseId="c1" onClose={onClose} />);
    fireEvent.click(await screen.findByRole("button", { name: "Delete" }));
    expect(screen.getByRole("group", { name: /Delete this eval case\?/ })).toBeInTheDocument();
    expect(api.sent("DELETE", "/eval-cases/c1")).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(api.sent("DELETE", "/eval-cases/c1")).toHaveLength(0);
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Delete" })).toHaveFocus();
  });

  it("AC-21: Escape on the question closes the question only, not the dialog", async () => {
    const api = mockApi({ [GET]: () => ({ body: CASE }) });
    const onClose = vi.fn();
    renderWithProviders(<CaseDialog caseId="c1" onClose={onClose} />);
    fireEvent.click(await screen.findByRole("button", { name: "Delete" }));
    const cancel = screen.getByRole("button", { name: "Cancel" });
    expect(cancel).toHaveFocus();
    fireEvent.keyDown(cancel, { key: "Escape" });
    expect(screen.queryByRole("group", { name: /Delete this eval case/ })).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    expect(api.sent("DELETE", "/eval-cases/c1")).toHaveLength(0);
    // The next Escape closes the dialog.
    fireEvent.keyDown(screen.getByRole("button", { name: "Delete" }), { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("AC-21: after Yes the case is deleted, then onDeleted and onClose run", async () => {
    const api = mockApi({ [GET]: () => ({ body: CASE }), [DELETE]: () => ({ body: { ok: true } }) });
    const order: string[] = [];
    renderWithProviders(
      <CaseDialog caseId="c1" onClose={() => order.push("close")} onDeleted={() => order.push("deleted")} />,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Delete" }));
    fireEvent.click(screen.getByRole("button", { name: "Yes, delete" }));
    await waitFor(() => expect(order).toEqual(["deleted", "close"]));
    expect(api.sent("DELETE", "/eval-cases/c1")).toHaveLength(1);
    // The closing dialog does not read the deleted case again.
    expect(api.sent("GET", "/eval-cases/c1")).toHaveLength(1);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("AC-21: a failed delete shows the reason and leaves the dialog open", async () => {
    mockApi({ [GET]: () => ({ body: CASE }), [DELETE]: () => error(500, "internal") });
    const onClose = vi.fn();
    renderWithProviders(<CaseDialog caseId="c1" onClose={onClose} />);
    fireEvent.click(await screen.findByRole("button", { name: "Delete" }));
    fireEvent.click(screen.getByRole("button", { name: "Yes, delete" }));
    expect(await screen.findByText("Something went wrong. Try again.")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Delete" })).toBeInTheDocument();
  });

  it("AC-93: a click or a key inside the dialog does not reach the card behind it", async () => {
    mockApi({ [GET]: () => ({ body: DRAFT }) });
    const card = vi.fn();
    const cardKey = vi.fn();
    const { container } = renderWithProviders(
      <div onClick={card} onKeyDown={cardKey}>
        <CaseDialog caseId="c1" onClose={() => {}} />
      </div>,
    );
    const edit = await screen.findByRole("button", { name: "Edit" });
    expect(container.contains(screen.getByRole("dialog"))).toBe(false);
    fireEvent.click(edit);
    fireEvent.click(screen.getByRole("dialog"));
    fireEvent.keyDown(screen.getByLabelText("Name"), { key: "d" });
    expect(card).not.toHaveBeenCalled();
    expect(cardKey).not.toHaveBeenCalled();
  });

  it("NFR-06: <script> and <img onerror> in the name, note, PR text and diff are text", async () => {
    mockApi({
      [GET]: () => ({
        body: {
          ...CASE,
          name: "<img src=x onerror=alert(1)>",
          note: "<script>alert(2)</script>",
          pr: { number: 7, title: "<b>bold</b>", author: "<i>ann</i>", body: "<img src=y onerror=alert(3)>" },
          diff: CASE.diff.replace("+b", "+<script>alert(4)</script>"),
        },
      }),
    });
    renderWithProviders(<CaseDialog caseId="c1" onClose={() => {}} />);
    expect(await screen.findByText("<script>alert(2)</script>")).toBeInTheDocument();
    expect(screen.getByText("<script>alert(4)</script>")).toBeInTheDocument();
    expect(document.body.querySelector("script")).toBeNull();
    expect(document.body.querySelector("img")).toBeNull();
    expect(document.body.querySelector("b, i")).toBeNull();
  });
});
