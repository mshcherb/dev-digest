/* The eval-case action of a finding card through the real hooks: when it is offered, why not,
   and how it turns into a link once a case exists. */
import { describe, it, expect, afterEach, vi } from "vitest";
import React from "react";
import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import type { AgentEvalCase, AgentEvalCasePreview, FindingRecord } from "@devdigest/shared";
import { mockApi, renderWithProviders, type ApiReply } from "@/test/render";
import { FindingCard } from "@/components/finding-card";
import { EvalCaseAction } from "./EvalCaseAction";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const DECIDED = "2026-12-17T10:00:00Z";
const finding = (extra: Partial<FindingRecord> = {}): FindingRecord => ({
  id: "f1",
  severity: "CRITICAL",
  category: "security",
  title: "Hardcoded secret",
  file: "src/config.ts",
  start_line: 11,
  end_line: 11,
  rationale: "A secret is committed.",
  suggestion: null,
  confidence: 0.95,
  kind: "finding",
  trifecta_components: null,
  evidence: null,
  review_id: "r1",
  accepted_at: null,
  dismissed_at: null,
  ...extra,
});

const PREVIEW: AgentEvalCasePreview = {
  finding_id: "f1",
  agent: { id: "ag1", name: "agent-1" },
  name: "Hardcoded secret",
  kind: "must_find",
  state: "confirmed",
  expectation: { file: "src/config.ts", start_line: 11, end_line: 11, severity: "CRITICAL", category: "security", title: "Hardcoded secret" },
  pr: { number: 7, title: "PR title", author: "ann", body: null },
  diff: "diff --git a/src/config.ts b/src/config.ts\n--- a/src/config.ts\n+++ b/src/config.ts\n@@ -1 +1 @@\n+x",
  diff_source: "clone",
  warnings: [],
};
const SAVED = { id: "case-1", agent_id: "ag1", name: "x", kind: "must_find", state: "confirmed" } as unknown as AgentEvalCase;
const ENTRY = { finding_id: "f1", case_id: "case-1", agent_id: "ag1" };

const CASES = "GET /pulls/pr1/eval-cases";
const PREVIEW_GET = "GET /findings/f1/eval-case";
const CREATE = "POST /findings/f1/eval-case";
const noCases = (): ApiReply => ({ body: { cases: [] } });

function show(f: FindingRecord, { agentExists = true, routes = {} }: { agentExists?: boolean; routes?: Record<string, () => ApiReply | Promise<ApiReply>> } = {}) {
  const http = mockApi({ [CASES]: noCases, [PREVIEW_GET]: () => ({ body: PREVIEW }), ...routes });
  const view = renderWithProviders(<EvalCaseAction finding={f} agentExists={agentExists} prId="pr1" />);
  return { http, ...view };
}
const turnInto = () => screen.getByRole("button", { name: "Turn into eval case" });

describe("EvalCaseAction", () => {
  it("AC-01: the enabled action is a secondary button; the disabled one of an undecided card keeps the ghost look", async () => {
    // Secondary reads as stronger than ghost: text-primary on an elevated background.
    const { unmount } = show(finding({ accepted_at: DECIDED }));
    await waitFor(() => expect(turnInto()).toBeEnabled());
    expect(turnInto().style.color).toBe("var(--text-primary)");
    expect(turnInto().style.background).toBe("var(--bg-elevated)");
    unmount();
    show(finding());
    expect(turnInto()).toBeDisabled();
    expect(turnInto().style.color).toBe("var(--text-secondary)");
    expect(turnInto().style.background).toBe("transparent");
  });

  it.each([
    ["accepted", { accepted_at: DECIDED }],
    ["dismissed", { dismissed_at: DECIDED }],
  ])("AC-01: an %s finding offers an enabled Turn into eval case", async (_name, extra) => {
    show(finding(extra));
    await waitFor(() => expect(turnInto()).toBeEnabled());
  });

  it("AC-02: a finding that is neither accepted nor dismissed shows the reason as text", async () => {
    const { http } = show(finding());
    expect(turnInto()).toBeDisabled();
    expect(
      screen.getByText("Accept or dismiss this finding first to turn it into an eval case."),
    ).toBeVisible();
    fireEvent.click(turnInto());
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(http.sent("GET", "/findings/f1/eval-case")).toHaveLength(0);
  });

  it("AC-02: a review without an existing agent shows the reason as text", async () => {
    show(finding({ accepted_at: DECIDED }), { agentExists: false });
    expect(turnInto()).toBeDisabled();
    expect(
      screen.getByText("The agent that produced this finding no longer exists, so no eval case can be made."),
    ).toBeVisible();
  });

  it("AC-02: while the cases are loading the action is disabled and says so", async () => {
    let release: (r: ApiReply) => void = () => {};
    const gate = new Promise<ApiReply>((r) => (release = r));
    show(finding({ accepted_at: DECIDED }), { routes: { [CASES]: () => gate } });
    expect(turnInto()).toBeDisabled();
    expect(screen.getByText("Checking whether an eval case exists…")).toBeVisible();
    release(noCases());
    await waitFor(() => expect(turnInto()).toBeEnabled());
    expect(screen.queryByText("Checking whether an eval case exists…")).toBeNull();
  });

  it("AC-02: when the cases cannot be read the action says so and Retry reads them again", async () => {
    let fail = true;
    show(finding({ accepted_at: DECIDED }), {
      routes: { [CASES]: () => (fail ? { status: 500, body: { error: { code: "internal", message: "Boom" } } } : noCases()) },
    });
    expect(await screen.findByText("Could not check whether an eval case exists.")).toBeVisible();
    expect(turnInto()).toBeDisabled();
    fail = false;
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(turnInto()).toBeEnabled());
  });

  it("AC-13: a finding with a case shows View eval case linking to that case", async () => {
    show(finding({ accepted_at: DECIDED }), { routes: { [CASES]: () => ({ body: { cases: [ENTRY] } }) } });
    const link = await screen.findByRole("link", { name: "View eval case" });
    expect(link).toHaveAttribute("href", "/agents/ag1?tab=evals&case=case-1");
    expect(screen.queryByRole("button", { name: "Turn into eval case" })).toBeNull();
  });

  it("AC-13: a case for another finding does not change this card", async () => {
    show(finding({ accepted_at: DECIDED }), {
      routes: { [CASES]: () => ({ body: { cases: [{ ...ENTRY, finding_id: "other" }] } }) },
    });
    await waitFor(() => expect(turnInto()).toBeEnabled());
    expect(screen.queryByRole("link", { name: "View eval case" })).toBeNull();
  });

  it("AC-13: a case stays reachable after the decision was reset", async () => {
    show(finding(), { routes: { [CASES]: () => ({ body: { cases: [ENTRY] } }) } });
    expect(await screen.findByRole("link", { name: "View eval case" })).toBeVisible();
  });

  it("AC-03: activating the action opens the preview and stores nothing", async () => {
    const { http } = show(finding({ accepted_at: DECIDED }));
    await waitFor(() => expect(turnInto()).toBeEnabled());
    fireEvent.click(turnInto());
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    await screen.findByLabelText("Name");
    expect(http.sent("GET", "/findings/f1/eval-case")).toHaveLength(1);
    expect(http.sent("POST", "/findings/f1/eval-case")).toHaveLength(0);
  });

  it("AC-03: closing the preview with Escape returns the focus to the action", async () => {
    show(finding({ accepted_at: DECIDED }));
    await waitFor(() => expect(turnInto()).toBeEnabled());
    const button = turnInto();
    button.focus();
    fireEvent.click(button);
    await screen.findByRole("dialog");
    fireEvent.keyDown(document.body, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(button).toHaveFocus();
  });

  it("AC-13: after a save the action becomes the link without a reload and takes the focus", async () => {
    let saved = false;
    show(finding({ accepted_at: DECIDED }), {
      routes: {
        [CASES]: () => ({ body: { cases: saved ? [ENTRY] : [] } }),
        [CREATE]: () => ((saved = true), { status: 201, body: SAVED }),
      },
    });
    await waitFor(() => expect(turnInto()).toBeEnabled());
    turnInto().focus();
    fireEvent.click(turnInto());
    await screen.findByLabelText("Name");
    fireEvent.click(screen.getByRole("button", { name: /Create case/ }));
    const link = await screen.findByRole("link", { name: "View eval case" });
    expect(link).toHaveAttribute("href", "/agents/ag1?tab=evals&case=case-1");
    await waitFor(() => expect(link).toHaveFocus());
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("AC-16: a 409 eval_case_exists keeps the preview open with the edit, the error and the link to the case", async () => {
    // The refetch of the PR cases now lists the case; the card shows the link, the dialog stays.
    let exists = false;
    show(finding({ accepted_at: DECIDED }), {
      routes: {
        [CASES]: () => ({ body: { cases: exists ? [ENTRY] : [] } }),
        [CREATE]: () => (
          (exists = true),
          { status: 409, body: { error: { code: "eval_case_exists", message: "x", details: { case_id: "case-1" } } } }
        ),
      },
    });
    await waitFor(() => expect(turnInto()).toBeEnabled());
    fireEvent.click(turnInto());
    fireEvent.change(await screen.findByLabelText("Name"), { target: { value: "My edit" } });
    fireEvent.click(screen.getByRole("button", { name: /Create case/ }));
    // Both links exist: the card's and the dialog's.
    await waitFor(() => expect(screen.getAllByRole("link", { name: /View (the existing|eval) case/ })).toHaveLength(2));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByLabelText("Name")).toHaveValue("My edit");
    expect(screen.getByText("An eval case for this finding already exists.")).toBeInTheDocument();
    // Closing it is the user's act. The edit was not saved, so it asks first; then the focus goes to
    // the link that replaced the button.
    fireEvent.keyDown(document.body, { key: "Escape" });
    fireEvent.click(await screen.findByRole("button", { name: "Discard changes" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(screen.getByRole("link", { name: "View eval case" })).toHaveFocus());
  });

  it("AC-16: the preview stays open when the decision is reset or the cases cannot be read meanwhile", async () => {
    // Other reasons the action row used to swap its content under an open dialog.
    let fail = false;
    const f = finding({ accepted_at: DECIDED });
    mockApi({
      [CASES]: () => (fail ? { status: 500, body: { error: { code: "internal", message: "Boom" } } } : noCases()),
      [PREVIEW_GET]: () => ({ body: PREVIEW }),
    });
    let setProps!: (p: { finding: FindingRecord; agentExists: boolean }) => void;
    function Harness() {
      const [props, set] = React.useState({ finding: f, agentExists: true });
      setProps = (p) => act(() => set(p));
      return <EvalCaseAction {...props} prId="pr1" />;
    }
    const view = renderWithProviders(<Harness />);
    await waitFor(() => expect(turnInto()).toBeEnabled());
    fireEvent.click(turnInto());
    fireEvent.change(await screen.findByLabelText("Name"), { target: { value: "My edit" } });
    setProps({ finding: finding(), agentExists: true });
    expect(screen.getByText("Accept or dismiss this finding first to turn it into an eval case.")).toBeVisible();
    setProps({ finding: f, agentExists: false });
    expect(screen.getByText(/no longer exists/)).toBeVisible();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByLabelText("Name")).toHaveValue("My edit");
    setProps({ finding: f, agentExists: true });
    fail = true;
    await act(async () => {
      await view.client.refetchQueries({ queryKey: ["agent-evals"] });
    });
    expect(screen.getByLabelText("Name")).toHaveValue("My edit");
  });

  it("AC-01: using the action does not expand or collapse the card", async () => {
    mockApi({ [CASES]: noCases, [PREVIEW_GET]: () => ({ body: PREVIEW }) });
    const f = finding({ accepted_at: DECIDED });
    renderWithProviders(
      <FindingCard f={f} defaultExpanded evalAction={<EvalCaseAction finding={f} agentExists prId="pr1" />} />,
    );
    await waitFor(() => expect(turnInto()).toBeEnabled());
    fireEvent.click(turnInto());
    await screen.findByLabelText("Name");
    // Clicks inside the dialog and on the action must not reach the card header either.
    fireEvent.click(screen.getByLabelText("Name"));
    expect(screen.getByText("A secret is committed.")).toBeInTheDocument();
  });

  it("AC-71: a CI finding card shows Accept, Dismiss and Turn into eval case", async () => {
    // A column finding (what a CI run's finding looks like to the card) has extra fields and no
    // review_id: the structural card and action types must accept it.
    mockApi({ [CASES]: noCases, [PREVIEW_GET]: () => ({ body: PREVIEW }) });
    const ci = { ...finding({ accepted_at: DECIDED }), attribution: { source: "ci" } };
    renderWithProviders(
      <FindingCard f={ci} defaultExpanded evalAction={<EvalCaseAction finding={ci} agentExists prId="pr1" />} />,
    );
    expect(screen.getByRole("button", { name: "Accept" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Dismiss" })).toBeInTheDocument();
    await waitFor(() => expect(turnInto()).toBeEnabled());
  });
});
