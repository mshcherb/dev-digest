import { AppError } from '../../../kernel/errors.js';
import { MAX_AGENTS_PER_RUN } from './constants.js';

/** What a `POST /pulls/:id/review` body asks for. */
export type RunMode =
  | { kind: 'single'; agentId: string }
  | { kind: 'all' }
  | { kind: 'multi'; agentIds: string[] };

/** The body fields, as parsed: a field counts as present whatever its value. */
export interface RunModeInput {
  agentId?: string | undefined;
  all?: boolean | undefined;
  agentIds?: string[] | undefined;
}

const UUID_SHAPE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuidShape(id: string): boolean {
  return UUID_SHAPE.test(id);
}

const invalid = (message: string) => new AppError('invalid_run_request', message);

/**
 * One of `agentId`, `all:true` or `agentIds` (1-8 distinct ids). Anything else,
 * including `agentIds` next to another field, is `invalid_run_request`.
 */
export function parseRunMode(input: RunModeInput): RunMode {
  const hasIds = input.agentIds !== undefined;
  if (hasIds) {
    if (input.agentId !== undefined || input.all !== undefined) {
      throw invalid('agentIds cannot be combined with agentId or all');
    }
    const ids = input.agentIds!;
    if (ids.length === 0) throw invalid('agentIds must not be empty');
    if (ids.length > MAX_AGENTS_PER_RUN) {
      throw invalid(`At most ${MAX_AGENTS_PER_RUN} agents per run`);
    }
    if (new Set(ids).size !== ids.length) throw invalid('agentIds must be distinct');
    return { kind: 'multi', agentIds: [...ids] };
  }
  if (input.all) return { kind: 'all' };
  if (input.agentId) return { kind: 'single', agentId: input.agentId };
  throw invalid('Provide agentId, all:true or agentIds');
}
