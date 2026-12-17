import type {
  AgentEvalCase,
  AgentEvalCaseList,
  AgentEvalCasePreview,
  AgentEvalCaseResult,
  AgentEvalComparison,
  AgentEvalPromote,
  AgentEvalDashboard,
  AgentEvalDelta,
  AgentEvalExpectation,
  AgentEvalKeptFinding,
  AgentEvalMetrics,
  AgentEvalPrCases,
  AgentEvalResultFinding,
  AgentEvalRunDetail,
  AgentEvalRunList,
  AgentEvalRunSummary,
} from '@devdigest/shared';
import type { AgentCaseList } from '../application/read-cases.js';
import type { AgentRunList } from '../application/read-runs.js';
import type { Dashboard } from '../application/get-dashboard.js';
import type { RunComparison } from '../application/compare-runs.js';
import type { CasePreview } from '../application/case-from-finding.js';
import type {
  DroppedReviewedFinding,
  LabelledReviewedFinding,
  PrCaseLink,
  ReviewedFinding,
  RunCaseView,
  RunDetail,
  RunSummary,
} from '../application/ports.js';
import type { EvalCase } from '../domain/case.js';
import type { Delta } from '../domain/comparison.js';
import type { PromoteState } from '../domain/promote.js';
import type { RunMetrics } from '../domain/metrics.js';
import type { Expectation } from '../domain/types.js';

/** Domain (camelCase, `Date`) to the `AgentEval*` contracts (snake_case, ISO strings). Every field is listed on purpose. */

const iso = (d: Date): string => d.toISOString();

export function toExpectationDto(e: Expectation): AgentEvalExpectation {
  return {
    file: e.file,
    start_line: e.startLine,
    end_line: e.endLine,
    severity: e.severity ?? null,
    category: e.category ?? null,
    title: e.title ?? null,
  };
}

/** The contract's expectation back to the domain one (a request body). */
export function toExpectation(e: AgentEvalExpectation): Expectation {
  return {
    file: e.file,
    startLine: e.start_line,
    endLine: e.end_line,
    severity: e.severity,
    category: e.category,
    title: e.title,
  };
}

export function toCaseDto(c: EvalCase): AgentEvalCase {
  return {
    id: c.id,
    agent_id: c.agentId,
    name: c.name,
    kind: c.kind,
    state: c.state,
    note: c.note,
    pr: { number: c.prNumber, title: c.prTitle, author: c.prAuthor, body: c.prBody },
    diff: c.diff,
    expectations: c.expectations.map(toExpectationDto),
    provenance: c.provenance
      ? {
          finding_id: c.provenance.findingId,
          repo: c.provenance.repo,
          pr_number: c.provenance.prNumber,
          head_sha: c.provenance.headSha,
          decision: c.provenance.decision,
          diff_source: c.provenance.diffSource,
        }
      : null,
    content_hash: c.contentHash,
    created_at: iso(c.createdAt),
    updated_at: iso(c.updatedAt),
  };
}

export function toCasePreviewDto(p: CasePreview): AgentEvalCasePreview {
  return {
    finding_id: p.findingId,
    agent: { id: p.agent.id, name: p.agent.name },
    name: p.name,
    kind: p.kind,
    state: p.state,
    expectation: toExpectationDto(p.expectation),
    pr: { number: p.pr.number, title: p.pr.title, author: p.pr.author, body: p.pr.body },
    diff: p.diff,
    diff_source: p.diffSource,
    warnings: [...p.warnings],
  };
}

export function toPrCasesDto(r: { cases: PrCaseLink[] }): AgentEvalPrCases {
  return { cases: r.cases.map((c) => ({ finding_id: c.findingId, case_id: c.caseId, agent_id: c.agentId })) };
}

export function toCaseListDto(list: AgentCaseList): AgentEvalCaseList {
  return {
    cases: list.cases.map((c) => ({
      id: c.id,
      agent_id: c.agentId,
      name: c.name,
      kind: c.kind,
      state: c.state,
      note: c.note,
      pr: { number: c.prNumber, title: c.prTitle, author: c.prAuthor },
      expectations: c.expectations.map(toExpectationDto),
      provenance: c.provenance
        ? {
            finding_id: c.provenance.findingId,
            repo: c.provenance.repo,
            pr_number: c.provenance.prNumber,
            head_sha: c.provenance.headSha,
            decision: c.provenance.decision,
            diff_source: c.provenance.diffSource,
          }
        : null,
      content_hash: c.contentHash,
      created_at: iso(c.createdAt),
      updated_at: iso(c.updatedAt),
      latest: c.latest
        ? {
            run_id: c.latest.runId,
            status: c.latest.status,
            error_reason: c.latest.errorReason,
            passed: c.latest.passed,
            expected: c.latest.expected,
            got: c.latest.got,
            edited_since: c.latest.editedSince,
            started_at: iso(c.latest.startedAt),
          }
        : null,
    })),
    confirmed: list.confirmed,
    passing: list.passing,
  };
}

function toMetricsDto(m: RunMetrics): AgentEvalMetrics {
  return {
    recall: m.recall,
    precision: m.precision,
    grounding: m.grounding,
    tp: m.tp,
    must_find_total: m.mustFindTotal,
    fp: m.fp,
    kept: m.kept,
    dropped: m.dropped,
    duplicates: m.duplicates,
    unlabelled: m.unlabelled,
    passed: m.passed,
    scored: m.scored,
    errors: m.errors,
    total: m.total,
  };
}

export function toRunSummaryDto(r: RunSummary): AgentEvalRunSummary {
  return {
    id: r.id,
    agent_id: r.agentId,
    agent_name: r.agentName,
    agent_deleted: r.agentDeleted,
    agent_version: r.agentVersion,
    fingerprint: r.fingerprint,
    scope: r.scope,
    status: r.status,
    fail_reason: r.failReason,
    provider: r.provider,
    model: r.model,
    strategy: r.strategy,
    dataset_version: r.datasetVersion,
    case_count: r.caseCount,
    metrics: r.metrics ? toMetricsDto(r.metrics) : null,
    done: r.done,
    tokens_in: r.tokensIn,
    tokens_out: r.tokensOut,
    cost_usd: r.costUsd,
    cost_complete: r.costComplete,
    duration_ms: r.durationMs,
    started_at: iso(r.startedAt),
    finished_at: r.finishedAt ? iso(r.finishedAt) : null,
  };
}

export function toRunListDto(l: AgentRunList): AgentEvalRunList {
  return {
    runs: l.runs.map(toRunSummaryDto),
    usable: l.usable.map(toRunSummaryDto),
    newer_full: l.newerFull ? { id: l.newerFull.id, status: l.newerFull.status } : null,
  };
}

function toFindingDto(f: ReviewedFinding): AgentEvalResultFinding {
  return {
    file: f.file,
    start_line: f.startLine,
    end_line: f.endLine,
    severity: f.severity,
    category: f.category,
    title: f.title,
    rationale: f.rationale,
    suggestion: f.suggestion,
    confidence: f.confidence,
  };
}

const toKeptDto = (f: LabelledReviewedFinding): AgentEvalKeptFinding => ({
  ...toFindingDto(f),
  label: f.label,
  expectation_index: f.expectationIndex,
});

const toDroppedDto = (f: DroppedReviewedFinding) => ({ ...toFindingDto(f), reason: f.reason });

function toCaseResultDto(c: RunCaseView): AgentEvalCaseResult {
  return {
    case_id: c.caseId,
    name: c.name,
    kind: c.kind,
    position: c.position,
    content_hash: c.contentHash,
    pr: c.pr ? { number: c.pr.number, title: c.pr.title, author: c.pr.author, body: c.pr.body } : null,
    diff: c.diff,
    expectations: c.expectations.map((e) => ({ ...toExpectationDto(e), outcome: e.outcome })),
    status: c.status,
    error_reason: c.errorReason,
    passed: c.passed,
    expected: c.expected,
    got: c.got,
    kept: c.kept.map(toKeptDto),
    dropped: c.dropped.map(toDroppedDto),
    duration_ms: c.durationMs,
    tokens_in: c.tokensIn,
    tokens_out: c.tokensOut,
    cost_usd: c.costUsd,
  };
}

export function toRunDetailDto(d: RunDetail): AgentEvalRunDetail {
  return {
    ...toRunSummaryDto(d.run),
    snapshot: d.snapshot
      ? {
          system_prompt: d.snapshot.systemPrompt,
          skills: d.snapshot.skills.map((s) => ({
            id: s.id,
            name: s.name,
            version: s.version,
            order: s.order,
            text: s.text,
          })),
        }
      : null,
    cases: d.cases.map(toCaseResultDto),
  };
}

const toDeltaDto = (d: Delta): AgentEvalDelta => ({ old: d.old, new: d.new, delta: d.delta, reason: d.reason });

export function toComparisonDto(c: RunComparison): AgentEvalComparison {
  return {
    old: toRunSummaryDto(c.old),
    new: toRunSummaryDto(c.new),
    shared_cases: c.sharedCases,
    shared: {
      recall: toDeltaDto(c.shared.recall),
      precision: toDeltaDto(c.shared.precision),
      grounding: toDeltaDto(c.shared.grounding),
      passed: toDeltaDto(c.shared.passed),
      cost_usd: toDeltaDto(c.shared.costUsd),
    },
    warnings: [...c.warnings],
    same_configuration: c.sameConfiguration,
    config: {
      provider: { old: c.config.provider.old, new: c.config.provider.new, changed: c.config.provider.changed },
      model: { old: c.config.model.old, new: c.config.model.new, changed: c.config.model.changed },
      strategy: { old: c.config.strategy.old, new: c.config.strategy.new, changed: c.config.strategy.changed },
      skills: c.config.skills.map((s) => ({ id: s.id, name: s.name, change: s.change })),
    },
    prompt_diff: c.config.promptDiff.map((l) => ({ kind: l.kind, text: l.text })),
    promote: { old: toPromoteDto(c.promote.old, c.agentVersion), new: toPromoteDto(c.promote.new, c.agentVersion) },
  };
}

const toPromoteDto = (p: PromoteState, agentVersion: number | null): AgentEvalPromote => ({
  available: p.available,
  reason: p.reason,
  agent_version: agentVersion,
  skills_not_restored: [...p.skillsNotRestored],
});

export function toDashboardDto(d: Dashboard): AgentEvalDashboard {
  return {
    agents: d.agents.map((a) => ({
      id: a.id,
      name: a.name,
      provider: a.provider,
      model: a.model,
      latest: a.latest ? toRunSummaryDto(a.latest) : null,
      newer_full: a.newerFull ? { id: a.newerFull.id, status: a.newerFull.status } : null,
    })),
    runs: d.runs.map(toRunSummaryDto),
  };
}
