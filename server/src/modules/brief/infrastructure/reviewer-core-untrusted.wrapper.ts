import { wrapUntrusted } from '../../../platform/prompt.js';
import type { UntrustedWrapper } from '../application/ports.js';

/**
 * `wrapUntrusted` of reviewer-core, after breaking every spelling of the
 * closing tag (it only neutralises the exact `</untrusted>` shapes). The label
 * is always one of the constant section labels, never author text.
 */
export class ReviewerCoreUntrustedWrapper implements UntrustedWrapper {
  wrap(label: string, text: string): string {
    return wrapUntrusted(label, text.replace(/<(?=\s*\/\s*untrusted)/gi, '<\\'));
  }
}
