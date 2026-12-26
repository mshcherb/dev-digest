import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, fireEvent } from "@testing-library/react";
import { renderWithProviders } from "@/test/render";
import { ConfigureStep, type ConfigureStepProps } from "./ConfigureStep";

afterEach(cleanup);

function setup(over: Partial<ConfigureStepProps> = {}) {
  const props: ConfigureStepProps = {
    triggers: ["opened", "synchronize"],
    postAs: "github_review",
    onTriggers: vi.fn(),
    onPostAs: vi.fn(),
    pending: null,
    onConfirmPending: vi.fn(),
    onCancelPending: vi.fn(),
    ...over,
  };
  renderWithProviders(<ConfigureStep {...props} />);
  return props;
}

const checkbox = (name: string) => screen.getByText(name).closest("label")!.querySelector("[role=checkbox]")!;

describe("ConfigureStep", () => {
  it("AC-18: opened and synchronize are on, reopened is off", () => {
    setup();
    // the checkbox states follow the triggers
    expect(checkbox("opened")).toHaveAttribute("aria-checked", "true");
    expect(checkbox("synchronize")).toHaveAttribute("aria-checked", "true");
    expect(checkbox("reopened")).toHaveAttribute("aria-checked", "false");
  });

  it("AC-18: toggling a trigger reports the new list", () => {
    const p = setup();
    fireEvent.click(checkbox("reopened"));
    // reopened is added
    expect(p.onTriggers).toHaveBeenCalledWith(["opened", "synchronize", "reopened"]);
  });

  it("AC-18: the three post modes are offered and GitHub review is recommended and selected", () => {
    setup();
    expect(screen.getByRole("radio", { name: /GitHub review/ })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("radio", { name: "PR comment" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "None (exit code only)" })).toBeInTheDocument();
    expect(screen.getAllByText("recommended")).toHaveLength(1);
  });

  it("AC-18: shows the required-check note", () => {
    setup();
    expect(
      screen.getByText(
        "To block merges: set Fail CI on (CI tab) so the run fails, then make the DevDigest Review check required in a ruleset or branch protection, using the check name shown on the PR after the first run. No GitHub App needed.",
      ),
    ).toBeInTheDocument();
  });

  it("AC-19: a pending change shows the warning; Replace confirms and Keep cancels (AC-100)", () => {
    const p = setup({ pending: { postAs: "none" } });
    expect(screen.getByText("Your workflow edits will be replaced")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Replace my edits" }));
    // confirmation reaches the parent
    expect(p.onConfirmPending).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Keep my edits" }));
    // so does the cancel
    expect(p.onCancelPending).toHaveBeenCalledTimes(1);
  });

  it("AC-19: no warning without a pending change", () => {
    setup();
    expect(screen.queryByText("Your workflow edits will be replaced")).toBeNull();
  });
});
