import { describe, it, expect, afterEach, vi } from "vitest";
import React from "react";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { renderWithProviders } from "@/test/render";
import { EvalState } from "./EvalState";

afterEach(cleanup);

describe("EvalState", () => {
  it("AC-74: loading is announced as a status", () => {
    // The loading state has text and a status role, not only a spinner.
    renderWithProviders(<EvalState kind="loading" />);
    expect(screen.getByText("Loading…").closest("[role=status]")).not.toBeNull();
  });

  it("AC-74: empty names the next step", () => {
    // Both the message and the step that follows it are text.
    renderWithProviders(<EvalState kind="empty" message="No runs yet." next="Confirm a case first." />);
    expect(screen.getByText("No runs yet.")).toBeInTheDocument();
    expect(screen.getByText("Confirm a case first.")).toBeInTheDocument();
  });

  it("AC-74: error shows our text and a Retry that calls back", () => {
    // Retry is a named button; one click calls onRetry once.
    const onRetry = vi.fn();
    renderWithProviders(<EvalState kind="error" message="The runs could not be loaded." onRetry={onRetry} />);
    expect(screen.getByRole("alert")).toHaveTextContent("The runs could not be loaded.");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
