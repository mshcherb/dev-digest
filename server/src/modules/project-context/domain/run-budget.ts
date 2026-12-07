export interface BudgetSelection<T> {
  selected: T[];
  /** Documents that did not fit, left out whole ("over budget"). */
  overBudget: T[];
  tokens: number;
}

/**
 * Take whole documents in order while they fit the budget. A document that
 * does not fit is skipped and later ones that fit are still taken (AC-23).
 */
export function selectWithinBudget<T extends { tokens: number }>(
  docs: readonly T[],
  budget: number,
): BudgetSelection<T> {
  const selected: T[] = [];
  const overBudget: T[] = [];
  let used = 0;
  for (const doc of docs) {
    if (used + doc.tokens <= budget) {
      selected.push(doc);
      used += doc.tokens;
    } else {
      overBudget.push(doc);
    }
  }
  return { selected, overBudget, tokens: used };
}
