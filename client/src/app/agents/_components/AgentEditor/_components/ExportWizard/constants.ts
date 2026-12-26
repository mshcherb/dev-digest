import type { CiPostAs, CiTrigger } from "@devdigest/shared";

/** The `pull_request` activity types the wizard offers, in the order the server lists them. */
export const ALL_TRIGGERS = ["opened", "synchronize", "reopened"] as const satisfies readonly CiTrigger[];

/** On by default (AC-18); `reopened` is off. */
export const DEFAULT_TRIGGERS: readonly CiTrigger[] = ["opened", "synchronize"];

export const POST_AS_VALUES = ["github_review", "pr_comment", "none"] as const satisfies readonly CiPostAs[];
export const DEFAULT_POST_AS: CiPostAs = "github_review";

/** `messages/en/ci.json` keys under `exportWizard.configure.postAs`. */
export const POST_AS_LABEL_KEY = {
  github_review: "githubReview",
  pr_comment: "prComment",
  none: "none",
} as const satisfies Record<CiPostAs, string>;

export const STEP_KEYS = ["target", "preview", "configure", "install"] as const;
export const LAST_STEP = STEP_KEYS.length - 1;

/** Quiet time after the last keystroke before an edited workflow is checked on the server. */
export const VALIDATE_DEBOUNCE_MS = 400;

export const MEMORY_FILE_PATH = ".devdigest/memory.jsonl";
