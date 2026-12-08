import { PrBrief } from '@devdigest/shared';
import type { StoredBrief } from '../domain/brief.js';

export type ParsedBrief = { ok: true; record: StoredBrief } | { ok: false; issues: string[] };

/** The stored JSON as the domain brief; on failure only zod paths and codes, never the JSON. */
export function parseStoredBrief(json: unknown): ParsedBrief {
  const parsed = PrBrief.safeParse(json);
  if (!parsed.success) {
    return {
      ok: false,
      issues: parsed.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.code}`),
    };
  }
  const b = parsed.data;
  return {
    ok: true,
    record: {
      summary: b.summary,
      risks: {
        risks: b.risks.risks.map((r) => ({
          kind: r.kind,
          title: r.title,
          explanation: r.explanation,
          severity: r.severity,
          fileRefs: r.file_refs,
        })),
      },
      reviewFocus: b.review_focus.map((f) => ({ file: f.file, line: f.line, reason: f.reason })),
      meta: {
        headSha: b.meta.head_sha,
        filesFingerprint: b.meta.files_fingerprint,
        generatedAt: b.meta.generated_at,
        provider: b.meta.provider,
        model: b.meta.model,
        tokensIn: b.meta.tokens_in,
        tokensOut: b.meta.tokens_out,
        costUsd: b.meta.cost_usd,
        attempts: b.meta.attempts,
        missingInputs: b.meta.missing_inputs.map((m) => ({ input: m.input, reason: m.reason })),
        dropped: { risks: b.meta.dropped.risks, reviewFocus: b.meta.dropped.review_focus },
      },
    },
  };
}

/** The domain brief as the contract JSON stored in `pr_brief.json`. */
export function toStoredJson(brief: StoredBrief): PrBrief {
  return {
    summary: brief.summary,
    risks: {
      risks: brief.risks.risks.map((r) => ({
        kind: r.kind,
        title: r.title,
        explanation: r.explanation,
        severity: r.severity,
        file_refs: r.fileRefs,
      })),
    },
    review_focus: brief.reviewFocus.map((f) => ({ file: f.file, line: f.line, reason: f.reason })),
    meta: {
      head_sha: brief.meta.headSha,
      files_fingerprint: brief.meta.filesFingerprint,
      generated_at: brief.meta.generatedAt,
      provider: brief.meta.provider,
      model: brief.meta.model,
      tokens_in: brief.meta.tokensIn,
      tokens_out: brief.meta.tokensOut,
      cost_usd: brief.meta.costUsd,
      attempts: brief.meta.attempts,
      missing_inputs: brief.meta.missingInputs.map((m) => ({ input: m.input, reason: m.reason })),
      dropped: { risks: brief.meta.dropped.risks, review_focus: brief.meta.dropped.reviewFocus },
    },
  };
}
