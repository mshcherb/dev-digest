import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, fireEvent, within } from "@testing-library/react";
import type { Repo } from "@devdigest/shared";
import { renderWithProviders } from "@/test/render";
import { TargetStep, type TargetStepProps } from "./TargetStep";

afterEach(cleanup);

const repo = (name: string): Repo => ({
  id: name,
  workspace_id: "w",
  owner: "acme",
  name,
  full_name: `acme/${name}`,
  default_branch: "main",
  clone_path: null,
  last_polled_at: null,
  created_by: null,
});

function setup(over: Partial<TargetStepProps> = {}) {
  const props: TargetStepProps = {
    repos: [repo("api"), repo("web")],
    loading: false,
    repo: "acme/api",
    onRepo: vi.fn(),
    providerOk: true,
    replaced: [],
    confirmReplace: false,
    onConfirmReplace: vi.fn(),
    nextVersion: 1,
    ...over,
  };
  renderWithProviders(<TargetStep {...props} />);
  return props;
}

describe("TargetStep", () => {
  it("AC-14: one recommended GitHub Actions card and one option per imported repository", () => {
    setup();
    // a single card
    expect(screen.getAllByRole("radio")).toHaveLength(1);
    expect(screen.getByText("recommended")).toBeInTheDocument();
    // picker options and the current value
    const picker = screen.getByRole("combobox");
    expect(within(picker).getAllByRole("option")).toHaveLength(2);
    expect(picker).toHaveValue("acme/api");
  });

  it("AC-14: picking another repository reports its full name", () => {
    const p = setup();
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "acme/web" } });
    // the parent receives the choice
    expect(p.onRepo).toHaveBeenCalledWith("acme/web");
  });

  it("AC-92: no repository gives the empty state", () => {
    setup({ repos: [] });
    expect(screen.getByText("Connect a repository first")).toBeInTheDocument();
    expect(screen.queryByRole("combobox")).toBeNull();
  });

  it("AC-06: the provider gate message is an alert", () => {
    setup({ providerOk: false });
    expect(screen.getByRole("alert")).toHaveTextContent("The CI runner supports OpenRouter models only");
  });

  it("AC-15: the replacement notice names the other agent and the repo; the checkbox reports the confirmation", () => {
    const p = setup({ replaced: [{ id: "i", agentName: "Style Bot" }] });
    expect(screen.getByText("This replaces Style Bot in acme/api")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox"));
    // the confirmation is requested
    expect(p.onConfirmReplace).toHaveBeenCalledWith(true);
  });

  it("AC-62: an agent name with markup is shown as text", () => {
    setup({ replaced: [{ id: "i", agentName: "<img src=x onerror=alert(1)>" }] });
    expect(screen.getByText("This replaces <img src=x onerror=alert(1)> in acme/api")).toBeInTheDocument();
    expect(document.querySelector("img")).toBeNull();
  });
});
