import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { RunTrace } from "@devdigest/shared";
import messages from "../../../../../messages/en/runs.json";
import { TraceBody } from "./TraceBody";

const SECTION = "## Project context\n\n### docs/specs/a.md\nalpha body\n\n### docs/specs/b.md\nbeta body";

function makeTrace(extra: Partial<RunTrace> = {}, specs: string | null = null): RunTrace {
  return {
    config: { agent: "Security", version: "1", provider: "openai", model: "gpt-4.1", pr: 1, source: "local" },
    stats: { duration_ms: 1000, tokens_in: 10, tokens_out: 5, cost_usd: 0.01, findings: 0, grounding: "0/0 passed" },
    prompt_assembly: { system: "sys", memory: null, repo_map: "skeleton", specs, user: "diff" },
    tool_calls: [],
    raw_output: "",
    memory_pulled: [],
    specs_read: [],
    log: [],
    ...extra,
  } as RunTrace;
}

function renderBody(trace: RunTrace) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ runs: messages }}>
      <TraceBody trace={trace} findings={[]} />
    </NextIntlClientProvider>,
  );
}

afterEach(cleanup);

describe("TraceBody project context", () => {
  it("AC-25: lists each read document with its tokens in order, and the total", () => {
    renderBody(
      makeTrace({
        specs_read: ["docs/specs/a.md", "docs/specs/b.md"],
        specs_read_tokens: [
          { path: "docs/specs/a.md", tokens: 1200 },
          { path: "docs/specs/b.md", tokens: 300 },
        ],
        specs_tokens: 1500,
      }),
    );
    const paths = screen.getAllByText(/^docs\/specs\/[ab]\.md$/).map((el) => el.textContent);
    expect(paths).toEqual(["docs/specs/a.md", "docs/specs/b.md"]);
    expect(screen.getByText("≈ 1,200 tokens")).toBeInTheDocument();
    expect(screen.getByText("≈ 300 tokens")).toBeInTheDocument();
    expect(screen.getByText("Total ≈ 1,500 tokens")).toBeInTheDocument();
  });

  it("AC-26: expand shows the full stored text with the copy action, after Repo skeleton", () => {
    renderBody(makeTrace({ specs_tokens: 1500 }, SECTION));
    const labels = screen.getAllByText(/\(dynamic\)|Project context — attached specs/).map((el) => el.textContent);
    const skeleton = labels.findIndex((l) => l?.startsWith("Repo skeleton"));
    expect(skeleton).toBeGreaterThanOrEqual(0);
    expect(labels[skeleton + 1]).toBe("Project context — attached specs");
    expect(screen.getByText("~1,500 tokens")).toBeInTheDocument();
    expect(screen.getAllByTitle("Copy block").length).toBeGreaterThan(0);
    fireEvent.click(screen.getByText("Project context — attached specs"));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText(/alpha body/)).toBeInTheDocument();
    expect(within(dialog).getByText(/beta body/)).toBeInTheDocument();
  });

  it("AC-27: a legacy trace renders with Specs read none", () => {
    renderBody(makeTrace());
    expect(screen.getByText("Specs read")).toBeInTheDocument();
    const row = screen.getByText("Specs read").parentElement as HTMLElement;
    expect(within(row).getByText("none")).toBeInTheDocument();
    expect(screen.queryByText(/Total ≈/)).toBeNull();
  });

  it("AC-28: a run without project context has no attached-specs item and Specs read none", () => {
    renderBody(makeTrace({ specs_read: [], specs_skipped: [] }, null));
    expect(screen.queryByText("Project context — attached specs")).toBeNull();
    const row = screen.getByText("Specs read").parentElement as HTMLElement;
    expect(within(row).getByText("none")).toBeInTheDocument();
  });

  it("AC-32: lists each skipped document with its path and reason", () => {
    renderBody(
      makeTrace({
        specs_read: ["docs/specs/a.md"],
        specs_skipped: [
          { path: "docs/gone.md", reason: "missing" },
          { path: "docs/big.md", reason: "too large" },
          { path: "docs/late.md", reason: "over budget" },
        ],
      }),
    );
    expect(screen.getByText("Skipped")).toBeInTheDocument();
    for (const [path, reason] of [
      ["docs/gone.md", "missing"],
      ["docs/big.md", "too large"],
      ["docs/late.md", "over budget"],
    ] as const) {
      const line = screen.getByText(path).parentElement as HTMLElement;
      expect(within(line).getByText(reason)).toBeInTheDocument();
    }
  });

  it("AC-32: skipped only, nothing read, does not show none", () => {
    renderBody(makeTrace({ specs_skipped: [{ path: "docs/gone.md", reason: "missing" }] }));
    expect(screen.queryByText("none")).toBeNull();
    expect(screen.getByText("docs/gone.md")).toBeInTheDocument();
  });
});

describe("TraceBody multi-agent additions", () => {
  it("AC-11: an empty dropped list says none dropped; a legacy trace hides the section", () => {
    const { unmount } = renderBody(makeTrace({ grounding_dropped: [] }));
    expect(screen.getByText("Dropped by grounding")).toBeInTheDocument();
    expect(screen.getByText("None dropped")).toBeInTheDocument();
    unmount();
    renderBody(makeTrace());
    expect(screen.queryByText("Dropped by grounding")).not.toBeInTheDocument();
  });

  it("AC-70: a CI trace without a prompt shows the notice instead of the prompt blocks", () => {
    const ci = makeTrace({
      config: { agent: "Security", provider: "openai", model: "gpt-4.1", pr: 1, source: "ci" },
      prompt_assembly: { system: "", user: "" },
    });
    renderBody(ci);
    expect(screen.getByText("Prompt not recorded for CI runs")).toBeInTheDocument();
    expect(screen.queryByText("System")).not.toBeInTheDocument();
    cleanup();
    // A local run keeps its prompt blocks and no notice.
    renderBody(makeTrace());
    expect(screen.queryByText("Prompt not recorded for CI runs")).not.toBeInTheDocument();
    expect(screen.getByText("System")).toBeInTheDocument();
  });

  it("AC-60: a hostile dropped title and reason render as text, not HTML", () => {
    const hostile = '<img src=x onerror="window.__pwned=1">';
    const { container } = renderBody(
      makeTrace({ grounding_dropped: [{ file: "a.ts", line: 1, title: hostile, reason: hostile }] }),
    );
    expect(screen.getAllByText(hostile)).toHaveLength(2);
    expect(container.querySelector("img")).toBeNull();
  });
});
