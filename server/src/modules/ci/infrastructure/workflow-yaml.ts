import { parseDocument } from 'yaml';
import { AppError } from '../../../kernel/errors.js';
import { checkWorkflowRules, type WorkflowRuleViolation } from '../domain/workflow-rules.js';

/** Aliases are legal YAML but a workflow has no use for them; a small cap stops alias bombs. */
const MAX_ALIAS_COUNT = 10;

/** Parse the workflow text and return every broken rule (AC-17); empty when it is acceptable. */
export function checkWorkflowYaml(text: string): WorkflowRuleViolation[] {
  const doc = parseDocument(text, { uniqueKeys: true });
  if (doc.errors.length > 0) {
    return [{ id: 'yaml_parse', message: `invalid YAML: ${doc.errors[0]!.message.split('\n')[0]}` }];
  }
  let plain: unknown;
  try {
    plain = doc.toJS({ maxAliasCount: MAX_ALIAS_COUNT });
  } catch (err) {
    return [{ id: 'yaml_parse', message: `invalid YAML: ${(err as Error).message.split('\n')[0]}` }];
  }
  return checkWorkflowRules(plain, text);
}

/**
 * Throw `ci_workflow_invalid` with every broken rule in `details.rules` (422). Runs on the server for
 * the preview, the commit and the zip, so a bypassed UI cannot ship an unsafe workflow.
 */
export function assertWorkflowValid(text: string): void {
  const rules = checkWorkflowYaml(text);
  if (rules.length === 0) return;
  throw new AppError('ci_workflow_invalid', rules.map((r) => r.message).join('; '), { rules });
}
