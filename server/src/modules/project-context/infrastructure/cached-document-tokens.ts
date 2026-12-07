import { readFile } from 'node:fs/promises';
import type { DocumentTokens, ScannedDocument, TokenCounter } from '../application/ports.js';

interface Cached {
  size: number;
  mtimeMs: number;
  tokens: number;
}

/**
 * Token counts for the listing only, keyed by (clone, real path, size, mtime).
 * Run-time counts never use this cache: they count the text that was read.
 */
export class CachedDocumentTokens implements DocumentTokens {
  private readonly byRoot = new Map<string, Map<string, Cached>>();

  constructor(private readonly tokenizer: TokenCounter) {}

  async count(root: string, entry: ScannedDocument): Promise<number> {
    let cache = this.byRoot.get(root);
    if (!cache) {
      cache = new Map();
      this.byRoot.set(root, cache);
    }
    const hit = cache.get(entry.real);
    if (hit && hit.size === entry.sizeBytes && hit.mtimeMs === entry.mtimeMs) return hit.tokens;
    const text = (await readFile(entry.real)).toString('utf8');
    const tokens = this.tokenizer.count(text);
    cache.set(entry.real, { size: entry.sizeBytes, mtimeMs: entry.mtimeMs, tokens });
    return tokens;
  }

  forget(root: string): void {
    this.byRoot.delete(root);
  }
}
