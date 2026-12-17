/* diff-viewer — unified-diff viewer with optional inline GitHub comments.
   Public surface: the DiffViewer component + the DiffCommentApi contract. */
export { DiffViewer } from "./DiffViewer";
export { hasNewSideLine, parsePatch } from "./helpers";
export type { Line } from "./helpers";
export type { DiffHighlight } from "./highlight";
export { OutsideFindings } from "./OutsideFindings";
export type { DiffCommentApi } from "./comments";
export { hasOpenFinding } from "./findings";
export type { DiffFindingsApi } from "./findings";
export { opensByDefault } from "./open-state";
export type { DiffOpenApi } from "./open-state";
