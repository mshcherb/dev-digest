import { describe, it, expect, afterEach, vi } from "vitest";
import React from "react";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { mockApi, renderWithProviders } from "@/test/render";
import { StartRunDialog } from "./StartRunDialog";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const START = "POST /agents/ag1/eval-runs";
const error = (status: number, code: string, details?: unknown) => ({
  status,
  body: { error: { code, message: "SERVER TEXT with sk-secret", ...(details ? { details } : {}) } },
});

function open(props: Partial<React.ComponentProps<typeof StartRunDialog>> = {}) {
  const onClose = vi.fn();
  const onStarted = vi.fn();
  renderWithProviders(
    <StartRunDialog agentId="ag1" caseCount={8} provider="openai" model="gpt-x" onClose={onClose} onStarted={onStarted} {...props} />,
  );
  return { onClose, onStarted };
}

describe("StartRunDialog", () => {
  it("AC-70: states the case count and the model, and sends nothing before the user agrees", async () => {
    // Opening the dialog is not agreement; no request exists until "Start run".
    const api = mockApi({ [START]: () => ({ status: 202, body: { run_id: "r9" } }) });
    open();
    expect(screen.getByRole("dialog", { name: "Run all evals" })).toBeInTheDocument();
    expect(screen.getByText(/8 cases will be sent to openai \/ gpt-x/)).toBeInTheDocument();
    expect(screen.getByText(/costs money/)).toBeInTheDocument();
    // Let any effect-started mutation reach `fetch` before asserting.
    await new Promise((r) => setTimeout(r, 50));
    expect(api.requests).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await new Promise((r) => setTimeout(r, 50));
    expect(api.requests).toHaveLength(0);
  });

  it("AC-70: one case reads in the singular", () => {
    // The plural rule: "1 case", not "1 cases".
    mockApi({});
    open({ caseCount: 1 });
    expect(screen.getByText(/1 case will be sent/)).toBeInTheDocument();
  });

  it("AC-70: Start run sends one request with no body, then reports the run and closes", async () => {
    // The start is a POST without a case id; success calls onStarted then onClose.
    const api = mockApi({ [START]: () => ({ status: 202, body: { run_id: "r9" } }) });
    const { onClose, onStarted } = open();
    fireEvent.click(screen.getByRole("button", { name: "Start run" }));
    await waitFor(() => expect(onStarted).toHaveBeenCalledWith("r9"));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(api.sent("POST", "/agents/ag1/eval-runs")).toHaveLength(1);
    expect(api.sent("POST", "/agents/ag1/eval-runs")[0]?.body).toBeUndefined();
  });

  it("AC-51: a missing key names the provider and links to the API keys settings", async () => {
    // Our own text with the provider from `details`; the server text never shows.
    mockApi({ [START]: () => error(409, "config_error", { provider: "openai" }) });
    const { onClose } = open();
    fireEvent.click(screen.getByRole("button", { name: "Start run" }));
    expect(await screen.findByText("No API key is configured for openai.", {}, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Add the key in Settings" })).toHaveAttribute("href", "/settings/api-keys");
    expect(screen.queryByText(/SERVER TEXT/)).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("AC-70: a run already in progress links to it", async () => {
    // The 409 carries the id of the blocking run.
    mockApi({ [START]: () => error(409, "eval_run_in_progress", { run_id: "r1" }) });
    open();
    fireEvent.click(screen.getByRole("button", { name: "Start run" }));
    const link = await screen.findByRole("link", { name: "Open the running run" }, { timeout: 4000 });
    expect(link).toHaveAttribute("href", "/eval/runs/r1");
  });

  it("AC-93: Escape closes the dialog", () => {
    // The portal keeps Escape reaching the document handler of the modal.
    mockApi({});
    const { onClose } = open();
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(onClose).toHaveBeenCalled();
  });

  it("AC-70: a long unbroken case, agent or model name wraps inside the dialog", () => {
    open({ model: "m".repeat(150), single: { id: "c1", name: "N".repeat(150) }, caseCount: 1 });
    const text = screen.getByText(/N{150}/);
    expect(text).toHaveTextContent("m".repeat(150));
    expect(text).toHaveStyle({ overflowWrap: "anywhere" });
  });
});
