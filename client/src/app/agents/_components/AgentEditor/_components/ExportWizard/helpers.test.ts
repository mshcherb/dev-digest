import { describe, it, expect } from "vitest";
import type { CiFilesResponse, CiInstallation } from "@devdigest/shared";
import { ApiError } from "@/lib/api";
import {
  canContinueFromTarget,
  exportBody,
  filesKey,
  initialWizardState,
  nextWorkflowVersion,
  replacedInstallations,
  ruleErrorsFrom,
  wizardReducer,
  type WizardAction,
  type WizardState,
} from "./helpers";

const WORKFLOW = ".github/workflows/devdigest-review.yml";
const RESPONSE: CiFilesResponse = {
  files: [
    { path: WORKFLOW, contents: "name: a\n", editable: true },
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
    workflow_version: 1,
    repo_github_id: 1,
    agent_slug: "reviewer",
    pr_url: "https://github.com/acme/api/pull/1",
    pr_number: 1,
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

function run(state: WizardState, ...actions: WizardAction[]): WizardState {
  return actions.reduce(wizardReducer, state);
}

/** A state past the first load of the files for `acme/api`. */
function loaded(): WizardState {
  const s0 = run(initialWizardState(), { type: "selectRepo", repo: "acme/api" });
  return run(s0, { type: "filesLoaded", key: filesKey(s0, "acme/api"), response: RESPONSE });
}

describe("wizard defaults", () => {
  it("AC-18: triggers opened and synchronize are on, reopened is off, and the post mode is a GitHub review", () => {
    const s = initialWizardState();
    // reopened is not in the default set
    expect(s.triggers).toEqual(["opened", "synchronize"]);
    // the recommended post mode is preselected
    expect(s.postAs).toBe("github_review");
  });

  it("AC-18: at least one trigger stays on", () => {
    const s = run(initialWizardState(), { type: "requestTriggers", triggers: [] });
    // clearing the last choices is ignored
    expect(s.triggers).toEqual(["opened", "synchronize"]);
    const one = run(initialWizardState(), { type: "requestTriggers", triggers: ["opened"] });
    // one trigger is allowed
    expect(one.triggers).toEqual(["opened"]);
  });
});

describe("AC-78: Back keeps all state", () => {
  it("AC-78: moving back and forward keeps the repo, options, files and edits", () => {
    let s = loaded();
    s = run(s, { type: "requestPostAs", postAs: "pr_comment" }, { type: "editWorkflow", text: "name: edited\n" });
    const before = { ...s, step: 0 };
    const after = run({ ...s, step: 2 }, { type: "back" }, { type: "back" });
    // only the step differs from the state before the round trip
    expect(after).toEqual(before);
    // the edit survives the trip
    expect(run(after, { type: "next" }, { type: "next" }).workflow).toBe("name: edited\n");
  });
});

describe("AC-19 / AC-100: option change after an edit", () => {
  function edited(): WizardState {
    return run(loaded(), { type: "editWorkflow", text: "name: edited\n" });
  }

  it("AC-19: a change after an edit waits for confirmation and applies nothing yet", () => {
    const s = run(edited(), { type: "requestPostAs", postAs: "none" });
    // the option is still the old one, the change is pending
    expect(s.postAs).toBe("github_review");
    expect(s.pending).toEqual({ postAs: "none" });
    // the edit is untouched
    expect(s.workflow).toBe("name: edited\n");
  });

  it("AC-19: confirming applies the option and drops the edits so the workflow is regenerated", () => {
    const s = run(edited(), { type: "requestTriggers", triggers: ["opened", "reopened"] }, { type: "confirmPending" });
    // the new option is applied
    expect(s.triggers).toEqual(["opened", "reopened"]);
    // the edits are gone and the files key changed, which triggers a new request
    expect(s.edited).toBe(false);
    expect(s.workflow).toBeNull();
    expect(s.pending).toBeNull();
    expect(filesKey(s, "acme/api")).not.toBe(s.generated?.key);
  });

  it("AC-100: cancelling keeps the option and the edited workflow", () => {
    const before = edited();
    const s = run(before, { type: "requestPostAs", postAs: "none" }, { type: "cancelPending" });
    // nothing changed compared with before the request
    expect(s).toEqual(before);
  });

  it("AC-19: without an edit the change applies at once", () => {
    const s = run(loaded(), { type: "requestPostAs", postAs: "pr_comment" });
    // no warning is needed
    expect(s.postAs).toBe("pr_comment");
    expect(s.pending).toBeNull();
  });

  it("AC-19: Continue is blocked while a change is pending", () => {
    const s = run({ ...edited(), step: 2 }, { type: "requestPostAs", postAs: "none" }, { type: "next" });
    // still on the Configure step
    expect(s.step).toBe(2);
  });
});

describe("workflow edits", () => {
  it("editing back to the generated text clears the edited flag and the rule errors", () => {
    const s = run(
      loaded(),
      { type: "editWorkflow", text: "x" },
      { type: "rulesChecked", errors: ["bad"] },
      { type: "editWorkflow", text: "name: a\n" },
    );
    // the text equals the generated one again
    expect(s.edited).toBe(false);
    expect(s.ruleErrors).toEqual([]);
  });

  it("AC-17: rule errors are kept while the workflow is edited", () => {
    const s = run(loaded(), { type: "editWorkflow", text: "x" }, { type: "rulesChecked", errors: ["a", "b"] });
    // both rules are listed
    expect(s.ruleErrors).toEqual(["a", "b"]);
  });
});

describe("AC-70: Update CI config prefill", () => {
  it("AC-70: the repo, triggers and post mode come from the installation", () => {
    const s = initialWizardState(inst({ triggers: ["reopened", "opened"], post_as: "pr_comment" }));
    // repo preselected, triggers in the server's order
    expect(s.repo).toBe("acme/api");
    expect(s.triggers).toEqual(["opened", "reopened"]);
    expect(s.postAs).toBe("pr_comment");
    // the wizard still starts on Target
    expect(s.step).toBe(0);
  });

  it("AC-70: the next workflow version is the highest version of the repo plus one", () => {
    // no installation: the first export is v1
    expect(nextWorkflowVersion([])).toBe(1);
    expect(nextWorkflowVersion(undefined)).toBe(1);
    // the highest wins, not the latest
    expect(
      nextWorkflowVersion([inst({ workflow_version: 3 }), inst({ id: "i2", workflow_version: 1 })]),
    ).toBe(4);
  });
});

describe("AC-15: replacement", () => {
  const list = [
    inst({ id: "a", agent_id: "ag2", status: "merged" }),
    inst({ id: "b", agent_id: "ag3", status: "pr_open" }),
    inst({ id: "c", agent_id: "ag4", status: "closed" }),
    inst({ id: "d", agent_id: "ag1", status: "merged" }),
  ];

  it("AC-15: only pending or merged installations of other agents count", () => {
    // ag1 is this agent, ag4 is closed
    expect(replacedInstallations(list, "ag1").map((i) => i.id)).toEqual(["a", "b"]);
  });

  it("AC-15: Continue needs the confirmation when something is replaced", () => {
    const base = { repo: "acme/api", providerOk: true };
    // replaced and not confirmed
    expect(canContinueFromTarget({ ...base, replaced: [1], confirmReplace: false })).toBe(false);
    // replaced and confirmed
    expect(canContinueFromTarget({ ...base, replaced: [1], confirmReplace: true })).toBe(true);
    // nothing replaced
    expect(canContinueFromTarget({ ...base, replaced: [], confirmReplace: false })).toBe(true);
  });

  it("AC-06: a non-OpenRouter agent or a missing repo blocks Continue", () => {
    // provider gate
    expect(canContinueFromTarget({ repo: "a/b", providerOk: false, replaced: [], confirmReplace: false })).toBe(false);
    // no repo
    expect(canContinueFromTarget({ repo: null, providerOk: true, replaced: [], confirmReplace: false })).toBe(false);
  });

  it("AC-15: choosing another repo resets the confirmation", () => {
    const s = run(initialWizardState(), { type: "selectRepo", repo: "a/b" }, { type: "setConfirmReplace", value: true }, {
      type: "selectRepo",
      repo: "c/d",
    });
    // the confirmation belongs to the earlier repo
    expect(s.confirmReplace).toBe(false);
  });
});

describe("request bodies", () => {
  it("sends the workflow override only for an edited workflow, and confirm_replace only when confirmed", () => {
    const s0 = initialWizardState();
    // plain
    expect(exportBody(s0, "a/b")).toEqual({
      repo: "a/b",
      target: "gha",
      post_as: "github_review",
      triggers: ["opened", "synchronize"],
    });
    // edited and confirmed
    expect(
      exportBody({ ...s0, edited: true, workflow: "w", confirmReplace: true }, "a/b"),
    ).toMatchObject({ workflow_override: "w", confirm_replace: true });
  });
});

describe("AC-17: ruleErrorsFrom", () => {
  it("AC-17: reads details.rules of a 422 ci_workflow_invalid", () => {
    const err = new ApiError("bad", 422, "ci_workflow_invalid", {
      rules: [
        { id: "a", message: "grants write-all" },
        { id: "b", message: "no fork guard" },
      ],
    });
    // every rule message, in order
    expect(ruleErrorsFrom(err)).toEqual(["grants write-all", "no fork guard"]);
  });

  it("AC-17: falls back to the message when the details are missing, and ignores other errors", () => {
    // no details
    expect(ruleErrorsFrom(new ApiError("bad yaml", 422, "ci_workflow_invalid"))).toEqual(["bad yaml"]);
    // another code
    expect(ruleErrorsFrom(new ApiError("boom", 500, "internal_error"))).toEqual([]);
    // not an ApiError
    expect(ruleErrorsFrom(new Error("x"))).toEqual([]);
  });
});

describe("files loading", () => {
  it("selects the workflow first and keeps an edited workflow when files arrive again", () => {
    const s = run(loaded(), { type: "editWorkflow", text: "mine" });
    // the workflow is selected on the first load
    expect(s.selectedPath).toBe(WORKFLOW);
    const again = run(s, { type: "filesLoaded", key: s.generated!.key, response: RESPONSE });
    // the edit is not overwritten
    expect(again.workflow).toBe("mine");
  });

  it("a failure is stored per key and Retry clears it", () => {
    const s = run(initialWizardState(), { type: "filesFailed", key: "k", error: new Error("x") });
    // stored for that key
    expect(s.filesError?.key).toBe("k");
    // Retry clears it so the next effect run asks again
    expect(run(s, { type: "retryFiles" }).filesError).toBeNull();
  });
});
