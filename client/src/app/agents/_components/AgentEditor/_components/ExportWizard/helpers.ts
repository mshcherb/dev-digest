/* Pure state and rules of the Export to CI wizard: the reducer, the request bodies and the
   checks that gate Continue and Install. No React here; `hooks/useExportWizard.ts` wires the effects. */
import type {
  CiFile,
  CiFilesRequestBody,
  CiFilesResponse,
  CiInstallation,
  CiPostAs,
  CiTrigger,
} from "@devdigest/shared";
import { ApiError } from "@/lib/api";
import { ALL_TRIGGERS, DEFAULT_POST_AS, DEFAULT_TRIGGERS, LAST_STEP } from "./constants";

export type InstallAction = "open_pr" | "zip";
export type RunnerFile = CiFilesResponse["runner_files"][number];

/** A Configure change that waits for the user to confirm that edits will be replaced (AC-19). */
export type PendingOption = { triggers: CiTrigger[] } | { postAs: CiPostAs };

export interface GeneratedFiles {
  /** `filesKey` of the options these files were generated for. */
  key: string;
  files: CiFile[];
  runnerFiles: RunnerFile[];
}

export interface WizardState {
  step: number;
  /** The repository the user picked; null means "the default one" (active repo). */
  repo: string | null;
  confirmReplace: boolean;
  triggers: CiTrigger[];
  postAs: CiPostAs;
  installAction: InstallAction;
  generated: GeneratedFiles | null;
  filesError: { key: string; error: unknown } | null;
  /** Current text of the workflow; null until the first files arrive. */
  workflow: string | null;
  /** True while `workflow` differs from the generated text. */
  edited: boolean;
  /** Broken rules of the edited workflow, from the last server check. */
  ruleErrors: string[];
  selectedPath: string | null;
  pending: PendingOption | null;
}

export type WizardAction =
  | { type: "next" }
  | { type: "back" }
  | { type: "selectRepo"; repo: string }
  | { type: "setConfirmReplace"; value: boolean }
  | { type: "requestTriggers"; triggers: CiTrigger[] }
  | { type: "requestPostAs"; postAs: CiPostAs }
  | { type: "confirmPending" }
  | { type: "cancelPending" }
  | { type: "setInstallAction"; action: InstallAction }
  | { type: "filesLoaded"; key: string; response: CiFilesResponse }
  | { type: "filesFailed"; key: string; error: unknown }
  | { type: "retryFiles" }
  | { type: "selectFile"; path: string }
  | { type: "editWorkflow"; text: string }
  | { type: "rulesChecked"; errors: string[] };

const WORKFLOW_PATH = /^\.github\/workflows\/[^/]+\.ya?ml$/;

export function isWorkflowFile(path: string): boolean {
  return WORKFLOW_PATH.test(path);
}

export function workflowFile(files: readonly CiFile[]): CiFile | undefined {
  return files.find((f) => isWorkflowFile(f.path));
}

/** Triggers in the server's order, without duplicates or unknown values. */
function orderTriggers(triggers: readonly CiTrigger[]): CiTrigger[] {
  return ALL_TRIGGERS.filter((t) => triggers.includes(t));
}

/** Initial state; `prefill` is the installation behind "Update CI config" (AC-70). */
export function initialWizardState(prefill?: CiInstallation | null): WizardState {
  return {
    step: 0,
    repo: prefill?.repo ?? null,
    confirmReplace: false,
    triggers: prefill?.triggers.length ? orderTriggers(prefill.triggers) : [...DEFAULT_TRIGGERS],
    postAs: prefill?.post_as ?? DEFAULT_POST_AS,
    installAction: "open_pr",
    generated: null,
    filesError: null,
    workflow: null,
    edited: false,
    ruleErrors: [],
    selectedPath: null,
    pending: null,
  };
}

/** Identity of the options the generated files depend on; a different key means "generate again". */
export function filesKey(state: Pick<WizardState, "triggers" | "postAs" | "confirmReplace">, repo: string | null): string {
  return JSON.stringify([repo, orderTriggers(state.triggers), state.postAs, state.confirmReplace]);
}

/** Drop the edits: the next generated files bring a fresh workflow. */
function withoutEdits(state: WizardState): WizardState {
  return { ...state, workflow: null, edited: false, ruleErrors: [] };
}

function applyOption(state: WizardState, option: PendingOption): WizardState {
  return "triggers" in option
    ? { ...state, triggers: orderTriggers(option.triggers) }
    : { ...state, postAs: option.postAs };
}

export function wizardReducer(state: WizardState, action: WizardAction): WizardState {
  switch (action.type) {
    case "next":
      return state.pending ? state : { ...state, step: Math.min(state.step + 1, LAST_STEP) };
    case "back":
      // Everything else stays: Back only moves the step (AC-78).
      return { ...state, step: Math.max(state.step - 1, 0) };
    case "selectRepo":
      if (action.repo === state.repo) return state;
      return withoutEdits({ ...state, repo: action.repo, confirmReplace: false });
    case "setConfirmReplace":
      return { ...state, confirmReplace: action.value };
    case "requestTriggers": {
      const triggers = orderTriggers(action.triggers);
      if (triggers.length === 0) return state; // at least one (AC-18)
      if (triggers.join() === state.triggers.join()) return state;
      return state.edited ? { ...state, pending: { triggers } } : applyOption(state, { triggers });
    }
    case "requestPostAs":
      if (action.postAs === state.postAs) return state;
      return state.edited
        ? { ...state, pending: { postAs: action.postAs } }
        : applyOption(state, { postAs: action.postAs });
    case "confirmPending":
      return state.pending ? withoutEdits({ ...applyOption(state, state.pending), pending: null }) : state;
    case "cancelPending":
      return { ...state, pending: null }; // option and edits stay (AC-100)
    case "setInstallAction":
      return { ...state, installAction: action.action };
    case "filesLoaded": {
      const wf = workflowFile(action.response.files);
      const keep = state.edited && state.workflow !== null;
      return {
        ...state,
        generated: { key: action.key, files: action.response.files, runnerFiles: action.response.runner_files },
        filesError: null,
        workflow: keep ? state.workflow : (wf?.contents ?? null),
        selectedPath:
          state.selectedPath && action.response.files.some((f) => f.path === state.selectedPath)
            ? state.selectedPath
            : (wf?.path ?? action.response.files[0]?.path ?? null),
      };
    }
    case "filesFailed":
      return { ...state, filesError: { key: action.key, error: action.error } };
    case "retryFiles":
      return { ...state, filesError: null };
    case "selectFile":
      return { ...state, selectedPath: action.path };
    case "editWorkflow": {
      const original = state.generated ? workflowFile(state.generated.files)?.contents : undefined;
      const edited = action.text !== original;
      return { ...state, workflow: action.text, edited, ruleErrors: edited ? state.ruleErrors : [] };
    }
    case "rulesChecked":
      return state.edited ? { ...state, ruleErrors: action.errors } : state;
  }
}

/** Highest workflow version among a repository's installations, plus one (AC-22, AC-70). */
export function nextWorkflowVersion(installations: readonly CiInstallation[] | undefined): number {
  return Math.max(0, ...(installations ?? []).map((i) => i.workflow_version)) + 1;
}

/** Installations of other agents that this export would replace: pending or merged (AC-15). */
export function replacedInstallations(
  installations: readonly CiInstallation[] | undefined,
  agentId: string,
): CiInstallation[] {
  return (installations ?? []).filter(
    (i) => i.agent_id !== agentId && (i.status === "pr_open" || i.status === "merged"),
  );
}

export function canContinueFromTarget(input: {
  repo: string | null;
  providerOk: boolean;
  replaced: readonly unknown[];
  confirmReplace: boolean;
}): boolean {
  return !!input.repo && input.providerOk && (input.replaced.length === 0 || input.confirmReplace);
}

/** Body shared by `ci-files` and `export-ci` (the zip and the PR carry the same files). */
export function exportBody(
  state: Pick<WizardState, "triggers" | "postAs" | "confirmReplace" | "edited" | "workflow">,
  repo: string,
): CiFilesRequestBody {
  return {
    repo,
    target: "gha",
    post_as: state.postAs,
    triggers: orderTriggers(state.triggers),
    ...(state.confirmReplace ? { confirm_replace: true } : {}),
    ...(state.edited && state.workflow !== null ? { workflow_override: state.workflow } : {}),
  };
}

/** The broken rules of a 422 `ci_workflow_invalid` (`details.rules[].message`); empty for any other error. */
export function ruleErrorsFrom(error: unknown): string[] {
  if (!(error instanceof ApiError) || error.code !== "ci_workflow_invalid") return [];
  const rules = (error.details as { rules?: unknown } | null | undefined)?.rules;
  if (!Array.isArray(rules)) return [error.message];
  const out = rules.flatMap((r): string[] => {
    if (typeof r === "string") return [r];
    const m = (r as { message?: unknown } | null)?.message;
    return typeof m === "string" ? [m] : [];
  });
  return out.length ? out : [error.message];
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}
