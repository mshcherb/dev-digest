/** Maximum project-context tokens injected into one model call (AC-23, NFR-02). */
export const RUN_BUDGET_TOKENS = 12000;
/** A document larger than this is neither listed nor read (AC-20, AC-22). */
export const MAX_DOCUMENT_BYTES = 256 * 1024;
/** The list shows at most this many documents (AC-34). */
export const LIST_LIMIT = 500;
/** Above this many tokens the tabs warn (AC-12). */
export const SOFT_CAP_TOKENS = 4000;
/** A path is at most this many UTF-8 bytes (heading is trusted text). */
export const MAX_PATH_BYTES = 1024;
/** Folder names that give a document its source label, shown in the empty state. */
export const SCANNED_FOLDERS = ['specs', 'docs', 'insights'] as const;
