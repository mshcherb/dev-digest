/* OverviewTab — the PR Brief block on top of the Intent and Blast radius cards.
   Step B (AC-B5, M1): Intent and Blast radius sit side by side in one grid. jsdom has no layout,
   so that part checks the DOM contract only: both sections share one parent that is a grid
   container; wrapping on a narrow screen is left to the e2e/browser check. */
import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, fireEvent, waitFor, within } from "@testing-library/react";
import type { ReviewRecord } from "@devdigest/shared";
import type { IntentState } from "@/lib/hooks/intent";
import { mockApi, renderWithProviders, type ApiReply } from "@/test/render";
import { BRIEF, briefResponse } from "@/test/brief-fixture";
import { OverviewTab } from "./OverviewTab";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const NO_INTENT = {
  record: null,
  isAvailable: false,
  isComputing: false,
  error: null,
  retry: () => {},
} as unknown as IntentState;

const GET = "GET /pulls/p1/brief";
const POST = "POST /pulls/p1/brief";
const BLAST = {
  "GET /pulls/p1/blast": () => ({
    body: { changed_symbols: [], downstream: [], summary: "0 changed symbols", degraded: false },
  }),
};
const REVIEW = {
  id: "rv1",
  pr_id: "p1",
  agent_id: "a1",
  run_id: "run1",
  kind: "review",
  verdict: "request_changes",
  summary: "s",
  score: 61,
  model: "m",
  created_at: "2026-12-01T10:00:00Z",
  findings: [{ severity: "CRITICAL", dismissed_at: null }],
} as unknown as ReviewRecord;

function mount(
  routes: Record<string, () => ApiReply | Promise<ApiReply>>,
  props: Partial<React.ComponentProps<typeof OverviewTab>> = {},
) {
  const http = mockApi({ ...BLAST, ...routes });
  const onOpenFile = vi.fn();
  renderWithProviders(
    <OverviewTab
      prId="p1"
      prBody="Why this change"
      intent={NO_INTENT}
      prUpdatedAt={1}
      repoFullName="acme/blast"
      headSha="head1"
      repoId="r1"
      reviews={[]}
      prRuns={[]}
      prFilePaths={["src/payments/retry.ts", "README.md"]}
      onOpenFile={onOpenFile}
      {...props}
    />,
  );
  return { http, onOpenFile };
}

const generateButton = () => screen.getByRole("button", { name: "Generate brief" });
const refreshButton = () => screen.getByRole("button", { name: "Refresh brief" });

describe("OverviewTab", () => {
  it("puts the Intent and Blast radius cards into one two-column grid (AC-B5)", async () => {
    mount({ [GET]: () => ({ body: briefResponse(null) }) });

    const intent = await screen.findByRole("region", { name: "Intent" });
    const blast = await screen.findByRole("region", { name: "Blast radius" });

    expect(intent.parentElement).toBe(blast.parentElement);
    const grid = intent.parentElement as HTMLElement;
    const style = getComputedStyle(grid);
    expect(style.display).toBe("grid");
    expect(style.gridTemplateColumns).not.toBe("");
    // The PR description stays below the grid, full width.
    expect(grid.contains(screen.getByText("Why this change"))).toBe(false);
  });

  it("AC-01: no stored brief → 'No brief yet' and 'Generate brief' above Intent and Blast", async () => {
    mount({ [GET]: () => ({ body: briefResponse(null) }) });
    const generate = await screen.findByRole("button", { name: "Generate brief" });
    const section = screen.getByRole("region", { name: "PR Brief" });
    expect(within(section).getByText("No brief yet")).toBeInTheDocument();
    const intent = screen.getByRole("region", { name: "Intent" });
    expect(generate.compareDocumentPosition(intent) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Review focus" })).not.toBeInTheDocument();
  });

  it("AC-02: a held GET shows a skeleton and never a Generate button", async () => {
    mount({ [GET]: () => new Promise<ApiReply>(() => {}) });
    expect(await screen.findByRole("status", { name: "Loading the brief…" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Generate brief" })).not.toBeInTheDocument();
    expect(screen.queryByText("No brief yet")).not.toBeInTheDocument();
  });

  it("AC-03, AC-04: one POST per generation; Intent and Blast stay while the brief parts are skeletons and the buttons are disabled", async () => {
    let release: (reply: ApiReply) => void = () => {};
    const { http } = mount({
      [GET]: () => ({ body: briefResponse(BRIEF) }),
      [POST]: () => new Promise<ApiReply>((resolve) => (release = resolve)),
    });
    await screen.findByText(BRIEF.summary);
    fireEvent.click(refreshButton());
    fireEvent.click(refreshButton());

    await waitFor(() => expect(refreshButton()).toBeDisabled());
    expect(http.sent("POST", "/pulls/p1/brief")).toHaveLength(1);
    // The brief's own parts: skeletons.
    expect(screen.queryByText(BRIEF.summary)).not.toBeInTheDocument();
    expect(screen.getByRole("status", { name: "Generating the review focus…" })).toBeInTheDocument();
    // Intent and Blast keep working.
    expect(screen.getByText("No intent yet.")).toBeInTheDocument();
    expect(await screen.findByText("0 changed symbols")).toBeInTheDocument();

    release({ body: briefResponse({ ...BRIEF, summary: "Fresh summary" }) });
    // AC-29: the refreshed brief replaces the shown one.
    expect(await screen.findByText("Fresh summary")).toBeInTheDocument();
    expect(refreshButton()).toBeEnabled();
  });

  it("AC-04: during the first generation Generate is disabled", async () => {
    mount({
      [GET]: () => ({ body: briefResponse(null) }),
      [POST]: () => new Promise<ApiReply>(() => {}),
    });
    fireEvent.click(await screen.findByRole("button", { name: "Generate brief" }));
    expect(await screen.findByRole("button", { name: "Generating the brief…" })).toBeDisabled();
  });

  it("AC-05, AC-11: after success the banner, Risk areas inside the Intent card, the Blast card and a full-width focus card show", async () => {
    mount({
      [GET]: () => ({ body: briefResponse(null) }),
      [POST]: () => ({ body: briefResponse(BRIEF) }),
    });
    fireEvent.click(await screen.findByRole("button", { name: "Generate brief" }));

    expect(await screen.findByText(BRIEF.summary)).toBeInTheDocument();
    const intent = screen.getByRole("region", { name: "Intent" });
    // The intent itself is empty: Risk areas show anyway.
    expect(within(intent).getByText("No intent yet.")).toBeInTheDocument();
    expect(within(intent).getByRole("region", { name: "Risk areas" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Blast radius" })).toBeInTheDocument();
    const focus = screen.getByRole("region", { name: "Review focus" });
    expect(within(focus).getByText("2 items")).toBeInTheDocument();
    // Not inside the Intent | Blast grid: it spans the full width below it.
    expect(intent.parentElement?.contains(focus)).toBe(false);
  });

  it("AC-14, AC-17: the banner shows the newest review's facts, and none without a review", async () => {
    const withReview = mount(
      { [GET]: () => ({ body: briefResponse(BRIEF) }) },
      { reviews: [REVIEW], prRuns: [{ run_id: "run1", blockers: 4 } as never] },
    );
    await screen.findByText(BRIEF.summary);
    expect(screen.getByText("Request changes")).toBeInTheDocument();
    expect(screen.getByText("1 findings · 4 blockers")).toBeInTheDocument();
    expect(withReview.http.sent("POST", "/pulls/p1/brief")).toHaveLength(0);

    cleanup();
    vi.unstubAllGlobals();
    mount({ [GET]: () => ({ body: briefResponse(BRIEF) }) });
    await screen.findByText(BRIEF.summary);
    expect(screen.queryByText("Request changes")).not.toBeInTheDocument();
    expect(screen.queryByText("PR SCORE")).not.toBeInTheDocument();
  });

  it("AC-18: the missing-data notice names each input with its reason", async () => {
    mount({
      [GET]: () => ({
        body: briefResponse({
          ...BRIEF,
          meta: { ...BRIEF.meta, missing_inputs: [{ input: "linked_issue", reason: "unavailable" }] },
        }),
      }),
    });
    const notice = await screen.findByRole("complementary", { name: "Missing data" });
    expect(within(notice).getByText("Linked issue: unavailable.")).toBeInTheDocument();
  });

  it("AC-33: a stale brief shows Outdated and a refresh button, and nothing is generated by itself", async () => {
    const { http } = mount({ [GET]: () => ({ body: briefResponse(BRIEF, true) }) });
    expect(await screen.findByText("Outdated")).toBeInTheDocument();
    expect(refreshButton()).toBeEnabled();
    expect(http.sent("POST", "/pulls/p1/brief")).toHaveLength(0);
  });

  it("AC-79: a failed refresh shows the cause with Retry and keeps the earlier summary", async () => {
    const { http } = mount({
      [GET]: () => ({ body: briefResponse(BRIEF) }),
      [POST]: () => ({
        status: 502,
        body: { error: { code: "brief_generation_failed", message: "x", details: { cause: "timeout" } } },
      }),
    });
    await screen.findByText(BRIEF.summary);
    fireEvent.click(refreshButton());

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("The brief took too long and was stopped.");
    expect(screen.getByText(BRIEF.summary)).toBeInTheDocument();
    fireEvent.click(within(alert).getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(http.sent("POST", "/pulls/p1/brief")).toHaveLength(2));
  });

  it("AC-87: a brief that fails to load shows Retry while Intent and Blast render", async () => {
    let fail = true;
    mount({
      [GET]: () =>
        fail
          ? { status: 500, body: { error: { code: "x", message: "boom" } } }
          : { body: briefResponse(null) },
    });
    expect(await screen.findByText(/Could not load the brief\. boom/)).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Intent" })).toBeInTheDocument();
    expect(await screen.findByText("0 changed symbols")).toBeInTheDocument();

    fail = false;
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("No brief yet")).toBeInTheDocument();
  });

  it("AC-64, AC-70, AC-71: a diff file opens Files changed, a blast-only file shows the message", async () => {
    const { onOpenFile } = mount({
      [GET]: () => ({
        body: briefResponse({
          ...BRIEF,
          review_focus: [
            { file: "src/payments/retry.ts", line: 42, reason: "in diff" },
            { file: "src/other/blast-only.ts", line: 3, reason: "caller only" },
          ],
        }),
      }),
    });
    fireEvent.click(await screen.findByRole("button", { name: /in diff/ }));
    expect(onOpenFile).toHaveBeenLastCalledWith("src/payments/retry.ts", 42);
    expect(screen.queryByText("File not in this PR's diff")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /caller only/ }));
    expect(onOpenFile).toHaveBeenCalledTimes(1);
    expect(screen.getByText("File not in this PR's diff")).toHaveAttribute("role", "status");
  });
});
