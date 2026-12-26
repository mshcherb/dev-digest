import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, fireEvent } from "@testing-library/react";
import type { CiExport, CiInstallation } from "@devdigest/shared";
import { ApiError } from "@/lib/api";
import { renderWithProviders } from "@/test/render";
import { InstallStep, type InstallStepProps } from "./InstallStep";

afterEach(cleanup);

function setup(over: Partial<InstallStepProps> = {}) {
  const props: InstallStepProps = {
    repo: "acme/api",
    action: "open_pr",
    onAction: vi.fn(),
    result: null,
    error: null,
    onRetry: vi.fn(),
    ...over,
  };
  renderWithProviders(<InstallStep {...props} />);
  return props;
}

const installation = (over: Partial<CiInstallation> = {}) =>
  ({ status: "pr_open", pr_url: "https://github.com/acme/api/pull/7", error: null, ...over }) as CiInstallation;
const pr = (data: Partial<CiExport>): InstallStepProps["result"] => ({
  kind: "pr",
  data: { installation: installation(), files: [], pr_url: "https://github.com/acme/api/pull/7", ...data },
});

describe("InstallStep", () => {
  it("offers a PR or a zip and reports the choice", () => {
    const p = setup();
    expect(screen.getByRole("radio", { name: /Open a PR with these files/ })).toHaveAttribute("aria-checked", "true");
    fireEvent.click(screen.getByRole("radio", { name: /Download as zip/ }));
    // the parent learns about the zip choice
    expect(p.onAction).toHaveBeenCalledWith("zip");
  });

  it("AC-23: success shows the PR link, the reminder naming the repo and the required-check hint", () => {
    setup({ result: pr({}) });
    expect(screen.getByRole("link", { name: "View pull request" })).toHaveAttribute("rel", "noopener noreferrer");
    expect(screen.getByText(/Add OPENROUTER_API_KEY in Settings → Secrets and variables → Actions of acme\/api/)).toBeInTheDocument();
    expect(screen.getByText(/To block merges/)).toBeInTheDocument();
    // neither an input nor a status for the secret
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("checkbox")).toBeNull();
  });

  it("AC-23: a link that is not http(s) is not rendered", () => {
    setup({ result: pr({ pr_url: "javascript:alert(1)", installation: installation({ pr_url: null }) }) });
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("AC-97: a failed installation explains the retry through Update CI config", () => {
    setup({ result: pr({ installation: installation({ status: "failed", error: "422 from GitHub" }) }) });
    expect(screen.getByText("422 from GitHub")).toBeInTheDocument();
    expect(screen.getByText(/Update CI config/)).toBeInTheDocument();
  });

  it("AC-25: a permission error shows the server message and no Retry", () => {
    setup({ error: new ApiError("needs Contents read and write", 400, "github_permission_missing") });
    expect(screen.getByText("needs Contents read and write")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
  });

  it("AC-26: another error shows Retry", () => {
    const p = setup({ error: new ApiError("GitHub is unreachable", 502, "external_service_error") });
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    // the parent sends the request again
    expect(p.onRetry).toHaveBeenCalledTimes(1);
  });

  it("AC-24: the zip result says nothing was written to GitHub", () => {
    setup({ result: { kind: "zip" } });
    expect(screen.getByText("The zip was downloaded. Nothing was written to GitHub.")).toBeInTheDocument();
  });
});
