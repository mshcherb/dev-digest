import type { GetPrIntent } from './get-pr-intent.js';

/** The stored intent of a PR as another module reads it. */
export interface StoredIntent {
  intent: string;
  inScope: string[];
  outOfScope: string[];
  stale: boolean;
}

/**
 * The stored intent for the PR brief. Computes nothing and never throws: no stored intent and a
 * failed read both answer null (the caller records "intent not available").
 */
export async function readStoredIntent(
  getPrIntent: Pick<GetPrIntent, 'execute'>,
  workspaceId: string,
  prId: string,
): Promise<StoredIntent | null> {
  try {
    const found = await getPrIntent.execute({ workspaceId, prId });
    if (!found) return null;
    const { intent, stale } = found;
    return {
      intent: intent.intent,
      inScope: intent.inScope,
      outOfScope: intent.outOfScope,
      stale,
    };
  } catch {
    return null;
  }
}
