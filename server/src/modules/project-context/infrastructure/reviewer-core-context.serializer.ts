import { formatProjectContext } from '@devdigest/reviewer-core';
import type { ContextSerializer } from '../application/ports.js';

/** The run prompt and the "Serializes as" preview share one formatter. */
export class ReviewerCoreContextSerializer implements ContextSerializer {
  serialize(docs: { path: string; text: string }[]): string {
    return formatProjectContext(docs);
  }
}
