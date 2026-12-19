/* eval-case — shared by the PR page (preview of a finding) and the agent page (saved cases).
   Public surface only. */
export { CaseDialog, NewCaseDialog } from "./CaseDialog";
export { CasePreviewDialog } from "./CasePreviewDialog";
export { DiscardChangesDialog, useDiscardGuard } from "./DiscardGuard";
export { ExpectationFields } from "./ExpectationFields";
export type { ExpectationFieldsProps } from "./ExpectationFields";
export { FrozenDiff } from "./FrozenDiff";
export { LatestResult } from "./LatestResult";
export { DialogPortal, ErrorLine, PendingButton } from "./dialog";
export { splitFrozenDiff } from "./helpers";
export type { FrozenFile } from "./helpers";
