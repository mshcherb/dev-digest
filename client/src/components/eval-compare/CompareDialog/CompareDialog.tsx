/* CompareDialog — two runs side by side (AC-57 – AC-62). `oldId` and `newId` come from
   `selectComparable`, so old is the run that started earlier. The shared block holds the deltas on the
   shared cases only; each run's own totals sit apart, each block labelled. A null delta shows "n/a" and its
   reason. All text, prompts and skill names included, is plain text. Rendered through DialogPortal, so a
   row that opens it does not receive its events. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Modal } from "@devdigest/ui";
import type { Agent, AgentEvalComparison, AgentEvalDelta, AgentEvalPromote, AgentEvalRunSummary } from "@devdigest/shared";
import { DialogPortal } from "@/components/eval-case";
import { EvalState, MetricTile, RunStatus } from "@/components/eval-runs";
import { useEvalComparison } from "@/lib/hooks/evals";
import { formatDateTime } from "@/lib/format";
import { metricColor, metricTone } from "@/lib/metric-tone";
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
import { compareDatasetLabel, compareTile } from "../helpers";
import type { TileMetric } from "../helpers";
import { PromoteConfirm } from "../PromoteConfirm";
import { PromptDiff } from "../PromptDiff";
import { s } from "./styles";

export interface CompareDialogProps {
  oldId: string;
  newId: string;
  onClose: () => void;
}

type T = ReturnType<typeof useTranslations>;
type Side = "old" | "new";
/** Why Promote is off although the answer may say yes: the answer is being re-read, or the re-read failed. */
type Unsure = "checking" | "check_failed" | null;

interface PromoteProps {
  which: Side;
  run: AgentEvalRunSummary;
  promote: AgentEvalPromote;
  unsure: Unsure;
  done: string | null;
  onOpen: () => void;
  t: T;
}

/* Promote of one run. Unavailable stays in the tab order (`aria-disabled`, not `disabled`), looks like
   a disabled button, and its reason is text next to it, tied to the button by `aria-describedby`. A
   cached answer is not offered while the comparison is being read again (`unsure`). The "Saved as
   version N" line sits here, where the user clicked, in a status region that exists before the text. */
function usePromoteView({ which, run, promote, unsure, done, onOpen, t }: PromoteProps, primary: boolean) {
  const reasonId = React.useId();
  const version = `v${run.agent_version}`;
  const available = promote.available && unsure == null;
  const why = unsure ?? (!promote.available ? promote.reason : null);
  const reason = why ? t(`promote.unavailable.${why}`) : null;
  const status = (
    <div role="status" style={done ? s.done : undefined}>
      {done}
    </div>
  );
  const button = (
    <Button
      kind={primary ? "primary" : "secondary"}
      data-role={`promote-${which}`}
      style={available ? undefined : s.promoteOff}
      aria-label={t("promote.buttonLabel", { version, which: t(`promote.which.${which}`) })}
      aria-disabled={!available || undefined}
      aria-describedby={reason ? reasonId : undefined}
      onClick={() => {
        if (available) onOpen();
      }}
    >
      {t("promote.button", { version })}
    </Button>
  );
  const reasonText = reason ? (
    <span id={reasonId} style={s.reason}>
      {reason}
    </span>
  ) : null;
  return { status, button, reasonText };
}

/** The secondary Promote of the old run, inside its totals block. */
function PromoteAction(props: PromoteProps) {
  const { status, button, reasonText } = usePromoteView(props, false);
  return (
    <div style={s.promote}>
      {status}
      {button}
      {reasonText}
    </div>
  );
}

/** Footer parts with a promote: the note, Close, then the primary button (a hook, so it is its own component). */
function FooterWithPromote({ onClose, promote, t }: { onClose: () => void; promote: PromoteProps; t: T }) {
  const { status, button, reasonText } = usePromoteView(promote, true);
  return (
    <>
      <div style={s.footerNote}>
        {status}
        {reasonText}
      </div>
      <Button kind="ghost" onClick={onClose}>
        {t("common.close")}
      </Button>
      {button}
    </>
  );
}

/** Footer: the saved/unavailable note on the left; Close and the primary Promote of the new run on the right. */
function CompareFooter({ onClose, promote, t }: { onClose: () => void; promote: PromoteProps | null; t: T }) {
  return (
    <div style={s.footer}>
      {promote ? (
        <FooterWithPromote onClose={onClose} promote={promote} t={t} />
      ) : (
        <Button kind="ghost" onClick={onClose}>
          {t("common.close")}
        </Button>
      )}
    </div>
  );
}

function RunTotals({ label, run, t, action }: { label: string; run: AgentEvalRunSummary; t: T; action: React.ReactNode | null }) {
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
      {action}
    </section>
  );
}

const TILES: readonly { metric: TileMetric; key: "recall" | "precision" | "grounding" | "cost_usd"; col: string }[] = [
  { metric: "recall", key: "recall", col: "recall" },
  { metric: "precision", key: "precision", col: "precision" },
  { metric: "grounding", key: "grounding", col: "grounding" },
  { metric: "cost", key: "cost_usd", col: "cost" },
];

/* Four tiles on the shared cases: old → new (new is large) and the signed change. The words stay the main
   cue; the arrow and the colour are the second (AC-94). A cost rise is red. An n/a change says why. */
function Tiles({ cmp, t }: { cmp: AgentEvalComparison; t: T }) {
  return (
    <div style={s.tiles} role="group" aria-label={t("compare.tilesHeading")}>
      {TILES.map(({ metric, key, col }) => {
        const v = compareTile(metric, cmp.shared[key]);
        const ratio = cmp.shared[key].new;
        return (
          <MetricTile
            key={metric}
            label={t(`runs.columns.${col}`)}
            from={v.from}
            value={v.value}
            valueColor={metric === "cost" ? undefined : metricColor(metricTone(ratio))}
            delta={v.delta}
            deltaDirection={v.direction ?? undefined}
            deltaTone={v.tone ?? undefined}
            note={v.reason ? t(evalMessageKey("deltaReasons", v.reason)) : undefined}
          />
        );
      })}
    </div>
  );
}

function PromptLegend({ cmp, t }: { cmp: AgentEvalComparison; t: T }) {
  return (
    <span style={s.legend}>
      <span style={{ ...s.legendItem, color: "var(--crit)" }}>
        <span aria-hidden="true">−</span> {t("compare.legendOld", { version: `v${cmp.old.agent_version}` })}
      </span>
      <span style={{ ...s.legendItem, color: "var(--ok)" }}>
        <span aria-hidden="true">+</span> {t("compare.legendNew", { version: `v${cmp.new.agent_version}` })}
      </span>
    </span>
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

function Body({ cmp, t, oldAction }: { cmp: AgentEvalComparison; t: T; oldAction: React.ReactNode }) {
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
      <Tiles cmp={cmp} t={t} />
      <section style={s.section} aria-label={t("compare.configHeading")}>
        <h3 style={s.heading}>{t("compare.configHeading")}</h3>
        <ConfigChanges cmp={cmp} t={t} />
      </section>
      <section style={s.section} aria-label={t("compare.promptHeading")}>
        <div style={s.headingRow}>
          <h3 style={s.heading}>{t("compare.promptDiffHeading")}</h3>
          <PromptLegend cmp={cmp} t={t} />
        </div>
        <PromptDiff lines={cmp.prompt_diff} />
      </section>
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
          <RunTotals label={t("compare.oldRun")} run={old} t={t} action={oldAction} />
          {/* The primary Promote of the new run sits in the footer. */}
          <RunTotals label={t("compare.newRun")} run={neu} t={t} action={null} />
        </div>
      </section>
    </div>
  );
}

export function CompareDialog({ oldId, newId, onClose }: CompareDialogProps) {
  const t = useTranslations("eval");
  const q = useEvalComparison(oldId, newId);
  const cmp = q.data;
  // Cached data is shown at once, but its `promote` part is not trusted while it is read again.
  const unsure: Unsure = q.isFetching ? "checking" : q.isError ? "check_failed" : null;
  const [promoting, setPromoting] = React.useState<Side | null>(null);
  const [promoted, setPromoted] = React.useState<{ which: Side; agent: Agent } | null>(null);
  const subtitle = cmp
    ? t("compare.subtitle", { dataset: compareDatasetLabel(cmp.old.dataset_version, cmp.new.dataset_version), shared: cmp.shared_cases })
    : undefined;
  // The run just promoted is the agent's current one while the comparison is read again; once that read
  // is in, its answer rules (the agent may have been edited since).
  const promoteProps = (which: Side): PromoteProps | null =>
    cmp
      ? {
          which,
          run: cmp[which],
          promote:
            promoted?.which === which && q.isFetching
              ? { available: false, reason: "already_current", agent_version: promoted.agent.version, skills_not_restored: [] }
              : cmp.promote[which],
          unsure,
          done: promoted?.which === which ? t("promote.done", { version: promoted.agent.version, agent: promoted.agent.name }) : null,
          onOpen: () => setPromoting(which),
          t,
        }
      : null;
  const oldProps = promoteProps("old");
  return (
    <DialogPortal>
      <Modal
        width={900}
        title={
          <>
            {t("compare.title")}
            {cmp && <span aria-hidden="true"> · v{cmp.old.agent_version} → v{cmp.new.agent_version}</span>}
          </>
        }
        subtitle={subtitle}
        onClose={onClose}
        footer={<CompareFooter onClose={onClose} promote={promoteProps("new")} t={t} />}
      >
        {cmp ? (
          <Body cmp={cmp} t={t} oldAction={oldProps && <PromoteAction {...oldProps} />} />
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
      {cmp && promoting && (
        <PromoteConfirm
          run={cmp[promoting]}
          which={promoting}
          promote={cmp.promote[promoting]}
          onClose={() => setPromoting(null)}
          recheck={async () => {
            // The agent may have changed since this comparison was read: ask again before saving.
            const again = await q.refetch();
            return again.isError || !again.data ? null : again.data.promote[promoting];
          }}
          onPromoted={(agent) => {
            setPromoted({ which: promoting, agent });
            setPromoting(null);
          }}
        />
      )}
    </DialogPortal>
  );
}
