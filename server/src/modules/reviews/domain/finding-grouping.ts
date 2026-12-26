/**
 * Location clusters and duplicate groups of the findings of one multi-agent run
 * (pure and deterministic: the same set of findings gives the same output in any
 * input order). Stored findings are never changed.
 */

export type GroupSeverity = 'CRITICAL' | 'WARNING' | 'SUGGESTION';

export interface GroupableFinding {
  id: string;
  runId: string;
  /** Position of the run in column order (`ran_at`, then id). */
  runOrder: number;
  file: string;
  startLine: number;
  endLine: number;
  severity: GroupSeverity;
  category: string;
  title: string;
  confidence: number;
}

export const SEVERITY_RANK: Record<GroupSeverity, number> = { CRITICAL: 3, WARNING: 2, SUGGESTION: 1 };

/** Titles whose word sets are at least this similar are duplicates. */
export const TITLE_JACCARD_THRESHOLD = 0.3;

const cmp = (a: string | number, b: string | number): number => (a < b ? -1 : a > b ? 1 : 0);

/** Canonical order: `(file, start, end, runOrder, id)`. */
export function compareCanonical(a: GroupableFinding, b: GroupableFinding): number {
  return (
    cmp(a.file, b.file) ||
    cmp(a.startLine, b.startLine) ||
    cmp(a.endLine, b.endLine) ||
    cmp(a.runOrder, b.runOrder) ||
    cmp(a.id, b.id)
  );
}

/** Best first: highest severity, highest confidence, earliest run, lowest id (AC-19). */
export function compareRepresentative(a: GroupableFinding, b: GroupableFinding): number {
  return (
    SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity] ||
    b.confidence - a.confidence ||
    a.runOrder - b.runOrder ||
    cmp(a.id, b.id)
  );
}

export function pickRepresentative(members: readonly GroupableFinding[]): GroupableFinding {
  return [...members].sort(compareRepresentative)[0]!;
}

export function highestSeverity(members: readonly GroupableFinding[]): GroupSeverity {
  return pickRepresentative(members).severity;
}

export interface LocationCluster {
  file: string;
  startLine: number;
  endLine: number;
  /** In canonical order. */
  findings: GroupableFinding[];
}

/** Same file and overlapping inclusive ranges, merged transitively (sweep over sorted starts). */
export function clusterByLocation(findings: readonly GroupableFinding[]): LocationCluster[] {
  const sorted = [...findings].sort(compareCanonical);
  const clusters: LocationCluster[] = [];
  let current: LocationCluster | undefined;
  for (const f of sorted) {
    if (current && current.file === f.file && f.startLine <= current.endLine) {
      current.findings.push(f);
      current.endLine = Math.max(current.endLine, f.endLine);
    } else {
      current = { file: f.file, startLine: f.startLine, endLine: f.endLine, findings: [f] };
      clusters.push(current);
    }
  }
  return clusters;
}

/** Lowercased words (letters and digits) of a title. */
export function titleWords(title: string): Set<string> {
  return new Set(title.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 0));
}

export function jaccard(a: ReadonlySet<string>, b: ReadonlySet<string>): number {
  let shared = 0;
  for (const w of a) if (b.has(w)) shared += 1;
  const union = a.size + b.size - shared;
  return union === 0 ? 0 : shared / union;
}

function areDuplicates(a: GroupableFinding, wa: Set<string>, b: GroupableFinding, wb: Set<string>): boolean {
  if (a.category === b.category && a.severity === b.severity) return true;
  return jaccard(wa, wb) >= TITLE_JACCARD_THRESHOLD;
}

export interface DuplicateGroup {
  /** `g-<representative id>`. */
  id: string;
  file: string;
  /** Span of the members. */
  startLine: number;
  endLine: number;
  /** Highest member severity. */
  severity: GroupSeverity;
  title: string;
  representativeId: string;
  /** In canonical order. */
  members: GroupableFinding[];
}

/** Duplicate groups of one cluster, merged transitively (union-find). */
export function groupDuplicates(cluster: LocationCluster): DuplicateGroup[] {
  const items = cluster.findings;
  const words = items.map((f) => titleWords(f.title));
  const parent = items.map((_, i) => i);
  const find = (i: number): number => {
    let root = i;
    while (parent[root] !== root) root = parent[root]!;
    while (parent[i] !== root) {
      const next = parent[i]!;
      parent[i] = root;
      i = next;
    }
    return root;
  };
  for (let i = 0; i < items.length; i += 1) {
    for (let j = i + 1; j < items.length; j += 1) {
      if (areDuplicates(items[i]!, words[i]!, items[j]!, words[j]!)) {
        const ri = find(i);
        const rj = find(j);
        if (ri !== rj) parent[Math.max(ri, rj)] = Math.min(ri, rj);
      }
    }
  }
  const byRoot = new Map<number, GroupableFinding[]>();
  items.forEach((f, i) => {
    const root = find(i);
    const list = byRoot.get(root);
    if (list) list.push(f);
    else byRoot.set(root, [f]);
  });
  // Map keeps insertion order = order of the first member in canonical order.
  return [...byRoot.values()].map((members) => {
    const rep = pickRepresentative(members);
    return {
      id: `g-${rep.id}`,
      file: cluster.file,
      startLine: Math.min(...members.map((m) => m.startLine)),
      endLine: Math.max(...members.map((m) => m.endLine)),
      severity: rep.severity,
      title: rep.title,
      representativeId: rep.id,
      members,
    };
  });
}

/** Every duplicate group of the run with at least two members, in cluster order. */
export function buildFindingGroups(findings: readonly GroupableFinding[]): DuplicateGroup[] {
  return clusterByLocation(findings)
    .flatMap(groupDuplicates)
    .filter((g) => g.members.length >= 2);
}
