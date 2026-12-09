import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  Review,
  Finding,
  Intent,
  BlastRadius,
  Risks,
  PrBrief,
  PrBriefResponse,
  BriefFailureCause,
  PrHistory,
  SmartDiff,
  Conformance,
  Onboarding,
  EvalRun,
  MemoryItem,
  RunTrace,
  Settings,
  Repo,
  PrDetail,
  ProjectDocumentList,
  ContextAttachmentsInput,
} from '@devdigest/shared';

/**
 * Contract tests — parse/round-trip the fixtures from data.jsx/data2.jsx
 * so feature agents can rely on the schemas matching the prototype data.
 */
describe('AI contracts parse fixtures', () => {
  it('Review + Finding (data.jsx VERDICT/FINDINGS)', () => {
    const review = Review.parse({
      verdict: 'request_changes',
      summary: 'Two blockers before merge.',
      score: 61,
      findings: [
        {
          id: 'f1',
          severity: 'CRITICAL',
          category: 'security',
          title: 'Hardcoded Stripe secret key in commit',
          file: 'src/config.ts',
          start_line: 12,
          end_line: 12,
          rationale: 'Line 12 contains a literal `sk_live_` Stripe key.',
          suggestion: 'Move to env and rotate.',
          confidence: 0.98,
          kind: 'secret_leak',
        },
      ],
    });
    expect(review.findings).toHaveLength(1);
    expect(review.score).toBe(61);
  });

  it('lethal-trifecta Finding variant', () => {
    const f = Finding.parse({
      id: 'f2',
      severity: 'CRITICAL',
      category: 'security',
      title: 'Lethal trifecta',
      file: 'src/api/public/webhooks.ts',
      start_line: 61,
      end_line: 74,
      rationale: 'all three legs present',
      confidence: 0.79,
      kind: 'lethal_trifecta',
      trifecta_components: ['private_data_access', 'untrusted_input', 'exfil_path'],
      evidence: [{ component: 'untrusted_input', file: 'src/api/public/webhooks.ts', line: 61 }],
    });
    expect(f.trifecta_components).toContain('exfil_path');
  });

  it('Intent / BlastRadius / Risks / PrHistory', () => {
    expect(() =>
      Intent.parse({ intent: 'x', in_scope: ['a'], out_of_scope: ['b'] }),
    ).not.toThrow();
    expect(() =>
      BlastRadius.parse({
        changed_symbols: [{ name: 'rateLimit', file: 'a.ts', kind: 'function' }],
        downstream: [
          {
            symbol: 'rateLimit',
            callers: [{ name: 'publicRouter', file: 'b.ts', line: 23 }],
            endpoints_affected: ['GET /x'],
            crons_affected: ['c'],
          },
        ],
        summary: 's',
      }),
    ).not.toThrow();
    expect(() =>
      Risks.parse({
        risks: [{ kind: 'security', title: 't', explanation: 'e', severity: 'high', file_refs: [] }],
      }),
    ).not.toThrow();
    expect(() =>
      PrHistory.parse({
        history: [
          {
            pr_number: 401,
            title: 't',
            merged_at: '2026-03-18',
            author: 'a',
            files_overlap: [],
            notes: 'n',
          },
        ],
      }),
    ).not.toThrow();
  });

  it('SmartDiff (data.jsx DIFF)', () => {
    const d = SmartDiff.parse({
      groups: [
        {
          role: 'core',
          files: [{ path: 'a.ts', additions: 84, deletions: 0, finding_lines: [28, 52] }],
        },
      ],
      split_suggestion: { too_big: false, total_lines: 285, proposed_splits: [] },
    });
    expect(d.groups[0]!.role).toBe('core');
  });

  it('Conformance / Onboarding / EvalRun / MemoryItem', () => {
    expect(() =>
      Conformance.parse({
        spec_id: 's1',
        spec_title: 'Spec',
        items: [{ requirement: 'r', status: 'implemented' }],
        completeness_pct: 80,
      }),
    ).not.toThrow();
    expect(() =>
      Onboarding.parse({
        sections: [{ kind: 'architecture', title: 'T', body: 'b', links: [] }],
      }),
    ).not.toThrow();
    expect(() =>
      EvalRun.parse({
        recall: 0.82,
        precision: 0.91,
        citation_accuracy: 0.95,
        traces_passed: 17,
        traces_total: 20,
        duration_ms: 12000,
        cost_usd: 0.23,
        per_trace: [{ name: 't01', pass: true, expected: 'x', actual: 'x' }],
      }),
    ).not.toThrow();
    expect(() =>
      MemoryItem.parse({
        content: 'c',
        scope: 'team',
        kind: 'decision',
        confidence: 0.92,
        sources: [{ pr: 401, context: 'ctx' }],
      }),
    ).not.toThrow();
  });

  it('RunTrace (data2.jsx TRACE single-document)', () => {
    const trace = RunTrace.parse({
      config: { agent: 'Security Reviewer', version: 'v7', model: 'gpt-4.1', pr: 482, source: 'local' },
      stats: { duration_ms: 8200, tokens_in: 14820, tokens_out: 1240, cost_usd: 0.06, findings: 3, grounding: '3/3 passed' },
      prompt_assembly: { system: 's', user: 'u' },
      tool_calls: [{ tool: 'read_file', args: "'src/config.ts'", meta: '1,240 bytes', ms: 120 }],
      raw_output: '{}',
      memory_pulled: [{ pr: 288, text: 'verified via stripe-signature' }],
      specs_read: ['specs/security-baseline.md'],
      log: [{ t: '00.00', kind: 'info', msg: 'started' }],
    });
    expect(trace.tool_calls).toHaveLength(1);
  });
});

describe('platform DTOs', () => {
  it('Settings defaults + passthrough', () => {
    const s = Settings.parse({ extra_key: 'x' });
    expect(s.theme).toBe('dark');
    expect((s as Record<string, unknown>).extra_key).toBe('x');
  });

  it('Repo + PrDetail', () => {
    expect(() =>
      Repo.parse({
        id: 'r1',
        workspace_id: 'w1',
        owner: 'acme',
        name: 'payments-api',
        full_name: 'acme/payments-api',
        default_branch: 'main',
        clone_path: null,
        last_polled_at: null,
        created_by: null,
      }),
    ).not.toThrow();
    expect(() =>
      PrDetail.parse({
        number: 482,
        title: 't',
        author: 'a',
        branch: 'b',
        base: 'main',
        head_sha: 'sha',
        additions: 1,
        deletions: 0,
        files_count: 1,
        status: 'open',
        files: [],
        commits: [],
      }),
    ).not.toThrow();
  });
});

describe('project-context contracts', () => {
  const baseTrace = {
    config: { agent: 'A', model: 'm' },
    stats: { duration_ms: 1, tokens_in: 1, tokens_out: 1, cost_usd: null, findings: 0, grounding: '0/0' },
    prompt_assembly: { system: 's', user: 'u' },
    tool_calls: [],
    raw_output: '{}',
    memory_pulled: [],
    specs_read: [],
    log: [],
  };

  it('AC-27: a legacy trace without token or skipped fields parses', () => {
    const t = RunTrace.parse(baseTrace);
    expect(t.specs_read).toEqual([]);
    expect(t.specs_read_tokens).toBeUndefined();
    expect(t.specs_tokens).toBeUndefined();
    expect(t.specs_skipped).toBeUndefined();
  });

  it('AC-25: a full trace keeps specs_read_tokens and specs_tokens in injection order', () => {
    const t = RunTrace.parse({
      ...baseTrace,
      specs_read: ['specs/a.md', 'docs/b.md'],
      specs_read_tokens: [
        { path: 'specs/a.md', tokens: 100 },
        { path: 'docs/b.md', tokens: 40 },
      ],
      specs_tokens: 140,
    });
    expect(t.specs_read_tokens?.map((x) => x.path)).toEqual(t.specs_read);
    expect(t.specs_tokens).toBe(140);
  });

  it('AC-32: skipped documents carry a path and a known reason', () => {
    const t = RunTrace.parse({
      ...baseTrace,
      specs_skipped: [{ path: 'docs/big.md', reason: 'over budget' }],
    });
    expect(t.specs_skipped).toEqual([{ path: 'docs/big.md', reason: 'over budget' }]);
    expect(() =>
      RunTrace.parse({ ...baseTrace, specs_skipped: [{ path: 'x.md', reason: 'because' }] }),
    ).toThrow();
  });

  it('AC-01: ProjectDocumentList parses a listed document with usage', () => {
    const list = ProjectDocumentList.parse({
      repo_id: 'r1',
      documents: [
        { path: 'specs/a.md', source: 'specs', size_bytes: 10, tokens: 3, used_by: { agents: 1, skills: 0 } },
      ],
      total_found: 1,
      tokens_total: 3,
    });
    expect(list.documents[0]!.used_by.agents).toBe(1);
  });

  it('AC-34: a list over 500 documents is rejected, total_found may exceed 500', () => {
    const doc = { path: 'a.md', source: 'docs', size_bytes: 1, tokens: 1, used_by: { agents: 0, skills: 0 } };
    expect(() =>
      ProjectDocumentList.parse({
        repo_id: 'r',
        documents: Array.from({ length: 501 }, () => doc),
        total_found: 501,
        tokens_total: 501,
      }),
    ).toThrow();
    expect(
      ProjectDocumentList.parse({ repo_id: 'r', documents: [doc], total_found: 900, tokens_total: 1 }).total_found,
    ).toBe(900);
  });

  it('AC-03: attachment input rejects a path over 1024 UTF-8 bytes, accepts exactly 1024', () => {
    expect(ContextAttachmentsInput.safeParse({ paths: ['a'.repeat(1024)] }).success).toBe(true);
    expect(ContextAttachmentsInput.safeParse({ paths: ['a'.repeat(1025)] }).success).toBe(false);
    // 513 two-byte characters = 1026 bytes but only 513 characters
    expect(ContextAttachmentsInput.safeParse({ paths: ['\u00e9'.repeat(513)] }).success).toBe(false);
    expect(ContextAttachmentsInput.safeParse({ paths: [''] }).success).toBe(false);
  });

  it('AC-11: the shared fixture is internally consistent', () => {
    // Guard for the shared fixture read by the client and server tests of the effective total.
    const fx = JSON.parse(
      readFileSync(
        resolve(__dirname, '../../client/src/test/fixtures/project-context-effective-tokens.json'),
        'utf8',
      ),
    );
    const tokens = new Map<string, number>(fx.documents.map((d: any) => [d.path, d.tokens]));
    const missing = new Set<string>(fx.expected.missing);
    const sum = fx.expected.effective_order
      .filter((p: string) => !missing.has(p))
      .reduce((n: number, p: string) => n + (tokens.get(p) ?? 0), 0);
    expect(sum).toBe(fx.expected.tokens_total);
  });
});

describe('PR brief contract', () => {
  const fixture = () =>
    JSON.parse(readFileSync(resolve(__dirname, 'fixtures/pr-brief.json'), 'utf8')) as Record<string, unknown>;

  it('AC-31: the shared fixture parses', () => {
    const brief = PrBrief.parse(fixture());
    expect(brief.review_focus[1]?.line).toBeNull();
    expect(brief.meta.cost_usd).toBeNull();
    expect(PrBriefResponse.parse({ brief: fixture(), stale: false }).stale).toBe(false);
    expect(PrBriefResponse.parse({ brief: null, stale: false }).brief).toBeNull();
  });

  it('AC-31: a PrBrief without intent, blast and history parses', () => {
    const { intent: _i, blast: _b, history: _h, ...rest } = fixture();
    const brief = PrBrief.parse(rest);
    expect(brief.intent).toBeUndefined();
    expect(brief.blast).toBeUndefined();
    expect(brief.history).toBeUndefined();
  });

  it('AC-26: risks is the Risks wrapper', () => {
    const brief = PrBrief.parse(fixture());
    expect(Array.isArray(brief.risks.risks)).toBe(true);
    expect(PrBrief.safeParse({ ...fixture(), risks: [] }).success).toBe(false);
  });

  it('AC-30: the meta carries every stored field and rejects a missing one', () => {
    const f = fixture();
    const meta = f.meta as Record<string, unknown>;
    const { attempts: _a, ...noAttempts } = meta;
    expect(PrBrief.safeParse({ ...f, meta: noAttempts }).success).toBe(false);
    const { files_fingerprint: _x, ...noFp } = meta;
    expect(PrBrief.safeParse({ ...f, meta: noFp }).success).toBe(false);
    expect(BriefFailureCause.options).toEqual(['timeout', 'provider_error', 'invalid_answer']);
  });
});
