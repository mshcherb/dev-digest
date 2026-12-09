import type { PrBrief } from '@devdigest/shared';
import type { StoredBrief } from '../domain/brief.js';

/** The domain brief as the `PrBrief` contract (snake_case), the same JSON the repository stores. */
export function toBriefDto(brief: StoredBrief): PrBrief {
  const { meta } = brief;
  return {
    summary: brief.summary,
    risks: {
      risks: brief.risks.risks.map((r) => ({
        kind: r.kind,
        title: r.title,
        explanation: r.explanation,
        severity: r.severity,
        file_refs: [...r.fileRefs],
      })),
    },
    review_focus: brief.reviewFocus.map((f) => ({ file: f.file, line: f.line, reason: f.reason })),
    meta: {
      head_sha: meta.headSha,
      files_fingerprint: meta.filesFingerprint,
      generated_at: meta.generatedAt,
      provider: meta.provider,
      model: meta.model,
      tokens_in: meta.tokensIn,
      tokens_out: meta.tokensOut,
      cost_usd: meta.costUsd,
      attempts: meta.attempts,
      missing_inputs: meta.missingInputs.map((m) => ({ input: m.input, reason: m.reason })),
      dropped: { risks: meta.dropped.risks, review_focus: meta.dropped.reviewFocus },
    },
  };
}
