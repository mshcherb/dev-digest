/* CompareDialog — two runs side by side (AC-57 – AC-62). `oldId` and `newId` come from
   `selectComparable`, so old is the run that started earlier. The shared block holds the deltas on the
   shared cases only; each run's own totals sit apart, each block labelled. A null delta shows "n/a" and its
   reason. All text, prompts and skill names included, is plain text. Rendered through DialogPortal, so a
   row that opens it does not receive its events. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Modal } from "@devdigest/ui";
import type { AgentEvalComparison, AgentEvalDelta, AgentEvalRunSummary } from "@devdigest/shared";
import { DialogPortal } from "@/components/eval-case";
import { EvalState, RunStatus } from "@/components/eval-runs";
import { useEvalComparison } from "@/lib/hooks/evals";
import { formatDateTime } from "@/lib/format";
import {
  evalErrorKey,
  evalErrorValues,
  evalMessageKey,
  formatCostComparison,
  formatDeltaCount,
  formatDeltaPoints,
  formatEvalCost,
  formatMetric,
  formatVersionLabel,
  NOT_AVAILABLE,
} from "@/lib/eval-format";
import { PromptDiff } from "../PromptDiff";
import { s } from "./styles";

export interface CompareDialogProps {
  oldId: string;
  newId: string;
  onClose: () => void;
}

type T = ReturnType<typeof useTranslations>;

function RunTotals({ label, run, t }: { label: string; run: AgentEvalRunSummary; t: T }) {
  const m = run.metrics;
  const col = (key: string) => t(`runs.columns.${key}`);
  return (
    <section style={s.block} aria-label={label}>
      <h3 style={s.heading}>{label}</h3>
      <span style={s.text}>
        {formatVersionLabel(run.agent_version, run.fingerprint)} · {formatDateTime(run.started_at)}
      </span>
      <RunStatus status={run.status} />
      <dl style={s.list}>
        <dt style={s.term}>{col("recall")}</dt>
        <dd style={s.def}>{formatMetric(m?.recall)}</dd>
        <dt style={s.term}>{col("precision")}</dt>
        <dd style={s.def}>{formatMetric(m?.precision)}</dd>
        <dt style={s.term}>{col("grounding")}</dt>
        <dd style={s.def}>{formatMetric(m?.grounding)}</dd>
        <dt style={s.term}>{col("passed")}</dt>
        <dd style={s.def}>{m ? t("runs.passedValue", { passed: m.passed, total: m.total }) : NOT_AVAILABLE}</dd>
        <dt style={s.term}>{col("cost")}</dt>
        <dd style={s.def}>{formatEvalCost(run.cost_usd, run.cost_complete)}</dd>
        <dt style={s.term}>{t("compare.cases")}</dt>
        <dd style={s.def}>{run.case_count}</dd>
      </dl>
    </section>
  );
}

function SharedTable({ cmp, t }: { cmp: AgentEvalComparison; t: T }) {
  const col = (key: string) => t(`runs.columns.${key}`);
  const ratio = (d: AgentEvalDelta) => ({ old: formatMetric(d.old), new: formatMetric(d.new), delta: formatDeltaPoints(d.delta) });
  const count = (d: AgentEvalDelta) => ({
    old: d.old == null ? NOT_AVAILABLE : String(d.old),
    new: d.new == null ? NOT_AVAILABLE : String(d.new),
    delta: formatDeltaCount(d.delta),
  });
  const { shared } = cmp;
  const rows: { key: string; d: AgentEvalDelta; cells: { old: string; new: string; delta: string } }[] = [
    { key: "recall", d: shared.recall, cells: ratio(shared.recall) },
    { key: "precision", d: shared.precision, cells: ratio(shared.precision) },
    { key: "grounding", d: shared.grounding, cells: ratio(shared.grounding) },
    { key: "passed", d: shared.passed, cells: count(shared.passed) },
    { key: "cost", d: shared.cost_usd, cells: formatCostComparison(shared.cost_usd) },
  ];
  return (
    <table style={s.table} aria-label={t("compare.sharedHeading")}>
      <thead>
        <tr>
          <th style={s.th} scope="col">{t("compare.columns.metric")}</th>
          <th style={s.th} scope="col">{t("compare.columns.old")}</th>
          <th style={s.th} scope="col">{t("compare.columns.new")}</th>
          <th style={s.th} scope="col">{t("compare.columns.change")}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(({ key, d, cells }) => (
          <tr key={key} data-metric={key}>
            <th style={{ ...s.td, textAlign: "left", fontWeight: 400 }} scope="row">{col(key)}</th>
            <td style={{ ...s.td, ...s.num }}>{cells.old}</td>
            <td style={{ ...s.td, ...s.num }}>{cells.new}</td>
            <td style={{ ...s.td, ...s.num }}>
              {cells.delta}
              {d.delta === null && d.reason !== null && (
                <span style={s.reason}>{t(evalMessageKey("deltaReasons", d.reason))}</span>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function ConfigChanges({ cmp, t }: { cmp: AgentEvalComparison; t: T }) {
  if (cmp.same_configuration) {
    return (
      <>
        <p style={{ ...s.text, color: "var(--text-primary)", fontWeight: 600 }}>{t("compare.sameConfiguration")}</p>
        <p style={s.text}>{t("compare.sameConfigurationNote")}</p>
      </>
    );
  }
  const { config } = cmp;
  const fields = (["provider", "model", "strategy"] as const).filter((f) => config[f].changed);
  const promptChanged = cmp.prompt_diff.some((l) => l.kind !== "same");
  if (fields.length === 0 && config.skills.length === 0 && !promptChanged) {
    // Fingerprints differ but nothing listed changed: say so rather than show an empty list.
    return <p style={s.text}>{t("compare.otherChange")}</p>;
  }
  return (
    <ul style={s.changes}>
      {fields.map((f) => (
        <li key={f}>{t("compare.changed", { field: t(`compare.${f}`), old: config[f].old, new: config[f].new })}</li>
      ))}
      {config.skills.map((sk) => (
        <li key={sk.id}>
          {t("compare.skill", { name: sk.name })}: {t(evalMessageKey("skillChanges", sk.change))}
        </li>
      ))}
      {promptChanged && <li>{t("compare.promptChanged")}</li>}
    </ul>
  );
}

function Body({ cmp, t }: { cmp: AgentEvalComparison; t: T }) {
  const noShared = cmp.shared_cases === 0 || cmp.warnings.includes("no_shared_cases");
  // With no shared case the empty state says why; the same text is not repeated in the list.
  const warnings = noShared ? cmp.warnings.filter((w) => w !== "no_shared_cases") : cmp.warnings;
  const old = cmp.old;
  const neu = cmp.new;
  return (
    <div style={s.body}>
      {warnings.length > 0 && (
        <ul style={s.warnings} aria-label={t("compare.warningsHeading")}>
          {warnings.map((w) => (
            <li key={w} style={s.warning}>
              <strong>{t("compare.warningLabel")}: </strong>
              {t(evalMessageKey("comparisonWarnings", w))}
            </li>
          ))}
        </ul>
      )}
      <section style={s.section} aria-label={t("compare.sharedHeading")}>
        <h3 style={s.heading}>{t("compare.sharedHeading")}</h3>
        {noShared ? (
          <EvalState kind="empty" message={t(evalMessageKey("comparisonWarnings", "no_shared_cases"))} next={t("compare.noSharedNext")} />
        ) : (
          <>
            <p style={s.text}>
              {t("compare.sharedCases", { shared: cmp.shared_cases, old: old.case_count, new: neu.case_count })}
            </p>
            <SharedTable cmp={cmp} t={t} />
          </>
        )}
      </section>
      <section style={s.section} aria-label={t("compare.totalsHeading")}>
        <h3 style={s.heading}>{t("compare.totalsHeading")}</h3>
        <div style={s.totals}>
          <RunTotals label={t("compare.oldRun")} run={old} t={t} />
          <RunTotals label={t("compare.newRun")} run={neu} t={t} />
        </div>
      </section>
      <section style={s.section} aria-label={t("compare.configHeading")}>
        <h3 style={s.heading}>{t("compare.configHeading")}</h3>
        <ConfigChanges cmp={cmp} t={t} />
      </section>
      <section style={s.section} aria-label={t("compare.promptHeading")}>
        <h3 style={s.heading}>{t("compare.promptHeading")}</h3>
        <PromptDiff lines={cmp.prompt_diff} />
      </section>
    </div>
  );
}

export function CompareDialog({ oldId, newId, onClose }: CompareDialogProps) {
  const t = useTranslations("eval");
  const q = useEvalComparison(oldId, newId);
  const cmp = q.data;
  const subtitle = cmp
    ? `${formatVersionLabel(cmp.old.agent_version, cmp.old.fingerprint)} → ${formatVersionLabel(cmp.new.agent_version, cmp.new.fingerprint)}`
    : undefined;
  return (
    <DialogPortal>
      <Modal
        width={860}
        title={t("compare.title")}
        subtitle={subtitle}
        onClose={onClose}
        footer={
          <div style={s.footer}>
            <Button kind="ghost" onClick={onClose}>
              {t("common.close")}
            </Button>
          </div>
        }
      >
        {cmp ? (
          <Body cmp={cmp} t={t} />
        ) : (
          <div style={s.body}>
            {q.isError ? (
              <EvalState
                kind="error"
                message={t(evalErrorKey(q.error), evalErrorValues(q.error))}
                onRetry={() => void q.refetch()}
              />
            ) : (
              <EvalState kind="loading" />
            )}
          </div>
        )}
      </Modal>
    </DialogPortal>
  );
}
