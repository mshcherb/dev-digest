import { describe, it, expect, afterEach, vi } from "vitest";
import React from "react";
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { AgentEvalCase, AgentEvalCasePreview } from "@devdigest/shared";
import { mockApi, renderWithProviders, type ApiReply } from "@/test/render";
import { CasePreviewDialog } from "./CasePreviewDialog";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const DIFF = "diff --git a/src/a.ts b/src/a.ts\n--- a/src/a.ts\n+++ b/src/a.ts\n@@ -1,2 +1,3 @@\n a\n+b\n c";

const PREVIEW: AgentEvalCasePreview = {
  finding_id: "f1",
  agent: { id: "ag1", name: "agent-1" },
  name: "Finding title",
  kind: "must_find",
  state: "confirmed",
  expectation: { file: "src/a.ts", start_line: 2, end_line: 2, severity: "warning", category: "bug", title: "Finding title" },
  pr: { number: 7, title: "PR title", author: "ann", body: "PR body" },
  diff: DIFF,
  diff_source: "clone",
  warnings: [],
};

const SAVED = {
  id: "c1",
  agent_id: "ag1",
  name: "x",
  kind: "must_find",
  state: "confirmed",
} as unknown as AgentEvalCase;

const error = (status: number, code: string, details?: unknown): ApiReply => ({
  status,
  body: { error: { code, message: "server text", ...(details ? { details } : {}) } },
});

const GET = "GET /findings/f1/eval-case";
const POST = "POST /findings/f1/eval-case";
const createButton = () => screen.getByRole("button", { name: /Create case|Creating/ });

describe("CasePreviewDialog", () => {
  it("AC-03: shows name, kind, expectation, PR title and the diff with the expected line marked, and stores nothing", async () => {
    const api = mockApi({ [GET]: () => ({ body: PREVIEW }) });
    renderWithProviders(<CasePreviewDialog findingId="f1" onClose={() => {}} />);
    expect(await screen.findByDisplayValue("Finding title")).toBeInTheDocument();
    expect(screen.getByText("PR title")).toBeInTheDocument();
    expect(screen.getByText(/Must find/)).toBeInTheDocument();
    expect(screen.getByLabelText("File")).toHaveValue("src/a.ts");
    expect(screen.getByLabelText("Start line")).toHaveValue(2);
    expect(screen.getByText("warning")).toBeInTheDocument();
    expect(document.querySelectorAll("[data-expected=true]")).toHaveLength(1);
    expect(screen.getByText("expected")).toBeInTheDocument();
    expect(api.sent("POST", "/findings/f1/eval-case")).toHaveLength(0);
  });

  it("AC-03: the dialog is rendered in document.body, outside the card that opened it", async () => {
    mockApi({ [GET]: () => ({ body: PREVIEW }) });
    const { container } = renderWithProviders(<CasePreviewDialog findingId="f1" onClose={() => {}} />);
    const dialog = await screen.findByRole("dialog");
    expect(container.contains(dialog)).toBe(false);
    expect(document.body.contains(dialog)).toBe(true);
  });

  it("AC-05: a draft preview says it must be confirmed before it runs", async () => {
    mockApi({ [GET]: () => ({ body: { ...PREVIEW, kind: "must_not_flag", state: "draft" } }) });
    renderWithProviders(<CasePreviewDialog findingId="f1" onClose={() => {}} />);
    expect(await screen.findByText(/Confirm it before it counts in a run/)).toBeInTheDocument();
    expect(screen.getByText(/Must not flag/)).toBeInTheDocument();
    expect(screen.getByText(/State: Draft/)).toBeInTheDocument();
  });

  it("AC-06: the saved values equal the edited ones", async () => {
    const api = mockApi({ [GET]: () => ({ body: PREVIEW }), [POST]: () => ({ status: 201, body: SAVED }) });
    const onCreated = vi.fn();
    const onClose = vi.fn();
    renderWithProviders(<CasePreviewDialog findingId="f1" onClose={onClose} onCreated={onCreated} />);
    const name = await screen.findByLabelText("Name");
    fireEvent.change(name, { target: { value: "My edited name" } });
    fireEvent.change(screen.getByLabelText("File"), { target: { value: "src/b.ts" } });
    fireEvent.change(screen.getByLabelText("Start line"), { target: { value: "1" } });
    fireEvent.change(screen.getByLabelText("End line"), { target: { value: "3" } });
    fireEvent.click(createButton());
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(api.sent("POST", "/findings/f1/eval-case")[0]!.body).toEqual({
      name: "My edited name",
      expectations: [{ file: "src/b.ts", start_line: 1, end_line: 3, severity: "warning", category: "bug", title: "Finding title" }],
    });
    expect(onCreated).toHaveBeenCalledWith(SAVED);
  });

  it("AC-16: while the preview loads the dialog says so and Create case is disabled", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    mockApi({ [GET]: async () => (await gate, { body: PREVIEW }) });
    renderWithProviders(<CasePreviewDialog findingId="f1" onClose={() => {}} />);
    expect(screen.getByText("Loading…")).toBeInTheDocument();
    expect(createButton()).toBeDisabled();
    release();
    await screen.findByDisplayValue("Finding title");
    expect(createButton()).toBeEnabled();
  });

  it("AC-16: a failed preview shows its reason with Retry, and Retry loads it", async () => {
    let fail = true;
    mockApi({ [GET]: () => (fail ? error(500, "internal", { secret: "provider says no" }) : { body: PREVIEW }) });
    renderWithProviders(<CasePreviewDialog findingId="f1" onClose={() => {}} />);
    const alert = await screen.findByRole("alert", {}, { timeout: 4000 });
    expect(alert).toHaveTextContent("Something went wrong. Try again.");
    expect(alert).not.toHaveTextContent("server text");
    expect(createButton()).toBeDisabled();
    fail = false;
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByDisplayValue("Finding title")).toBeInTheDocument();
  });

  it("AC-16: a failed save shows the reason, keeps every edit and lets the user save again", async () => {
    let attempts = 0;
    const api = mockApi({
      [GET]: () => ({ body: PREVIEW }),
      [POST]: () => (++attempts === 1 ? error(409, "eval_finding_not_decided") : { status: 201, body: SAVED }),
    });
    const onClose = vi.fn();
    renderWithProviders(<CasePreviewDialog findingId="f1" onClose={onClose} />);
    fireEvent.change(await screen.findByLabelText("Name"), { target: { value: "Edited" } });
    fireEvent.change(screen.getByLabelText("End line"), { target: { value: "3" } });
    fireEvent.click(createButton());
    expect(await screen.findByText("Accept or dismiss the finding before turning it into an eval case.")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Name")).toHaveValue("Edited");
    expect(screen.getByLabelText("End line")).toHaveValue(3);
    expect(createButton()).toBeEnabled();
    fireEvent.click(createButton());
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect((api.sent("POST", "/findings/f1/eval-case")[1]!.body as { name: string }).name).toBe("Edited");
  });

  it("AC-16: Create case is marked busy and labelled while the save is in flight, and a second click sends nothing", async () => {
    // `aria-disabled`, not `disabled`: a focused button that becomes disabled loses the focus (AC-93).
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const api = mockApi({ [GET]: () => ({ body: PREVIEW }), [POST]: async () => (await gate, { status: 201, body: SAVED }) });
    renderWithProviders(<CasePreviewDialog findingId="f1" onClose={() => {}} />);
    await screen.findByDisplayValue("Finding title");
    fireEvent.click(createButton());
    await waitFor(() => expect(screen.getByRole("button", { name: "Creating…" })).toHaveAttribute("aria-disabled", "true"));
    fireEvent.click(screen.getByRole("button", { name: "Creating…" }));
    expect(api.sent("POST", "/findings/f1/eval-case")).toHaveLength(1);
    release();
  });

  it("AC-93: Create case keeps the focus while it saves; after a failed save the focus is on the error line, never <body>", async () => {
    // The button the user pressed stays focused (not disabled) while it saves; a rejected save then
    // moves the focus to the error line (an error with no field of its own).
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    mockApi({ [GET]: () => ({ body: PREVIEW }), [POST]: async () => (await gate, error(500, "internal")) });
    renderWithProviders(<CasePreviewDialog findingId="f1" onClose={() => {}} />);
    await screen.findByDisplayValue("Finding title");
    createButton().focus();
    fireEvent.click(createButton());
    await waitFor(() => expect(createButton()).toHaveAccessibleName("Creating…"));
    expect(createButton()).not.toBeDisabled();
    expect(createButton()).toHaveFocus();
    release();
    const alert = await screen.findByRole("alert");
    expect(createButton()).toHaveAccessibleName("Create case");
    expect(alert).toHaveFocus();
  });

  it("AC-16: a refetch of the preview does not overwrite what the user edited", async () => {
    let name = "Finding title";
    const { client } = (mockApi({ [GET]: () => ({ body: { ...PREVIEW, name } }) }), renderWithProviders(
      <CasePreviewDialog findingId="f1" onClose={() => {}} />,
    ));
    const input = await screen.findByLabelText("Name");
    fireEvent.change(input, { target: { value: "My edit" } });
    name = "Changed on the server";
    await act(async () => {
      await client.refetchQueries({ queryKey: ["agent-evals", "preview"] });
    });
    expect(screen.getByLabelText("Name")).toHaveValue("My edit");
  });

  it("AC-90: each warning is shown, with the request to check the excerpt", async () => {
    mockApi({ [GET]: () => ({ body: { ...PREVIEW, warnings: ["stored_patches", "head_changed"] } }) });
    renderWithProviders(<CasePreviewDialog findingId="f1" onClose={() => {}} />);
    expect(await screen.findByText("The diff comes from the stored patches, not from a local clone.")).toBeInTheDocument();
    expect(screen.getByText("The pull request has new commits since the review.")).toBeInTheDocument();
    expect(screen.getByText(/Check the diff excerpt before you create the case/)).toBeInTheDocument();
  });

  it("AC-90: no warning, no warning text", async () => {
    mockApi({ [GET]: () => ({ body: PREVIEW }) });
    renderWithProviders(<CasePreviewDialog findingId="f1" onClose={() => {}} />);
    await screen.findByDisplayValue("Finding title");
    expect(screen.queryByText(/Check the diff excerpt/)).toBeNull();
  });

  it("AC-19: a rejected expectation shows its reason beside it", async () => {
    mockApi({
      [GET]: () => ({ body: PREVIEW }),
      [POST]: () => error(422, "validation_error", { expectation: 0, reason: "start_after_end" }),
    });
    renderWithProviders(<CasePreviewDialog findingId="f1" onClose={() => {}} />);
    await screen.findByDisplayValue("Finding title");
    fireEvent.click(createButton());
    const group = await screen.findByRole("group");
    expect(await within(group).findByText("The start line is after the end line.")).toBeInTheDocument();
  });

  it("AC-13: a 409 eval_case_exists offers a link to the existing case", async () => {
    mockApi({
      [GET]: () => ({ body: PREVIEW }),
      [POST]: () => error(409, "eval_case_exists", { case_id: "case-9" }),
    });
    renderWithProviders(<CasePreviewDialog findingId="f1" onClose={() => {}} />);
    await screen.findByDisplayValue("Finding title");
    fireEvent.click(createButton());
    const link = await screen.findByRole("link", { name: "View the existing case" });
    expect(link).toHaveAttribute("href", "/agents/ag1?tab=evals&case=case-9");
    expect(screen.getByText("An eval case for this finding already exists.")).toBeInTheDocument();
    // AC-93: it looks like a link, as the other links of the app do.
    expect(link.style.textDecoration).toBe("underline");
    expect(link.style.color).toBe("var(--accent-text)");
  });

  it("AC-93: a click or a key inside the dialog does not reach the card behind it, Escape closes it", async () => {
    mockApi({ [GET]: () => ({ body: PREVIEW }) });
    const card = vi.fn();
    const cardKey = vi.fn();
    const onClose = vi.fn();
    renderWithProviders(
      <div onClick={card} onKeyDown={cardKey}>
        <CasePreviewDialog findingId="f1" onClose={onClose} />
      </div>,
    );
    const name = await screen.findByLabelText("Name");
    fireEvent.click(name);
    fireEvent.click(screen.getByRole("dialog"));
    fireEvent.mouseDown(name);
    fireEvent.keyDown(name, { key: "a" });
    fireEvent.keyDown(name, { key: "Enter" });
    expect(card).not.toHaveBeenCalled();
    expect(cardKey).not.toHaveBeenCalled();
    fireEvent.keyDown(name, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("AC-93: a key typed inside the dialog does not reach a window shortcut", async () => {
    mockApi({ [GET]: () => ({ body: PREVIEW }) });
    const shortcut = vi.fn();
    window.addEventListener("keydown", shortcut);
    renderWithProviders(<CasePreviewDialog findingId="f1" onClose={() => {}} />);
    fireEvent.keyDown(await screen.findByRole("button", { name: "Cancel" }), { key: "a" });
    window.removeEventListener("keydown", shortcut);
    expect(shortcut).not.toHaveBeenCalled();
  });

  it("NFR-06: <script> and <img onerror> in the name, PR title and expectation are text", async () => {
    mockApi({
      [GET]: () => ({
        body: {
          ...PREVIEW,
          name: "<img src=x onerror=alert(1)>",
          pr: { ...PREVIEW.pr, title: "<script>alert(1)</script>", author: "<b>ann</b>" },
          expectation: { ...PREVIEW.expectation, title: "<img src=y onerror=alert(2)>" },
        },
      }),
    });
    renderWithProviders(<CasePreviewDialog findingId="f1" onClose={() => {}} />);
    expect(await screen.findByText("<script>alert(1)</script>")).toBeInTheDocument();
    expect(document.body.querySelector("script")).toBeNull();
    expect(document.body.querySelector("img")).toBeNull();
    expect(document.body.querySelector("b")).toBeNull();
    expect(screen.getByText("<img src=y onerror=alert(2)>")).toBeInTheDocument();
  });
});
