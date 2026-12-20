import { describe, it, expect, afterEach } from "vitest";
import React from "react";
import { cleanup, screen } from "@testing-library/react";
import { renderWithProviders } from "@/test/render";
import { RunStatus } from "./RunStatus";

afterEach(cleanup);

describe("RunStatus", () => {
  it.each([
    ["running", "Running"],
    ["completed", "Completed"],
    ["completed_with_errors", "Completed with errors"],
    ["failed", "Failed"],
  ] as const)("AC-94: %s is named in text, the icon is hidden from assistive tech", (status, text) => {
    // The state is the text; the icon next to it is decoration.
    const { container } = renderWithProviders(<RunStatus status={status} />);
    expect(screen.getByText(text)).toBeInTheDocument();
    expect(container.querySelector("svg")?.closest("[aria-hidden='true']")).not.toBeNull();
  });
});
