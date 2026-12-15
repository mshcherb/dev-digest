export function normalizeTitle(title: string): string {
  return title
    .replace(/^\s*(\[wip\]|wip:|draft:)\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}
