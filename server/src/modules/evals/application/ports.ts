/** Ports of the evals module. Each step adds the ports it defines; implementations live in `infrastructure/`. */

/** Reads a unified diff as text. */
export interface DiffInspector {
  /**
   * The section of one file, matched by exact path, or null when the diff has no section with
   * hunks for that path. One trailing newline is dropped. Never falls back to the whole diff.
   */
  sectionFor(raw: string, path: string): string | null;
  /** Files with hunks and the new-side lines their hunks cover (the lines the grounding gate accepts). */
  files(raw: string): { path: string; lines: Set<number> }[];
}

/** Hex SHA-256 of the UTF-8 text. */
export interface Hasher {
  sha256(text: string): string;
}
