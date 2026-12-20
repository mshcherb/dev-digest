/* A rejected save in the three editors: the first error is brought into view inside the dialog body and
   the focus moves to the field it belongs to; an error goes when the part it names changes; an empty
   expectation file is stopped before the request. */
import { describe, it, expect, afterEach, vi } from "vitest";
import React from "react";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import type { AgentEvalCase, AgentEvalCasePreview } from "@devdigest/shared";
import { mockApi, renderWithProviders, type ApiReply } from "@/test/render";
import { CaseDialog, CasePreviewDialog, NewCaseDialog } from "@/components/eval-case";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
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
  pr: { number: 7, title: "PR title", author: null, body: null },
  diff: DIFF,
  diff_source: "clone",
  warnings: [],
};
const reject = (status: number, code: string, details?: unknown): ApiReply => ({
  status,
  body: { error: { code, message: "server text", ...(details ? { details } : {}) } },
});
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const NO_HUNK = "No changed line lies in this range.";
const NO_FILE = "The diff has no readable file with a hunk. Paste a unified diff with at least one changed file.";

function newCase(post: () => ApiReply) {
  const api = mockApi({ "POST /agents/ag1/eval-cases": post });
  renderWithProviders(<NewCaseDialog agentId="ag1" onClose={() => undefined} onCreated={() => undefined} />);
  type("Name", "By hand");
  type("Unified diff", DIFF);
  type("File", "src/a.ts");
  type("Start line", "2");
  type("End line", "2");
  return api;
}
const create = () => fireEvent.click(screen.getByRole("button", { name: "Create case" }));

async function editCase(patch: () => ApiReply) {
  const api = mockApi({ "GET /eval-cases/c1": () => ({ body: CASE }), "PATCH /eval-cases/c1": patch });
  renderWithProviders(<CaseDialog caseId="c1" onClose={() => undefined} />);
  await screen.findByText("Eval case · My case");
  fireEvent.click(screen.getByRole("button", { name: "Edit" }));
  await screen.findByLabelText("Name");
  return api;
}
const save = () => fireEvent.click(screen.getByRole("button", { name: "Save" }));

describe("a rejected save moves the focus to the error", () => {
  it("AC-83: a rejected expectation puts the focus on its line field and scrolls the dialog body, not the page", async () => {
    // The dialog body is a scroll box; the message lies below its visible part.
    const into = vi.fn();
    Element.prototype.scrollIntoView = into;
    newCase(() => reject(422, "validation_error", { expectation: 0, reason: "no_hunk_line" }));
    const box = screen.getByLabelText("Unified diff").closest("div[style*='overflow']") as HTMLElement;
    box.style.overflowY = "auto"; // jsdom does not expand the `overflow` shorthand of the Modal body
    Object.defineProperty(box, "scrollHeight", { value: 1500, configurable: true });
    Object.defineProperty(box, "clientHeight", { value: 400, configurable: true });
    const at = (top: number, bottom: number) => ({ top, bottom, left: 0, right: 0, width: 0, height: bottom - top, x: 0, y: top, toJSON: () => ({}) });
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      if (this === box) return at(100, 500);
      if (this.getAttribute("role") === "alert") return at(900, 920); // below the visible part of the box
      if (this.id.endsWith("-start")) return at(300, 330);
      return at(0, 0);
    });
    create();
    const alert = await screen.findByText(NO_HUNK);
    // 920 - 500 + margin: the message ends at the bottom edge of the box
    await waitFor(() => expect(box.scrollTop).toBe(432));
    expect(document.activeElement).toBe(screen.getByLabelText("Start line"));
    expect(screen.getByLabelText("Start line")).toHaveAttribute("aria-describedby", alert.id);
    expect(into).not.toHaveBeenCalled();
  });

  it("AC-82: a rejected diff puts the focus on the diff text box", async () => {
    newCase(() => reject(422, "validation_error", { reason: "no_readable_file" }));
    create();
    await screen.findByText(NO_FILE);
    expect(document.activeElement).toBe(screen.getByLabelText("Unified diff"));
  });

  it("AC-81: an error that names no field puts the focus on the error line", async () => {
    newCase(() => reject(500, "internal"));
    create();
    const alert = await screen.findByText("Something went wrong. Try again.");
    expect(document.activeElement).toBe(alert);
  });

  it("AC-83: the editor of a saved case does the same for an expectation that lost its hunk", async () => {
    await editCase(() => reject(422, "validation_error", { expectation: 0, reason: "unknown_file" }));
    type("Name", "Edited");
    save();
    await screen.findByText("This file is not in the diff.");
    expect(document.activeElement).toBe(screen.getByLabelText("File"));
  });

  it("AC-19: the preview dialog does the same", async () => {
    mockApi({
      "GET /findings/f1/eval-case": () => ({ body: PREVIEW }),
      "POST /findings/f1/eval-case": () => reject(422, "validation_error", { expectation: 0, reason: "start_after_end" }),
    });
    renderWithProviders(<CasePreviewDialog findingId="f1" onClose={() => undefined} />);
    await screen.findByDisplayValue("Finding title");
    fireEvent.click(screen.getByRole("button", { name: "Create case" }));
    await screen.findByText("The start line is after the end line.");
    expect(document.activeElement).toBe(screen.getByLabelText("Start line"));
  });
});

describe("an error goes when the part it names changes", () => {
  it("AC-82: a diff error disappears when the diff changes, with the rest of the form kept", async () => {
    await editCase(() => reject(422, "validation_error", { reason: "no_readable_file" }));
    type("Unified diff", "x\n@@ -1 +1 @@");
    save();
    await screen.findByText(NO_FILE);
    type("Unified diff", DIFF);
    expect(screen.queryByText(NO_FILE)).toBeNull();
    expect(screen.getByLabelText("Unified diff")).not.toHaveAttribute("aria-invalid");
  });

  it("AC-83: an expectation error stays while another field changes, and goes when that expectation changes", async () => {
    await editCase(() => reject(422, "validation_error", { expectation: 0, reason: "no_hunk_line" }));
    save();
    await screen.findByText(NO_HUNK);
    type("Name", "Another name");
    expect(screen.getByText(NO_HUNK)).toBeInTheDocument();
    type("End line", "3");
    expect(screen.queryByText(NO_HUNK)).toBeNull();
  });

  it("AC-83: an expectation error also goes when the diff it was checked against changes", async () => {
    await editCase(() => reject(422, "validation_error", { expectation: 0, reason: "no_hunk_line" }));
    type("Unified diff", `${DIFF}\n d`);
    save();
    await screen.findByText(NO_HUNK);
    type("Unified diff", DIFF);
    expect(screen.queryByText(NO_HUNK)).toBeNull();
  });

  it("AC-83: the same in the creation dialog", async () => {
    newCase(() => reject(422, "validation_error", { expectation: 0, reason: "no_hunk_line" }));
    create();
    await screen.findByText(NO_HUNK);
    type("Start line", "1");
    expect(screen.queryByText(NO_HUNK)).toBeNull();
  });

  it("AC-19: the same in the preview dialog", async () => {
    mockApi({
      "GET /findings/f1/eval-case": () => ({ body: PREVIEW }),
      "POST /findings/f1/eval-case": () => reject(422, "validation_error", { expectation: 0, reason: "start_after_end" }),
    });
    renderWithProviders(<CasePreviewDialog findingId="f1" onClose={() => undefined} />);
    await screen.findByDisplayValue("Finding title");
    fireEvent.click(screen.getByRole("button", { name: "Create case" }));
    await screen.findByText("The start line is after the end line.");
    type("Start line", "1");
    expect(screen.queryByText("The start line is after the end line.")).toBeNull();
  });
});

describe("an empty expectation file is stopped in the client", () => {
  const EMPTY = "Enter the path of the file this expectation is about.";

  it("AC-83: create: no request, a message beside the field, the focus on it", async () => {
    const api = newCase(() => reject(500, "internal"));
    type("File", "  ");
    create();
    const alert = await screen.findByText(EMPTY);
    expect(alert.closest("fieldset")).not.toBeNull();
    expect(api.sent("POST", "/agents/ag1/eval-cases")).toHaveLength(0);
    expect(document.activeElement).toBe(screen.getByLabelText("File"));
    // Typing a file takes the message away.
    type("File", "src/a.ts");
    expect(screen.queryByText(EMPTY)).toBeNull();
  });

  it("AC-83: edit: no request, a message beside the field", async () => {
    const api = await editCase(() => reject(500, "internal"));
    type("File", "");
    save();
    await screen.findByText(EMPTY);
    expect(api.sent("PATCH", "/eval-cases/c1")).toHaveLength(0);
    expect(document.activeElement).toBe(screen.getByLabelText("File"));
  });

  it("AC-19: preview: no request, a message beside the field", async () => {
    const api = mockApi({
      "GET /findings/f1/eval-case": () => ({ body: PREVIEW }),
      "POST /findings/f1/eval-case": () => reject(500, "internal"),
    });
    renderWithProviders(<CasePreviewDialog findingId="f1" onClose={() => undefined} />);
    await screen.findByDisplayValue("Finding title");
    type("File", "");
    fireEvent.click(screen.getByRole("button", { name: "Create case" }));
    await screen.findByText(EMPTY);
    expect(api.sent("POST", "/findings/f1/eval-case")).toHaveLength(0);
  });
});
