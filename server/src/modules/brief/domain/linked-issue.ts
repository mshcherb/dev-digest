/**
 * The number of the first `#N` reference in a PR description: the same rule as
 * `OctokitGitHubClient.resolveLinkedIssue` (`/(?:closes|fixes|resolves)?\s*#(\d+)/i`,
 * whose leftmost match is always the first `#` followed by a digit). A scan
 * instead of that pattern: its `\s*` is quadratic on a long run of spaces.
 * A number longer than 9 digits is not an issue number.
 */
export function firstIssueNumber(body: string): number | null {
  let from = 0;
  for (;;) {
    const hash = body.indexOf('#', from);
    if (hash === -1) return null;
    let end = hash + 1;
    while (end < body.length) {
      const code = body.charCodeAt(end);
      if (code < 48 || code > 57) break;
      end += 1;
    }
    if (end > hash + 1) {
      return end - hash - 1 <= 9 ? Number(body.slice(hash + 1, end)) : null;
    }
    from = hash + 1;
  }
}
