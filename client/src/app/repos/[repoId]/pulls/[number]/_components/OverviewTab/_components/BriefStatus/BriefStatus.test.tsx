import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, fireEvent } from "@testing-library/react";
import { renderWithProviders } from "@/test/render";
import { BriefStatus } from "./BriefStatus";

afterEach(cleanup);

const noop = () => {};

describe("BriefStatus", () => {
  it("AC-01: 'No brief yet' with a Generate button that asks once per click", () => {
    const onGenerate = vi.fn();
    renderWithProviders(<BriefStatus phase="empty" pending={false} onGenerate={onGenerate} onRetry={noop} />);
    expect(screen.getByText("No brief yet")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Generate brief" }));
    expect(onGenerate).toHaveBeenCalledTimes(1);
  });

  it("AC-02: a loading brief shows a skeleton and never a Generate button", () => {
    renderWithProviders(<BriefStatus phase="loading" pending={false} onGenerate={noop} onRetry={noop} />);
    expect(screen.getByRole("status", { name: "Loading the brief…" })).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(screen.queryByText("No brief yet")).not.toBeInTheDocument();
  });

  it("AC-04: Generate is disabled and a skeleton shows while a generation is pending", () => {
    renderWithProviders(<BriefStatus phase="empty" pending onGenerate={noop} onRetry={noop} />);
    expect(screen.getByRole("button", { name: "Generating the brief…" })).toBeDisabled();
    expect(screen.getByRole("status", { name: "Generating the brief…" })).toBeInTheDocument();
  });

  it("AC-87: a load failure shows the message and Retry", () => {
    const onRetry = vi.fn();
    renderWithProviders(
      <BriefStatus phase="error" pending={false} errorMessage="boom" onGenerate={noop} onRetry={onRetry} />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Could not load the brief. boom");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: "Generate brief" })).not.toBeInTheDocument();
  });
});
