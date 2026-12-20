import { diffLines, type LineDiffEntry } from './line-diff.js';

/** What reached the model for one run, as the snapshot stored it. Skills are in prompt order. */
export interface RunConfig {
  provider: string;
  model: string;
  strategy: string;
  systemPrompt: string;
  skills: { id: string; name: string; text: string }[];
}

export interface ValueChange {
  old: string;
  new: string;
  changed: boolean;
}

export type SkillChangeKind = 'added' | 'removed' | 'reordered' | 'text_changed' | 'reordered_and_changed';

export interface SkillChange {
  id: string;
  name: string;
  change: SkillChangeKind;
}

export interface ConfigDiff {
  provider: ValueChange;
  model: ValueChange;
  strategy: ValueChange;
  /** Only skills that differ; new order first, then the removed ones. */
  skills: SkillChange[];
  /** Line diff of the two system prompts. */
  promptDiff: LineDiffEntry[];
}

const change = (o: string, n: string): ValueChange => ({ old: o, new: n, changed: o !== n });

/**
 * Ids of the common skills that moved. Among the skills both runs have, the longest run that keeps
 * its relative order stays put; every other one counts as moved, so moving one skill to the end
 * reports one skill, not all of them. Ties go to the earlier skill of the old order.
 */
function movedIds(oldIds: string[], newIds: string[]): Set<string> {
  const inNew = new Set(newIds);
  const inOld = new Set(oldIds);
  const common = oldIds.filter((id) => inNew.has(id));
  const newPos = newIds.filter((id) => inOld.has(id));
  const seq = common.map((id) => newPos.indexOf(id));
  // Longest increasing subsequence of `seq` (the lists are short: skills of one agent).
  const len: number[] = [];
  const prev: number[] = [];
  let best = -1;
  for (let i = 0; i < seq.length; i++) {
    len[i] = 1;
    prev[i] = -1;
    for (let k = 0; k < i; k++) {
      if (seq[k]! < seq[i]! && len[k]! + 1 > len[i]!) {
        len[i] = len[k]! + 1;
        prev[i] = k;
      }
    }
    if (best === -1 || len[i]! > len[best]!) best = i;
  }
  const stay = new Set<string>();
  for (let i = best; i >= 0; i = prev[i]!) stay.add(common[i]!);
  return new Set(common.filter((id) => !stay.has(id)));
}

/** Changes of provider, model, strategy and skills, and the line diff of the prompts (AC-61). */
export function diffConfig(oldConfig: RunConfig, newConfig: RunConfig): ConfigDiff {
  const oldById = new Map(oldConfig.skills.map((s) => [s.id, s]));
  const newById = new Map(newConfig.skills.map((s) => [s.id, s]));
  const moved = movedIds(
    oldConfig.skills.map((s) => s.id),
    newConfig.skills.map((s) => s.id),
  );

  const skills: SkillChange[] = [];
  for (const s of newConfig.skills) {
    const before = oldById.get(s.id);
    if (!before) {
      skills.push({ id: s.id, name: s.name, change: 'added' });
      continue;
    }
    const reordered = moved.has(s.id);
    const edited = before.text !== s.text;
    if (reordered && edited) skills.push({ id: s.id, name: s.name, change: 'reordered_and_changed' });
    else if (reordered) skills.push({ id: s.id, name: s.name, change: 'reordered' });
    else if (edited) skills.push({ id: s.id, name: s.name, change: 'text_changed' });
  }
  for (const s of oldConfig.skills) {
    if (!newById.has(s.id)) skills.push({ id: s.id, name: s.name, change: 'removed' });
  }

  return {
    provider: change(oldConfig.provider, newConfig.provider),
    model: change(oldConfig.model, newConfig.model),
    strategy: change(oldConfig.strategy, newConfig.strategy),
    skills,
    promptDiff: diffLines(oldConfig.systemPrompt, newConfig.systemPrompt),
  };
}
