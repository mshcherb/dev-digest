import { z } from 'zod';
import type { BriefAnswer } from '../domain/brief.js';

/**
 * The answer the model returns. Strict structured output: no optional fields,
 * no min/max. Limits (6 risks, 8 focus items) are applied by grounding, not here.
 */
export const BriefAnswerSchema = z.object({
  summary: z.string(),
  risks: z.array(
    z.object({
      kind: z.string(),
      title: z.string(),
      explanation: z.string(),
      severity: z.enum(['high', 'medium', 'low']),
      file_refs: z.array(z.string()),
    }),
  ),
  review_focus: z.array(
    z.object({
      file: z.string(),
      line: z.number().int().nullable(),
      reason: z.string(),
    }),
  ),
});
export type RawBriefAnswer = z.infer<typeof BriefAnswerSchema>;

export const BRIEF_SCHEMA_NAME = 'PrBriefAnswer';

export function toDomainAnswer(raw: RawBriefAnswer): BriefAnswer {
  return {
    summary: raw.summary,
    risks: raw.risks.map((r) => ({
      kind: r.kind,
      title: r.title,
      explanation: r.explanation,
      severity: r.severity,
      fileRefs: r.file_refs,
    })),
    reviewFocus: raw.review_focus.map((f) => ({ file: f.file, line: f.line, reason: f.reason })),
  };
}
