import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import type { Agent, CiRunStatus, Repo } from "@devdigest/shared";
import type { CiRunRange } from "@/lib/hooks/ci";
import { renderWithProviders } from "@/test/render";
import { CiRunFilters } from "./CiRunFilters";

afterEach(cleanup);

const AGENTS = [
  { id: "ag1", name: "Security Reviewer" },
  { id: "ag2", name: "Style Reviewer" },
] as Agent[];
const REPOS = [
  { id: "repo1", full_name: "acme/api" },
  { id: "repo2", full_name: "acme/web" },
] as Repo[];

function setup(
  over: Partial<{
    range: CiRunRange;
    agent: string | null;
    repo: string | null;
    status: CiRunStatus | null;
    agents: readonly Agent[] | undefined;
    repos: readonly Repo[] | undefined;
  }> = {},
) {
  const cb = { onRange: vi.fn(), onAgent: vi.fn(), onRepo: vi.fn(), onStatus: vi.fn() };
  renderWithProviders(
    <CiRunFilters range="7d" agent={null} repo={null} status={null} agents={AGENTS} repos={REPOS} {...cb} {...over} />,
  );
  const [time, agent, repo, status] = screen.getAllByRole("combobox") as HTMLSelectElement[];
  return { ...cb, time: time!, agent: agent!, repo: repo!, status: status! };
}

const optionLabels = (select: HTMLSelectElement) => Array.from(select.options).map((o) => o.textContent);
const optionValues = (select: HTMLSelectElement) => Array.from(select.options).map((o) => o.value);

describe("CiRunFilters", () => {
  it("AC-55: offers time, agent, repository and status with their labels, and no source chip", () => {
    setup();
    for (const label of ["Time", "Agent", "Repository", "Status"]) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
    expect(screen.getAllByRole("combobox")).toHaveLength(4);
    expect(screen.queryByText(/all sources/i)).toBeNull();
  });

  it("AC-55: time offers Last 7 days, Last 30 days and All time and reports the chosen range", () => {
    const f = setup({ range: "7d" });
    expect(optionLabels(f.time)).toEqual(["Last 7 days", "Last 30 days", "All time"]);
    expect(optionValues(f.time)).toEqual(["7d", "30d", "all"]);
    expect(f.time).toHaveValue("7d");
    fireEvent.change(f.time, { target: { value: "30d" } });
    expect(f.onRange).toHaveBeenLastCalledWith("30d");
    fireEvent.change(f.time, { target: { value: "all" } });
    expect(f.onRange).toHaveBeenLastCalledWith("all");
  });

  it("AC-55: the selected range is shown from the prop", () => {
    const f = setup({ range: "all" });
    expect(f.time).toHaveValue("all");
  });

  it("AC-55: agent lists All agents and each agent by name; choosing one reports its id, All agents reports null", () => {
    const f = setup({ agent: "ag2" });
    expect(optionLabels(f.agent)).toEqual(["All agents", "Security Reviewer", "Style Reviewer"]);
    // the agent from ?agent= is preselected
    expect(f.agent).toHaveValue("ag2");
    fireEvent.change(f.agent, { target: { value: "ag1" } });
    expect(f.onAgent).toHaveBeenLastCalledWith("ag1");
    fireEvent.change(f.agent, { target: { value: "" } });
    expect(f.onAgent).toHaveBeenLastCalledWith(null);
  });

  it("AC-55: an agent id from the URL stays selectable while the agent list is loading or the agent is unknown", () => {
    const loading = setup({ agent: "ag9", agents: undefined });
    expect(optionValues(loading.agent)).toEqual(["", "ag9"]);
    expect(loading.agent).toHaveValue("ag9");
    cleanup();
    const gone = setup({ agent: "ag9" });
    expect(optionValues(gone.agent)).toEqual(["", "ag1", "ag2", "ag9"]);
    expect(gone.agent).toHaveValue("ag9");
  });

  it("AC-55: repository lists All repos and each repository by full name; choosing reports the name or null", () => {
    const f = setup({ repo: "acme/web" });
    expect(optionLabels(f.repo)).toEqual(["All repos", "acme/api", "acme/web"]);
    expect(optionValues(f.repo)).toEqual(["", "acme/api", "acme/web"]);
    expect(f.repo).toHaveValue("acme/web");
    fireEvent.change(f.repo, { target: { value: "acme/api" } });
    expect(f.onRepo).toHaveBeenLastCalledWith("acme/api");
    fireEvent.change(f.repo, { target: { value: "" } });
    expect(f.onRepo).toHaveBeenLastCalledWith(null);
  });

  it("AC-55: status lists All statuses, Succeeded, No findings and Failed; choosing reports the status or null", () => {
    const f = setup({ status: "failed" });
    expect(optionLabels(f.status)).toEqual(["All statuses", "Succeeded", "No findings", "Failed"]);
    expect(optionValues(f.status)).toEqual(["", "succeeded", "no_findings", "failed"]);
    expect(f.status).toHaveValue("failed");
    fireEvent.change(f.status, { target: { value: "no_findings" } });
    expect(f.onStatus).toHaveBeenLastCalledWith("no_findings");
    fireEvent.change(f.status, { target: { value: "" } });
    expect(f.onStatus).toHaveBeenLastCalledWith(null);
  });

  it("AC-55: with nothing chosen every filter except time shows its All option, and a change reports only its own callback", () => {
    const f = setup();
    expect(f.agent).toHaveValue("");
    expect(f.repo).toHaveValue("");
    expect(f.status).toHaveValue("");
    fireEvent.change(f.repo, { target: { value: "acme/api" } });
    expect(f.onRepo).toHaveBeenCalledTimes(1);
    expect(f.onRange).not.toHaveBeenCalled();
    expect(f.onAgent).not.toHaveBeenCalled();
    expect(f.onStatus).not.toHaveBeenCalled();
  });
});
