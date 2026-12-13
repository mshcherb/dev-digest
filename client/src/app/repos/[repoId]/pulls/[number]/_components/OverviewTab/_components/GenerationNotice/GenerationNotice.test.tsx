import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, fireEvent } from "@testing-library/react";
import { ApiError } from "@/lib/api";
import { renderWithProviders } from "@/test/render";
import { GenerationNotice } from "./GenerationNotice";

afterEach(cleanup);

const err = (status: number, code: string, details?: unknown) =>
  new ApiError("server text", status, code, details);

function notice(error: unknown, pending = false) {
  const onRetry = vi.fn();
  renderWithProviders(<GenerationNotice error={error} pending={pending} onRetry={onRetry} />);
  return onRetry;
}

describe("GenerationNotice", () => {
  it("AC-76: names the provider and links to Settings", () => {
    notice(err(500, "config_error", { provider: "openrouter" }));
    expect(screen.getByRole("alert")).toHaveTextContent("No API key is set for openrouter");
    expect(screen.getByRole("link", { name: "Open Settings" })).toHaveAttribute("href", "/settings/api-keys");
  });

  it("AC-79: a message per cause with Retry", () => {
    const onRetry = notice(err(502, "brief_generation_failed", { cause: "timeout" }));
    expect(screen.getByRole("alert")).toHaveTextContent("The brief took too long and was stopped.");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("AC-80: no changed files", () => {
    notice(err(422, "validation_error"));
    expect(screen.getByRole("alert")).toHaveTextContent("This pull request has no changed files");
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("AC-82: a generation already running", () => {
    notice(err(409, "brief_in_progress"));
    expect(screen.getByRole("alert")).toHaveTextContent("already being generated");
  });

  it("AC-84: rate limited → wait and retry", () => {
    notice(err(429, "rate_limited"));
    expect(screen.getByRole("alert")).toHaveTextContent("Wait a minute and try again");
  });

  it("shows nothing without an error", () => {
    notice(null);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
