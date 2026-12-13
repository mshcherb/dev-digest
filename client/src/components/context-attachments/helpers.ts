/* Pure rules of the Context attachments panel: which rows to show, in what order, and the token total. */
import type { AttachedDocument, ContextSource, InheritedDocument, ProjectDocument } from "@/lib/types";
import { SOFT_CAP_TOKENS } from "./constants";

export interface Row {
  path: string;
  source: ContextSource | null;
  tokens: number | null;
  /** In the owner's own saved list. */
  attached: boolean;
  /** Stored but no longer discovered. */
  missing: boolean;
}

/**
 * Own attached rows first, in saved order (missing ones included), then the other discovered documents
 * in list order. A document that only a linked skill attaches is not repeated here (shown read-only).
 */
export function buildRows(
  documents: readonly ProjectDocument[],
  attached: readonly AttachedDocument[],
  inheritedPaths: readonly string[] = [],
): Row[] {
  const byPath = new Map(documents.map((d) => [d.path, d]));
  const own = new Set<string>();
  const rows: Row[] = [];
  for (const a of attached) {
    if (own.has(a.path)) continue;
    own.add(a.path);
    const doc = byPath.get(a.path);
    rows.push({
      path: a.path,
      source: doc?.source ?? a.source,
      tokens: doc?.tokens ?? a.tokens,
      attached: true,
      missing: a.missing && !doc,
    });
  }
  const inherited = new Set(inheritedPaths);
  for (const d of documents) {
    if (own.has(d.path) || inherited.has(d.path)) continue;
    rows.push({ path: d.path, source: d.source, tokens: d.tokens, attached: false, missing: false });
  }
  return rows;
}

/** View filter: rows whose path contains the text, case-insensitive. Attachments are not touched. */
export function filterRows<T extends { path: string }>(rows: readonly T[], query: string): T[] {
  const q = query.trim().toLowerCase();
  return q ? rows.filter((r) => r.path.toLowerCase().includes(q)) : [...rows];
}

/**
 * Tokens of the effective documents: own paths, then inherited paths, each path once. A path with no
 * known (present) document, that is a missing one, counts 0.
 */
export function effectiveTokens(
  known: readonly { path: string; tokens: number | null }[],
  ownPaths: readonly string[],
  inheritedPaths: readonly string[] = [],
): number {
  const tokensOf = new Map<string, number>();
  for (const k of known) if (k.tokens != null) tokensOf.set(k.path, k.tokens);
  let total = 0;
  for (const path of new Set([...ownPaths, ...inheritedPaths])) total += tokensOf.get(path) ?? 0;
  return total;
}

/** Documents the owner attaches itself and that are still present. */
export function attachedCount(rows: readonly Pick<Row, "attached" | "missing">[]): number {
  return rows.filter((r) => r.attached && !r.missing).length;
}

export const overSoftCap = (tokens: number): boolean => tokens > SOFT_CAP_TOKENS;

/** Token sources for `effectiveTokens`: the discovered list first, then rows the owner context knows. */
export function knownTokens(
  documents: readonly ProjectDocument[],
  ...extra: readonly (readonly (AttachedDocument | InheritedDocument)[])[]
): { path: string; tokens: number | null }[] {
  const seen = new Set(documents.map((d) => d.path));
  const out: { path: string; tokens: number | null }[] = documents.map((d) => ({ path: d.path, tokens: d.tokens }));
  for (const rows of extra) {
    for (const r of rows) {
      if (r.missing || r.tokens == null || seen.has(r.path)) continue;
      seen.add(r.path);
      out.push({ path: r.path, tokens: r.tokens });
    }
  }
  return out;
}

/** Which message explains a failed document list. */
export function listErrorKey(error: unknown): "repo_not_cloned" | "repo_clone_unreadable" | "generic" {
  const code = (error as { code?: string } | null)?.code;
  return code === "repo_not_cloned" || code === "repo_clone_unreadable" ? code : "generic";
}
