import type { CutStage, MissingInput, SectionCut, SectionName } from './brief.js';
import {
  INPUT_BUDGET_TOKENS,
  MAX_CHARS_PER_TOKEN,
  SECTION_CAPS,
  SECTION_NAMES,
  TRUNCATION_MARKER,
} from './constants.js';
import { sectionCut, trustedNotes } from './missing.js';
import {
  HEADINGS,
  SYSTEM_PROMPT,
  rankedCallerLines,
  renderBlast,
  renderDiffFiles,
  renderDiffRoles,
  renderIntent,
  renderIssue,
  renderPrText,
  renderSpecDocument,
  type BlastInput,
  type DiffFileInput,
  type IntentInput,
  type IssueInput,
  type PrTextInput,
  type SpecDocumentInput,
} from './prompt.js';

/** Everything the model may see. There is no field for a hunk body. */
export interface BriefInputs {
  prText: PrTextInput;
  issue: IssueInput | null;
  intent: IntentInput | null;
  blast: BlastInput | null;
  files: readonly DiffFileInput[];
  specs: readonly SpecDocumentInput[];
  /** Missing and degraded inputs already known; cuts are added by `fitInput`. */
  missing: readonly MissingInput[];
}

export interface FitDeps {
  count(text: string): number;
  /** Untrusted-data wrapper; the label is always one of the constant section labels. */
  wrap(label: string, text: string): string;
}

export interface FittedInput {
  system: string;
  user: string;
  /** Tokens of each section as sent (heading and delimiters included); 0 when absent. */
  sectionTokens: Record<SectionName, number>;
  cuts: SectionCut[];
  totalTokens: number;
}

interface State {
  description: string;
  issueBody: string | null;
  intentBody: string | null;
  /** Ranked caller lines of the blast section, and how many are shown. */
  callers: string[];
  callersKept: number;
  /** Set when the blast section was cut below its callers (text cut inside the cap). */
  blastBody: string | null;
  statsBody: string;
  statsAsRoles: boolean;
  specsKept: number;
  cuts: SectionCut[];
}

/** Largest k in [lo, hi] for which `ok(k)` holds; `lo` when none does. `ok` must be monotone. */
function largest(lo: number, hi: number, ok: (k: number) => boolean): number {
  let best = lo;
  let low = lo;
  let high = hi;
  while (low <= high) {
    const mid = (low + high) >> 1;
    if (ok(mid)) {
      best = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  return best;
}

/** At most `max` characters, never splitting a surrogate pair. */
function clip(text: string, max: number): string {
  if (text.length <= max) return text;
  const end = /[\uD800-\uDBFF]/.test(text.charAt(max - 1)) ? max - 1 : max;
  return text.slice(0, end);
}

/**
 * Shortens `text` until `ok(candidate)` holds, keeping the longest prefix that
 * ends at a line boundary and then the marker. When not even the first line
 * fits, the first line is cut inside, at a code-point boundary, and the
 * marker still follows. Returns '' when nothing fits. `ok` must be monotone.
 */
function cutBody(text: string, ok: (candidate: string) => boolean): string {
  const lines = text.split('\n');
  const withLines = (k: number): string => `${lines.slice(0, k).join('\n')}\n${TRUNCATION_MARKER}`;
  if (lines.length > 1 && ok(withLines(1))) {
    return withLines(largest(1, lines.length - 1, (k) => ok(withLines(k))));
  }
  const points = Array.from(lines[0] ?? '');
  const withPoints = (n: number): string => `${points.slice(0, n).join('')}\n${TRUNCATION_MARKER}`;
  const n = largest(0, points.length, (m) => ok(withPoints(m)));
  return n === 0 ? '' : withPoints(n);
}

/** Longest run of non-space characters handed to the tokenizer in one piece. */
const RUN_SLICE = 32;

/**
 * Wraps a token counter so author text cannot stall the event loop: the BPE
 * tokenizer is quadratic on one long run without spaces (12 000 `a` take about
 * 9 s), so every run of non-space characters longer than `RUN_SLICE` is
 * counted in slices. Ordinary text is counted whole and gives the same number
 * as the plain counter.
 */
export function boundedCount(count: (text: string) => number): (text: string) => number {
  return (text) => {
    let total = 0;
    let plainFrom = 0;
    let i = 0;
    while (i < text.length) {
      if (/\s/.test(text.charAt(i))) {
        i += 1;
        continue;
      }
      let end = i + 1;
      while (end < text.length && !/\s/.test(text.charAt(end))) end += 1;
      if (end - i > RUN_SLICE) {
        if (i > plainFrom) total += count(text.slice(plainFrom, i));
        for (let at = i; at < end; at += RUN_SLICE) total += count(text.slice(at, Math.min(end, at + RUN_SLICE)));
        plainFrom = end;
      }
      i = end;
    }
    if (plainFrom < text.length) total += count(text.slice(plainFrom));
    return total;
  };
}

export function fitInput(inputs: BriefInputs, deps: FitDeps): FittedInput {
  const { wrap } = deps;
  const count = boundedCount(deps.count);
  const systemTokens = count(SYSTEM_PROMPT);
  const prTitle = inputs.prText.title;
  const issueTitle = inputs.issue?.title ?? '';
  const rankedCallers = inputs.blast ? rankedCallerLines(inputs.blast.callers) : [];

  const state: State = {
    description: clip(inputs.prText.description, SECTION_CAPS.pr_text * MAX_CHARS_PER_TOKEN),
    issueBody: inputs.issue ? clip(inputs.issue.body, SECTION_CAPS.linked_issue * MAX_CHARS_PER_TOKEN) : null,
    intentBody: inputs.intent ? renderIntent(inputs.intent) : null,
    callers: rankedCallers,
    callersKept: rankedCallers.length,
    blastBody: null,
    statsBody: renderDiffFiles(inputs.files),
    statsAsRoles: false,
    specsKept: inputs.specs.length,
    cuts: [],
  };
  const overChars: Record<SectionName, boolean> = {
    pr_text: inputs.prText.description.length > SECTION_CAPS.pr_text * MAX_CHARS_PER_TOKEN,
    linked_issue: (inputs.issue?.body.length ?? 0) > SECTION_CAPS.linked_issue * MAX_CHARS_PER_TOKEN,
    intent: (state.intentBody?.length ?? 0) > SECTION_CAPS.intent * MAX_CHARS_PER_TOKEN,
    blast: false,
    diff_stats: state.statsBody.length > SECTION_CAPS.diff_stats * MAX_CHARS_PER_TOKEN,
    specs: false,
  };
  if (overChars.intent && state.intentBody !== null) {
    state.intentBody = clip(state.intentBody, SECTION_CAPS.intent * MAX_CHARS_PER_TOKEN);
  }
  if (overChars.diff_stats) {
    state.statsBody = clip(state.statsBody, SECTION_CAPS.diff_stats * MAX_CHARS_PER_TOKEN);
  }

  const frame = (name: Exclude<SectionName, 'specs'>, body: string): string =>
    `${HEADINGS[name]}\n${wrap(name, body)}`;

  const blastText = (s: State): string | null => {
    if (!inputs.blast) return null;
    if (s.blastBody !== null) return s.blastBody;
    const text = renderBlast(inputs.blast, s.callers.slice(0, s.callersKept));
    return s.callersKept < s.callers.length ? `${text}\n${TRUNCATION_MARKER}` : text;
  };

  const specsText = (s: State, kept = s.specsKept): string | null => {
    if (kept <= 0) return null;
    const docs = inputs.specs
      .slice(0, kept)
      .map((doc) => wrap('spec_document', renderSpecDocument(doc)));
    return `${HEADINGS.specs}\n${docs.join('\n\n')}`;
  };

  const sectionsOf = (s: State): Record<SectionName, string | null> => {
    const blast = blastText(s);
    return {
      pr_text: frame('pr_text', renderPrText(prTitle, s.description)),
      linked_issue: s.issueBody === null ? null : frame('linked_issue', renderIssue(issueTitle, s.issueBody)),
      intent: s.intentBody === null ? null : frame('intent', s.intentBody),
      blast: blast === null ? null : frame('blast', blast),
      diff_stats:
        inputs.files.length === 0
          ? null
          : frame('diff_stats', s.statsAsRoles ? renderDiffRoles(inputs.files) : s.statsBody),
      specs: specsText(s),
    };
  };

  const userOf = (s: State, pending?: SectionCut): { user: string; sections: Record<SectionName, string | null> } => {
    const sections = sectionsOf(s);
    const cuts = pending ? [...s.cuts, pending] : s.cuts;
    const notes = trustedNotes([
      ...inputs.missing,
      ...cuts.map((c) => sectionCut(c.section, c.stage)),
    ]);
    const parts: string[] = [];
    for (const name of SECTION_NAMES) {
      const text = sections[name];
      if (text !== null) parts.push(text);
    }
    if (notes.length > 0) parts.push(`${HEADINGS.notes}\n${notes.join('\n')}`);
    return { user: parts.join('\n\n'), sections };
  };

  const tokensOf = (section: SectionName, s: State): number => {
    const text = sectionsOf(s)[section];
    return text === null ? 0 : count(text);
  };
  const record = (section: SectionName, stage: CutStage): void => {
    state.cuts.push({ section, stage });
  };

  // ---- Stage 1: caps ----
  const capOf = (section: SectionName): number => SECTION_CAPS[section];

  if (overChars.pr_text || tokensOf('pr_text', state) > capOf('pr_text')) {
    state.description = cutBody(state.description, (c) =>
      count(frame('pr_text', renderPrText(prTitle, c))) <= capOf('pr_text'),
    );
    record('pr_text', 'cap');
  }
  if (state.issueBody !== null && (overChars.linked_issue || tokensOf('linked_issue', state) > capOf('linked_issue'))) {
    state.issueBody = cutBody(state.issueBody, (c) =>
      count(frame('linked_issue', renderIssue(issueTitle, c))) <= capOf('linked_issue'),
    );
    record('linked_issue', 'cap');
  }
  if (state.intentBody !== null && (overChars.intent || tokensOf('intent', state) > capOf('intent'))) {
    state.intentBody = cutBody(state.intentBody, (c) => count(frame('intent', c)) <= capOf('intent'));
    record('intent', 'cap');
  }
  if (inputs.blast && tokensOf('blast', state) > capOf('blast')) {
    const fits = (kept: number): boolean => {
      const text = renderBlast(inputs.blast as BlastInput, state.callers.slice(0, kept));
      const body = kept < state.callers.length ? `${text}\n${TRUNCATION_MARKER}` : text;
      return count(frame('blast', body)) <= capOf('blast');
    };
    if (fits(0)) {
      state.callersKept = largest(0, state.callers.length - 1, fits);
    } else {
      state.callersKept = 0;
      state.blastBody = cutBody(renderBlast(inputs.blast, []), (c) => count(frame('blast', c)) <= capOf('blast'));
    }
    record('blast', 'cap');
  }
  if (
    inputs.files.length > 0 &&
    (overChars.diff_stats || tokensOf('diff_stats', state) > capOf('diff_stats'))
  ) {
    state.statsBody = cutBody(state.statsBody, (c) => count(frame('diff_stats', c)) <= capOf('diff_stats'));
    record('diff_stats', 'cap');
  }
  if (state.specsKept > 0 && tokensOf('specs', state) > capOf('specs')) {
    state.specsKept = largest(0, state.specsKept - 1, (k) => {
      const text = specsText(state, k);
      return text === null || count(text) <= capOf('specs');
    });
    record('specs', 'cap');
  }

  // ---- Stage 2: budget, only when the capped total is still over ----
  const fitsBudget = (s: State, pending: SectionCut): boolean =>
    systemTokens + count(userOf(s, pending).user) <= INPUT_BUDGET_TOKENS;
  const overBudget = (): boolean => systemTokens + count(userOf(state).user) > INPUT_BUDGET_TOKENS;

  if (overBudget()) {
    // 1. spec documents, last first, down to none
    if (state.specsKept > 0) {
      const pending: SectionCut = { section: 'specs', stage: 'budget' };
      state.specsKept = largest(0, state.specsKept - 1, (k) => fitsBudget({ ...state, specsKept: k }, pending));
      record('specs', 'budget');
    }
  }
  if (overBudget() && state.issueBody !== null && state.issueBody !== '') {
    // 2. linked issue body, down to the title only
    const pending: SectionCut = { section: 'linked_issue', stage: 'budget' };
    state.issueBody = cutBody(state.issueBody, (c) => fitsBudget({ ...state, issueBody: c }, pending));
    record('linked_issue', 'budget');
  }
  if (overBudget() && state.description !== '') {
    // 3. PR description, down to the title only
    const pending: SectionCut = { section: 'pr_text', stage: 'budget' };
    state.description = cutBody(state.description, (c) => fitsBudget({ ...state, description: c }, pending));
    record('pr_text', 'budget');
  }
  if (overBudget() && inputs.blast && state.blastBody === null && state.callersKept > 0) {
    // 4. blast caller files, lowest rank first, down to summary and changed-symbol files
    const pending: SectionCut = { section: 'blast', stage: 'budget' };
    state.callersKept = largest(0, state.callersKept - 1, (k) => fitsBudget({ ...state, callersKept: k }, pending));
    record('blast', 'budget');
  }
  if (overBudget() && inputs.files.length > 0 && !state.statsAsRoles) {
    // 5. per-file stats replaced by file counts per role
    state.statsAsRoles = true;
    record('diff_stats', 'budget');
  }

  const { user, sections } = userOf(state);
  const sectionTokens = {} as Record<SectionName, number>;
  for (const name of SECTION_NAMES) {
    const text = sections[name];
    sectionTokens[name] = text === null ? 0 : count(text);
  }
  return {
    system: SYSTEM_PROMPT,
    user,
    sectionTokens,
    cuts: state.cuts.map((c) => ({ ...c })),
    totalTokens: systemTokens + count(user),
  };
}
