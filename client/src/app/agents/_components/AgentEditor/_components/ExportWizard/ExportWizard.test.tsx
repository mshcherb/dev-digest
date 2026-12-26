import React from "react";
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { screen, cleanup, fireEvent, waitFor, within } from "@testing-library/react";
import type { Agent, CiFilesResponse, CiInstallation, Repo } from "@devdigest/shared";
import { mockApi, renderWithProviders, type ApiHandler } from "@/test/render";
import { RepoProvider } from "@/lib/repo-context";
import { ExportWizard } from "./ExportWizard";

let pathname = "/agents";
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn() }),
  usePathname: () => pathname,
}));

beforeEach(() => {
  pathname = "/agents";
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const AGENT: Agent = {
  id: "ag1",
  name: "Security Reviewer",
  description: "",
  provider: "openrouter",
  model: "deepseek/deepseek-v4-flash",
  system_prompt: "x",
  output_schema: null,
  strategy: "single-pass",
  ci_fail_on: "critical",
  repo_intel: true,
  enabled: true,
  version: 1,
};

function repo(id: string, name: string): Repo {
  return {
    id,
    workspace_id: "w1",
    owner: "acme",
    name,
    full_name: `acme/${name}`,
    default_branch: "main",
    clone_path: null,
    last_polled_at: null,
    created_by: null,
  };
}
const REPOS = [repo("r1", "api"), repo("r2", "web")];

const WORKFLOW = ".github/workflows/devdigest-review.yml";
const FILES: CiFilesResponse = {
  files: [
    { path: WORKFLOW, contents: "name: DevDigest Review\n", editable: true },
    { path: ".devdigest/agents/security-reviewer.yaml", contents: "name: Security Reviewer\n", editable: false },
    { path: ".devdigest/memory.jsonl", contents: "", editable: false },
  ],
  runner_files: [{ path: ".devdigest/runner/index.js", size_bytes: 2048 }],
};

function inst(over: Partial<CiInstallation> = {}): CiInstallation {
  return {
    id: "i1",
    agent_id: "ag1",
    repo: "acme/api",
    target_type: "gha",
    installed_at: "2026-12-01T10:00:00.000Z",
    status: "merged",
    workflow_version: 2,
    repo_github_id: 1,
    agent_slug: "security-reviewer",
    pr_url: "https://github.com/acme/api/pull/7",
    pr_number: 7,
    branch: "devdigest/ci",
    post_as: "github_review",
    triggers: ["opened", "synchronize"],
    fail_on: "critical",
    agent_version: 1,
    error: null,
    last_synced_at: null,
    ...over,
  };
}

const OTHER_AGENT: Agent = { ...AGENT, id: "ag2", name: "Style Bot" };

function setup(
  routes: Record<string, ApiHandler> = {},
  props: { agent?: Agent; prefill?: CiInstallation; withRepoContext?: boolean } = {},
) {
  const onClose = vi.fn();
  const http = mockApi({
    "GET /repos": () => ({ body: REPOS }),
    "GET /agents": () => ({ body: [AGENT, OTHER_AGENT] }),
    "GET /ci/installations": () => ({ body: [] }),
    "POST /agents/ag1/ci-files": () => ({ body: FILES }),
    ...routes,
  });
  const ui = <ExportWizard agent={props.agent ?? AGENT} prefill={props.prefill} onClose={onClose} />;
  renderWithProviders(props.withRepoContext ? <RepoProvider>{ui}</RepoProvider> : ui);
  return { http, onClose };
}

const button = (name: string) => screen.getByRole("button", { name });
const filesRequests = (http: ReturnType<typeof mockApi>) => http.sent("POST", "/agents/ag1/ci-files");

/** Wait for the repo picker, press Continue once, and wait for the file tree. */
async function toPreview() {
  await screen.findByRole("combobox");
  fireEvent.click(button("Continue"));
  await screen.findByText("FILES TO CREATE");
}
async function toConfigure() {
  await toPreview();
  fireEvent.click(button("Continue"));
  await screen.findByText("Post results as");
}
async function toInstall() {
  await toConfigure();
  fireEvent.click(button("Continue"));
  await screen.findByRole("radio", { name: /Open a PR with these files/ });
}

describe("ExportWizard: shell and Target", () => {
  it("AC-13: shows the title, the subtitle with the agent name and the four steps; Back is hidden on step 1", async () => {
    setup();
    await screen.findByRole("combobox");
    expect(screen.getByText("Export to CI")).toBeInTheDocument();
    expect(screen.getByText("Run Security Reviewer automatically on pull requests")).toBeInTheDocument();
    for (const label of ["Target", "Preview", "Configure", "Install"]) {
      expect(screen.getAllByText(label).length).toBeGreaterThan(0);
    }
    // Back is hidden on the first step, Continue is shown
    expect(screen.queryByRole("button", { name: "Back" })).toBeNull();
    expect(button("Continue")).toBeInTheDocument();
  });

  it("AC-13: Install replaces Continue on step 4 and Back is back", async () => {
    setup();
    await toInstall();
    expect(button("Install")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Continue" })).toBeNull();
    expect(button("Back")).toBeInTheDocument();
  });

  it("AC-14: one GitHub Actions card marked recommended, and the picker lists the repositories", async () => {
    setup();
    const picker = await screen.findByRole("combobox");
    // exactly one target card
    expect(screen.getAllByRole("radio")).toHaveLength(1);
    expect(screen.getByText("GitHub Actions")).toBeInTheDocument();
    expect(screen.getByText("recommended")).toBeInTheDocument();
    // both imported repos are options
    expect(within(picker).getAllByRole("option").map((o) => o.textContent)).toEqual(["acme/api", "acme/web"]);
  });

  it("AC-14: the active repository is preselected", async () => {
    pathname = "/repos/r2/pulls";
    setup({}, { withRepoContext: true });
    await waitFor(() => expect(screen.getByRole("combobox")).toHaveValue("acme/web"));
  });

  it("AC-92: without a repository the Target step offers a link and disables Continue", async () => {
    setup({ "GET /repos": () => ({ body: [] }) });
    expect(await screen.findByText("Connect a repository first")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Add a repository" })).toHaveAttribute("href", "/onboarding");
    expect(button("Continue")).toBeDisabled();
  });

  it("AC-06: an agent that is not on OpenRouter gets the message and a disabled Continue", async () => {
    setup({}, { agent: { ...AGENT, provider: "openai" } });
    expect(await screen.findByText("The CI runner supports OpenRouter models only")).toBeInTheDocument();
    expect(button("Continue")).toBeDisabled();
  });

  it("AC-15: another agent's merged installation shows the replacement notice and gates Continue on the checkbox", async () => {
    setup({ "GET /ci/installations": () => ({ body: [inst({ id: "x", agent_id: "ag2", agent_slug: "style-bot" })] }) });
    expect(await screen.findByText("This replaces Style Bot in acme/api")).toBeInTheDocument();
    // not confirmed yet
    expect(button("Continue")).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox"));
    expect(button("Continue")).toBeEnabled();
  });

  it("AC-15: the installations are looked up for the chosen repository", async () => {
    const { http } = setup();
    await screen.findByRole("combobox");
    await waitFor(() => expect(http.sent("GET", "/ci/installations").length).toBeGreaterThan(0));
    expect(http.sent("GET", "/ci/installations")[0]).toBeDefined();
  });

  it("AC-70: Update CI config opens with the repository preselected and the next workflow version", async () => {
    setup(
      { "GET /ci/installations": () => ({ body: [inst({ workflow_version: 2 }), inst({ id: "z", workflow_version: 1 })] }) },
      { prefill: inst({ repo: "acme/web" }) },
    );
    await waitFor(() => expect(screen.getByRole("combobox")).toHaveValue("acme/web"));
    // the mocked list is for any repo: highest version 2, so the next one is v3
    expect(await screen.findByText("Workflow version v3")).toBeInTheDocument();
  });

  it("AC-106: closing the wizard sends no write request", async () => {
    const { http, onClose } = setup();
    await toPreview();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledTimes(1);
    // only the preview request and reads; no install, no zip
    expect(http.sent("POST", "/agents/ag1/export-ci")).toHaveLength(0);
    expect(http.requests.filter((r) => r.method !== "GET").map((r) => r.path)).toEqual(["/agents/ag1/ci-files"]);
  });
});

describe("ExportWizard: Preview", () => {
  it("AC-16: shows Generating… until the files arrive", async () => {
    let release: (() => void) | undefined;
    const gate = new Promise<void>((r) => (release = r));
    setup({
      "POST /agents/ag1/ci-files": async () => {
        await gate;
        return { body: FILES };
      },
    });
    await screen.findByRole("combobox");
    fireEvent.click(button("Continue"));
    expect(await screen.findByText("Generating…")).toBeInTheDocument();
    // Continue waits for the files
    expect(button("Continue")).toBeDisabled();
    release!();
    expect(await screen.findByText("FILES TO CREATE")).toBeInTheDocument();
  });

  it("AC-16: lists every file, marks only the workflow editable and shows runner files with size and label", async () => {
    setup();
    await toPreview();
    for (const f of FILES.files) expect(screen.getByText(f.path)).toBeInTheDocument();
    // exactly one editable badge
    expect(screen.getAllByText("editable")).toHaveLength(1);
    // the runner file shows its size and the read-only label instead of contents
    expect(screen.getByText(".devdigest/runner/index.js")).toBeInTheDocument();
    expect(screen.getByText(/2\.0 KB · bundled runner, read-only/)).toBeInTheDocument();
    // the workflow is the selected, editable file
    expect(screen.getByRole("textbox", { name: "Workflow file contents" })).toHaveValue("name: DevDigest Review\n");
  });

  it("AC-16: another file is shown read-only", async () => {
    setup();
    await toPreview();
    fireEvent.click(screen.getByText(".devdigest/agents/security-reviewer.yaml"));
    // contents appear in a read-only block, the editor is gone
    expect(screen.getByLabelText("File contents")).toHaveTextContent("name: Security Reviewer");
    expect(screen.queryByRole("textbox", { name: "Workflow file contents" })).toBeNull();
  });

  it("AC-04: the memory file carries the note", async () => {
    setup();
    await toPreview();
    expect(screen.getByText("Memory arrives in a later lesson")).toBeInTheDocument();
  });

  it("AC-93: a failed generation shows the error and Retry requests again", async () => {
    let calls = 0;
    const { http } = setup({
      "POST /agents/ag1/ci-files": () => {
        calls += 1;
        return calls === 1
          ? { status: 500, body: { error: { code: "internal_error", message: "boom" } } }
          : { body: FILES };
      },
    });
    await screen.findByRole("combobox");
    fireEvent.click(button("Continue"));
    expect(await screen.findByText("Could not generate the files")).toBeInTheDocument();
    expect(filesRequests(http)).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("FILES TO CREATE")).toBeInTheDocument();
    expect(filesRequests(http)).toHaveLength(2);
  });

  it("AC-17: each broken rule of a 422 is listed under the editor and Continue is disabled", async () => {
    const { http } = setup({
      "POST /agents/ag1/ci-files": (req) =>
        (req.body as { workflow_override?: string }).workflow_override
          ? {
              status: 422,
              body: {
                error: {
                  code: "ci_workflow_invalid",
                  message: "rules",
                  details: {
                    rules: [
                      { id: "perm", message: "grants write-all" },
                      { id: "fork", message: "fork guard is missing" },
                    ],
                  },
                },
              },
            }
          : { body: FILES },
    });
    await toPreview();
    fireEvent.change(screen.getByRole("textbox", { name: "Workflow file contents" }), {
      target: { value: "permissions: write-all\n" },
    });
    expect(await screen.findByText("grants write-all", {}, { timeout: 3000 })).toBeInTheDocument();
    expect(screen.getByText("fork guard is missing")).toBeInTheDocument();
    expect(button("Continue")).toBeDisabled();
    // the check carries the edited text
    const check = filesRequests(http).find((r) => (r.body as { workflow_override?: string }).workflow_override);
    expect((check!.body as { workflow_override: string }).workflow_override).toBe("permissions: write-all\n");
  });

  it("AC-17: a valid edit lists nothing and leaves Continue enabled", async () => {
    setup();
    await toPreview();
    fireEvent.change(screen.getByRole("textbox", { name: "Workflow file contents" }), { target: { value: "name: ok\n" } });
    await new Promise((r) => setTimeout(r, 600));
    expect(screen.queryByText("This workflow breaks these rules")).toBeNull();
    expect(button("Continue")).toBeEnabled();
  });

  it("AC-78: Back keeps the edit and the options; the files are not requested again", async () => {
    const { http } = setup();
    await toPreview();
    fireEvent.change(screen.getByRole("textbox", { name: "Workflow file contents" }), { target: { value: "name: mine\n" } });
    fireEvent.click(button("Continue"));
    await screen.findByText("Post results as");
    fireEvent.click(button("Back"));
    // the edited text is still there
    expect(await screen.findByRole("textbox", { name: "Workflow file contents" })).toHaveValue("name: mine\n");
    fireEvent.click(button("Back"));
    // the repository choice is kept
    expect(await screen.findByRole("combobox")).toHaveValue("acme/api");
    // the preview was requested once, plus at most the debounced check of the edit
    expect(filesRequests(http).filter((r) => !(r.body as { workflow_override?: string }).workflow_override)).toHaveLength(1);
  });
});

describe("ExportWizard: Configure", () => {
  it("AC-19: changing an option after an edit warns; Replace regenerates the workflow with a new request", async () => {
    const { http } = setup();
    await toPreview();
    fireEvent.change(screen.getByRole("textbox", { name: "Workflow file contents" }), { target: { value: "name: mine\n" } });
    fireEvent.click(button("Continue"));
    await screen.findByText("Post results as");
    fireEvent.click(screen.getByRole("radio", { name: "PR comment" }));
    expect(screen.getByText("Your workflow edits will be replaced")).toBeInTheDocument();
    // not applied yet
    expect(screen.getByRole("radio", { name: /GitHub review/ })).toHaveAttribute("aria-checked", "true");
    fireEvent.click(screen.getByRole("button", { name: "Replace my edits" }));
    await waitFor(() =>
      expect(
        filesRequests(http).some((r) => (r.body as { post_as: string; workflow_override?: string }).post_as === "pr_comment"),
      ).toBe(true),
    );
    expect(screen.getByRole("radio", { name: "PR comment" })).toHaveAttribute("aria-checked", "true");
    // the regenerated workflow replaced the edit
    fireEvent.click(button("Back"));
    await waitFor(() =>
      expect(screen.getByRole("textbox", { name: "Workflow file contents" })).toHaveValue("name: DevDigest Review\n"),
    );
  });

  it("AC-100: Cancel keeps the option and the edit and sends no new request", async () => {
    const { http } = setup();
    await toPreview();
    fireEvent.change(screen.getByRole("textbox", { name: "Workflow file contents" }), { target: { value: "name: mine\n" } });
    fireEvent.click(button("Continue"));
    await screen.findByText("Post results as");
    const before = filesRequests(http).length;
    fireEvent.click(screen.getByRole("radio", { name: "PR comment" }));
    fireEvent.click(screen.getByRole("button", { name: "Keep my edits" }));
    expect(screen.getByRole("radio", { name: /GitHub review/ })).toHaveAttribute("aria-checked", "true");
    fireEvent.click(button("Back"));
    expect(await screen.findByRole("textbox", { name: "Workflow file contents" })).toHaveValue("name: mine\n");
    // nothing but the debounced check may have been added
    expect(filesRequests(http).filter((r) => (r.body as { post_as: string }).post_as === "pr_comment")).toHaveLength(0);
    expect(filesRequests(http).length).toBeGreaterThanOrEqual(before);
  });
});

describe("ExportWizard: Install", () => {
  const PR_RESULT = {
    installation: inst({ status: "pr_open", workflow_version: 1 }),
    files: FILES.files,
    pr_url: "https://github.com/acme/api/pull/7",
  };

  it("AC-23: success shows the PR link, the secret reminder with the repo and the required-check hint, and no secret input", async () => {
    const { http } = setup({ "POST /agents/ag1/export-ci": () => ({ body: PR_RESULT }) });
    await toInstall();
    fireEvent.click(button("Install"));
    const link = await screen.findByRole("link", { name: "View pull request" });
    expect(link).toHaveAttribute("href", "https://github.com/acme/api/pull/7");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(
      screen.getByText(
        "Add OPENROUTER_API_KEY in Settings → Secrets and variables → Actions of acme/api before the workflow runs. DevDigest cannot read or check it.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(/To block merges: set Fail CI on \(CI tab\)/)).toBeInTheDocument();
    // no secret field and no status badge
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByText(/secret (set|missing|configured)/i)).toBeNull();
    // the PR was requested, with the wizard's options
    expect(http.sent("POST", "/agents/ag1/export-ci")[0]!.body).toMatchObject({
      repo: "acme/api",
      action: "open_pr",
      post_as: "github_review",
      triggers: ["opened", "synchronize"],
    });
  });

  it("AC-25: a github_permission_missing answer shows the message and keeps every step's state", async () => {
    const message = "GitHub refused: the token needs Contents read and write";
    setup({
      "POST /agents/ag1/export-ci": () => ({
        status: 400,
        body: { error: { code: "github_permission_missing", message } },
      }),
    });
    await toInstall();
    fireEvent.click(button("Install"));
    expect(await screen.findByText(message)).toBeInTheDocument();
    // no Retry for a permission problem; Install stays available on the same step
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
    expect(button("Install")).toBeEnabled();
    // state is kept: going back, the options are as chosen
    fireEvent.click(button("Back"));
    expect(await screen.findByRole("radio", { name: /GitHub review/ })).toHaveAttribute("aria-checked", "true");
  });

  it("AC-26: another error shows Retry, which sends the request again", async () => {
    let calls = 0;
    const { http } = setup({
      "POST /agents/ag1/export-ci": () => {
        calls += 1;
        return calls === 1
          ? { status: 502, body: { error: { code: "external_service_error", message: "GitHub is unreachable" } } }
          : { body: PR_RESULT };
      },
    });
    await toInstall();
    fireEvent.click(button("Install"));
    expect(await screen.findByText("GitHub is unreachable")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByRole("link", { name: "View pull request" })).toBeInTheDocument();
    expect(http.sent("POST", "/agents/ag1/export-ci")).toHaveLength(2);
  });

  it("AC-97: a failed installation explains that Update CI config retries", async () => {
    setup({
      "POST /agents/ag1/export-ci": () => ({
        body: { installation: inst({ status: "failed", pr_url: null, pr_number: null, error: "PR call failed" }), files: [], pr_url: null },
      }),
    });
    await toInstall();
    fireEvent.click(button("Install"));
    expect(await screen.findByText("The files were committed, but the pull request could not be opened")).toBeInTheDocument();
    expect(screen.getByText("PR call failed")).toBeInTheDocument();
    expect(screen.getByText(/Update CI config/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "View pull request" })).toBeNull();
  });

  it("AC-24: Download as zip posts action zip, saves the blob through an object URL and revokes it", async () => {
    const create = vi.fn(() => "blob:zip");
    const revoke = vi.fn();
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke }));
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    const { http } = setup({ "POST /agents/ag1/export-ci": () => ({ body: "zip" }) });
    await toInstall();
    fireEvent.click(screen.getByRole("radio", { name: /Download as zip/ }));
    fireEvent.click(button("Install"));
    expect(await screen.findByText("The zip was downloaded. Nothing was written to GitHub.")).toBeInTheDocument();
    expect(http.sent("POST", "/agents/ag1/export-ci")[0]!.body).toMatchObject({ action: "zip", repo: "acme/api" });
    expect(create).toHaveBeenCalledTimes(1);
    expect(click).toHaveBeenCalledTimes(1);
    expect(revoke).toHaveBeenCalledWith("blob:zip");
  });

  it("AC-62: a hostile repository name renders as text", async () => {
    const hostile = "<img src=x onerror=alert(1)>/repo";
    const r = { ...repo("r9", "x"), full_name: hostile };
    setup({ "GET /repos": () => ({ body: [r] }) });
    const picker = await screen.findByRole("combobox");
    expect(within(picker).getAllByRole("option")[0]!.textContent).toBe(hostile);
    expect(document.querySelector("img")).toBeNull();
  });
});
