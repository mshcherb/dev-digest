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

/* ---- Case Editor: diff and PR text edits, manual cases, "Run case" (G26) ---- */

const MANUAL: AgentEvalCase = {
  ...CASE,
  pr: { number: null, title: "", author: null, body: null },
  note: null,
  provenance: null,
};
const RUNS = "GET /agents/ag1/eval-runs";
const CASES = "GET /agents/ag1/eval-cases";
const NEW_DIFF = "diff --git a/src/b.ts b/src/b.ts\n--- a/src/b.ts\n+++ b/src/b.ts\n@@ -1 +1,2 @@\n x\n+y";
// A paste without the `diff --git` line; the server adds it when it saves.
const PASTED = NEW_DIFF.split("\n").slice(1).join("\n");
const runList = (status: "running" | "completed") => ({
  body: { runs: [{ id: "r1", status }], usable: [], newer_full: null },
});
const caseList = (latest: unknown) => ({
  body: { cases: [{ ...CASE, diff: undefined, pr: undefined, latest }], confirmed: 1, passing: 0 },
});
const RESULT = { run_id: "r1", status: "scored", error_reason: null, passed: true, expected: 1, got: 1, edited_since: false, started_at: "2026-12-17T12:00:00.000Z" };

describe("CaseDialog: Case Editor", () => {
  it("AC-83: an untouched diff and PR text are not sent; a changed diff is, and the saved case shows what the server kept", async () => {
    const api = mockApi({
      [GET]: () => ({ body: CASE }),
      [PATCH]: (req) => ({ body: (req.body as { diff?: string }).diff ? { ...CASE, diff: NEW_DIFF } : CASE }),
    });
    renderWithProviders(<CaseDialog caseId="c1" onClose={() => {}} />);
    fireEvent.change(await openEdit(), { target: { value: "Renamed" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(api.sent("PATCH", "/eval-cases/c1")).toHaveLength(1));
    const first = api.sent("PATCH", "/eval-cases/c1")[0]!.body as Record<string, unknown>;
    expect(first).not.toHaveProperty("diff");
    expect(first).not.toHaveProperty("pr_title");
    expect(first).not.toHaveProperty("pr_body");

    await screen.findByRole("button", { name: "Edit" });
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(await screen.findByLabelText("Unified diff"), { target: { value: PASTED } });
    fireEvent.change(screen.getByLabelText("PR title (optional)"), { target: { value: "New title" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(api.sent("PATCH", "/eval-cases/c1")).toHaveLength(2));
    expect(api.sent("PATCH", "/eval-cases/c1")[1]!.body).toMatchObject({ diff: PASTED, pr_title: "New title" });
    expect(api.sent("PATCH", "/eval-cases/c1")[1]!.body).not.toHaveProperty("pr_body");
    // The view shows the diff the server returned.
    expect(await screen.findByRole("heading", { name: "src/b.ts" })).toBeInTheDocument();
  });

  it("AC-82: a diff the server cannot read is explained under the diff and every edit is kept", async () => {
    mockApi({
      [GET]: () => ({ body: CASE }),
      [PATCH]: () => error(422, "validation_error", { reason: "too_many_files", max: 5 }),
    });
    renderWithProviders(<CaseDialog caseId="c1" onClose={() => {}} />);
    fireEvent.change(await openEdit(), { target: { value: "Edited name" } });
    fireEvent.change(screen.getByLabelText("Unified diff"), { target: { value: "x\n@@ -1 +1 @@" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("The diff has more than 5 files. Keep at most 5.")).toBeInTheDocument();
    expect(screen.getByLabelText("Unified diff")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText("Name")).toHaveValue("Edited name");
    expect(screen.getByLabelText("Unified diff")).toHaveValue("x\n@@ -1 +1 @@");
    expect(screen.queryByText("server text")).toBeNull();
  });

  it("AC-83: after a diff edit, an expectation that lost its hunk is shown beside it and the edits stay", async () => {
    mockApi({
      [GET]: () => ({ body: CASE }),
      [PATCH]: () => error(422, "validation_error", { expectation: 0, reason: "no_hunk_line" }),
    });
    renderWithProviders(<CaseDialog caseId="c1" onClose={() => {}} />);
    fireEvent.change(await openEdit(), { target: { value: "Edited name" } });
    fireEvent.change(screen.getByLabelText("Unified diff"), { target: { value: NEW_DIFF } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const alert = await screen.findByText("No changed line lies in this range.");
    expect(alert.closest("fieldset")).not.toBeNull();
    expect(screen.getByLabelText("Name")).toHaveValue("Edited name");
    expect(screen.getByLabelText("Unified diff")).toHaveValue(NEW_DIFF);
  });

  it("AC-82: the kind of a saved case is text in edit mode, not a control", async () => {
    mockApi({ [GET]: () => ({ body: CASE }) });
    renderWithProviders(<CaseDialog caseId="c1" onClose={() => {}} />);
    await openEdit();
    expect(screen.queryByLabelText("Kind")).toBeNull();
    expect(screen.getByText("Must find")).toBeInTheDocument();
  });

  it("AC-81: a case written by hand has no provenance and no PR title: the dialog says so, never '#null' or a blank", async () => {
    mockApi({ [GET]: () => ({ body: MANUAL }) });
    renderWithProviders(<CaseDialog caseId="c1" onClose={() => {}} />);
    expect(await screen.findByText("No PR title")).toBeInTheDocument();
    expect(screen.getByText("Written by hand: no pull request or finding stands behind this case.")).toBeInTheDocument();
    expect(screen.queryByText(/#null/)).toBeNull();
    expect(screen.queryByText(/Made from/)).toBeNull();
    cleanup();
    mockApi({ [GET]: () => ({ body: { ...MANUAL, pr: { ...MANUAL.pr, number: 12 } } }) });
    renderWithProviders(<CaseDialog caseId="c1" onClose={() => {}} />);
    expect(await screen.findByText("PR #12")).toBeInTheDocument();
  });

  it("AC-93: the dialog exposes whether the open edit has unsaved changes", async () => {
    mockApi({ [GET]: () => ({ body: CASE }) });
    renderWithProviders(<CaseDialog caseId="c1" onClose={() => {}} />);
    const name = await openEdit();
    const marked = () => document.querySelector("[data-unsaved]") != null;
    expect(marked()).toBe(false);
    fireEvent.change(name, { target: { value: "Changed" } });
    expect(marked()).toBe(true);
    fireEvent.change(name, { target: { value: "My case" } });
    expect(marked()).toBe(false);
    fireEvent.change(screen.getByLabelText("Unified diff"), { target: { value: CASE.diff + "\n" } });
    expect(marked()).toBe(true);
  });

  it("AC-96: Run case of a saved confirmed case asks the caller to start a single run and shows the latest result", async () => {
    mockApi({ [GET]: () => ({ body: CASE }), [RUNS]: () => runList("completed"), [CASES]: () => caseList(RESULT) });
    const onRunCase = vi.fn();
    renderWithProviders(<CaseDialog caseId="c1" onClose={() => {}} onRunCase={onRunCase} />);
    expect(await screen.findByText("Passed · expected 1, got 1")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open run" })).toHaveAttribute("href", "/eval/runs/r1");
    const button = screen.getByRole("button", { name: "Run case" });
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(button);
    expect(onRunCase).toHaveBeenCalledTimes(1);
    expect(onRunCase.mock.calls[0]![0]).toMatchObject({ id: "c1", name: "My case" });
  });

  it("AC-96: a case that never ran says so, an error result says why, an edited one says it was edited", async () => {
    mockApi({ [GET]: () => ({ body: CASE }), [RUNS]: () => runList("completed"), [CASES]: () => caseList(null) });
    renderWithProviders(<CaseDialog caseId="c1" onClose={() => {}} onRunCase={() => {}} />);
    expect(await screen.findByText("never run")).toBeInTheDocument();
    cleanup();
    mockApi({
      [GET]: () => ({ body: CASE }),
      [RUNS]: () => runList("completed"),
      [CASES]: () => caseList({ ...RESULT, status: "error", error_reason: "timeout", passed: null, expected: null, got: null, edited_since: true }),
    });
    renderWithProviders(<CaseDialog caseId="c1" onClose={() => {}} onRunCase={() => {}} />);
    expect(await screen.findByText("Error · The model did not answer in time.")).toBeInTheDocument();
    expect(screen.getByText("Edited since last result")).toBeInTheDocument();
  });

  it("AC-96: Run case is unavailable for a draft, and the dialog says why in text", async () => {
    mockApi({ [GET]: () => ({ body: DRAFT }), [RUNS]: () => runList("completed"), [CASES]: () => caseList(null) });
    const onRunCase = vi.fn();
    renderWithProviders(<CaseDialog caseId="c1" onClose={() => {}} onRunCase={onRunCase} />);
    const button = await screen.findByRole("button", { name: "Run case" });
    expect(button).toBeDisabled();
    expect(screen.getByText("Confirm this case before it can run.")).toBeInTheDocument();
    expect(button).toHaveAccessibleDescription("Confirm this case before it can run.");
    fireEvent.click(button);
    expect(onRunCase).not.toHaveBeenCalled();
    // A draft has no latest result to show.
    expect(screen.queryByText("Latest result")).toBeNull();
  });

  it("AC-96: Run case is unavailable while the edit has unsaved changes, and back once they are undone", async () => {
    mockApi({ [GET]: () => ({ body: CASE }), [RUNS]: () => runList("completed"), [CASES]: () => caseList(null) });
    const onRunCase = vi.fn();
    renderWithProviders(<CaseDialog caseId="c1" onClose={() => {}} onRunCase={onRunCase} />);
    const name = await openEdit();
    const button = screen.getByRole("button", { name: "Run case" });
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.change(name, { target: { value: "Changed" } });
    expect(button).toBeDisabled();
    expect(screen.getByText("Save or discard your edits first: a run uses the saved case.")).toBeInTheDocument();
    fireEvent.click(button);
    expect(onRunCase).not.toHaveBeenCalled();
    fireEvent.change(name, { target: { value: "My case" } });
    expect(button).toBeEnabled();
    expect(screen.queryByText(/Save or discard your edits first/)).toBeNull();
  });

  it("AC-96: while a run is in progress Run case is off and the dialog says so; the result shows after the run ends", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let status: "running" | "completed" = "running";
    let latest: unknown = null;
    mockApi({ [GET]: () => ({ body: CASE }), [RUNS]: () => runList(status), [CASES]: () => caseList(latest) });
    renderWithProviders(<CaseDialog caseId="c1" onClose={() => {}} onRunCase={() => {}} />);
    expect(await screen.findByText("A run is in progress. The result appears here when it ends.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Run case" })).toBeDisabled();
    expect(screen.getByText("A run is in progress.")).toBeInTheDocument();
    status = "completed";
    latest = RESULT;
    await act(() => vi.advanceTimersByTimeAsync(2100));
    expect(await screen.findByText("Passed · expected 1, got 1")).toBeInTheDocument();
    expect(screen.queryByText("A run is in progress. The result appears here when it ends.")).toBeNull();
    await waitFor(() => expect(screen.getByRole("button", { name: "Run case" })).toBeEnabled());
    vi.useRealTimers();
  });

  it("AC-96: without an opener for runs there is no Run case button", async () => {
    mockApi({ [GET]: () => ({ body: CASE }), [RUNS]: () => runList("completed"), [CASES]: () => caseList(null) });
    renderWithProviders(<CaseDialog caseId="c1" onClose={() => {}} />);
    await screen.findByText("Eval case · My case");
    expect(screen.queryByRole("button", { name: "Run case" })).toBeNull();
  });

  it("AC-96: if the run state cannot be read, Run case stays off and says so", async () => {
    mockApi({ [GET]: () => ({ body: CASE }), [RUNS]: () => error(500, "internal"), [CASES]: () => caseList(null) });
    renderWithProviders(<CaseDialog caseId="c1" onClose={() => {}} onRunCase={() => {}} />);
    expect(await screen.findByText("The state of the agent's runs could not be read, so this case cannot run.", {}, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Run case" })).toBeDisabled();
  });
});
