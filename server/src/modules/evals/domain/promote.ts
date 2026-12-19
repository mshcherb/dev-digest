import { diffConfig, type RunConfig } from './config-diff.js';

export type PromoteReason = 'already_current' | 'agent_deleted';

/** Whether a run's configuration can become the agent's next version, and what that would not bring back. */
export interface PromoteState {
  available: boolean;
  reason: PromoteReason | null;
  /** Names of the skills that differ between the run and the agent now; never skill text. Empty when unavailable. */
  skillsNotRestored: string[];
}

const unavailable = (reason: PromoteReason): PromoteState => ({ available: false, reason, skillsNotRestored: [] });

/**
 * Promote saves provider, model, system prompt and strategy only (AC-88). `current` is the agent's
 * configuration now, null when the agent no longer exists. Skills are compared with the existing
 * `diffConfig`: added, removed, edited, reordered or disabled skills all show up in its `skills`.
 */
export function promoteState(run: RunConfig, current: RunConfig | null): PromoteState {
  if (current === null) return unavailable('agent_deleted');
  const diff = diffConfig(run, current);
  const same =
    !diff.provider.changed &&
    !diff.model.changed &&
    !diff.strategy.changed &&
    run.systemPrompt === current.systemPrompt;
  if (same) return unavailable('already_current');
  return { available: true, reason: null, skillsNotRestored: diff.skills.map((s) => s.name) };
}
