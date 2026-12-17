/* eval-case — shared by the PR page (preview of a finding) and the agent page (saved cases).
   Public surface only. */
export { CaseDialog } from "./CaseDialog";
export { CasePreviewDialog } from "./CasePreviewDialog";
export { ExpectationFields } from "./ExpectationFields";
export type { ExpectationFieldsProps } from "./ExpectationFields";
export { FrozenDiff } from "./FrozenDiff";
export { DialogPortal, ErrorLine, PendingButton } from "./dialog";
export { splitFrozenDiff } from "./helpers";
export type { FrozenFile } from "./helpers";
