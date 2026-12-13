import type { CutStage, MissingInput, SectionName } from './brief.js';
import { SECTION_NAMES } from './constants.js';

/**
 * Vocabulary of `meta.missing_inputs`. The server writes it, the client renders
 * it from messages, the model gets it as trusted lines. Constructors only: no
 * repository-, author- or model-chosen text except the document path, which
 * never reaches a trusted line.
 */

export type SkipReason = 'missing' | 'unreadable' | 'too_large' | 'refused';
const SKIP_REASONS: readonly SkipReason[] = ['missing', 'unreadable', 'too_large', 'refused'];

const BLAST_REASONS = [
  'flag_off',
  'index_failed',
  'index_partial',
  'repo_too_large',
  'no_data',
  'read_failed',
] as const;

export const SPEC_DOCUMENT_PREFIX = 'spec_document:';
export const SECTION_PREFIX = 'section:';

export const intentNotAvailable = (): MissingInput => ({ input: 'intent', reason: 'not_available' });
export const intentOutdated = (): MissingInput => ({ input: 'intent', reason: 'outdated' });
export const blastPartial = (degradedReason: string): MissingInput => ({
  input: 'blast_radius',
  reason: `partial:${degradedReason}`,
});
export const blastUnavailable = (degradedReasonOrReadFailed: string): MissingInput => ({
  input: 'blast_radius',
  reason: `unavailable:${degradedReasonOrReadFailed}`,
});
export const linkedIssueNotReferenced = (): MissingInput => ({
  input: 'linked_issue',
  reason: 'not_referenced',
});
export const linkedIssueUnavailable = (): MissingInput => ({
  input: 'linked_issue',
  reason: 'unavailable',
});
export const descriptionEmpty = (): MissingInput => ({ input: 'description', reason: 'empty' });
export const specsNoneAttached = (): MissingInput => ({ input: 'specs', reason: 'none_attached' });
export const specsNotCloned = (): MissingInput => ({ input: 'specs', reason: 'not_cloned' });
export const specDocumentSkipped = (path: string, reason: SkipReason): MissingInput => ({
  input: `${SPEC_DOCUMENT_PREFIX}${path}`,
  reason,
});
export const sectionCut = (section: SectionName, stage: CutStage): MissingInput => ({
  input: `${SECTION_PREFIX}${section}`,
  reason: stage,
});

/** Reason codes each plain input may carry in a trusted line. */
const ALLOWED: Record<string, readonly string[]> = {
  intent: ['not_available', 'outdated'],
  linked_issue: ['not_referenced', 'unavailable'],
  description: ['empty'],
  specs: ['none_attached', 'not_cloned'],
};

/** `partial:<r>` / `unavailable:<r>` with `r` from the fixed degraded vocabulary. */
function blastCode(reason: string): string | null {
  for (const kind of ['partial', 'unavailable']) {
    if (!reason.startsWith(`${kind}:`)) continue;
    const rest = reason.slice(kind.length + 1);
    return (BLAST_REASONS as readonly string[]).includes(rest) ? reason : kind;
  }
  return null;
}

function isSection(name: string): name is SectionName {
  return (SECTION_NAMES as readonly string[]).includes(name);
}

/**
 * The trusted lines for the model (AC-19): `cut: <section> (<cap|budget>)`,
 * `not available: <input> (<reason code>)`, and one counted line for skipped
 * spec documents. Entries outside the vocabulary yield no line; no path, title
 * or other untrusted text is ever copied.
 */
export function trustedNotes(missing: readonly MissingInput[]): string[] {
  const notes: string[] = [];
  const skipped: Record<SkipReason, number> = { missing: 0, unreadable: 0, too_large: 0, refused: 0 };
  let skippedAt = -1;
  for (const entry of missing) {
    if (entry.input.startsWith(SECTION_PREFIX)) {
      const section = entry.input.slice(SECTION_PREFIX.length);
      if (isSection(section) && (entry.reason === 'cap' || entry.reason === 'budget')) {
        notes.push(`cut: ${section} (${entry.reason})`);
      }
    } else if (entry.input.startsWith(SPEC_DOCUMENT_PREFIX)) {
      const reason = SKIP_REASONS.find((r) => r === entry.reason);
      if (!reason) continue;
      if (skippedAt === -1) {
        skippedAt = notes.length;
        notes.push('');
      }
      skipped[reason] += 1;
    } else if (entry.input === 'blast_radius') {
      const code = blastCode(entry.reason);
      if (code) notes.push(`not available: blast_radius (${code})`);
    } else if (Object.hasOwn(ALLOWED, entry.input) && ALLOWED[entry.input]?.includes(entry.reason)) {
      notes.push(`not available: ${entry.input} (${entry.reason})`);
    }
  }
  if (skippedAt !== -1) {
    const total = SKIP_REASONS.reduce((sum, r) => sum + skipped[r], 0);
    const parts = SKIP_REASONS.map((r) => `${r}: ${skipped[r]}`).join(', ');
    notes[skippedAt] = `not available: ${total} spec documents skipped (${parts})`;
  }
  return notes;
}
