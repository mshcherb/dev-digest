/* CaseResult — one case of a run (AC-55): kind, result as text and icon, expected / got (AC-47),
   expectations with outcomes, kept findings with labels (AC-41), dropped findings with the reason
   (AC-44), or the error reason (AC-49). While the run is running `diff` and `pr` are null.
   Findings, titles and the diff come from untrusted sources and are rendered as plain text (NFR-06). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Icon, type IconName } from "@devdigest/ui";
import type { AgentEvalCaseResult, AgentEvalResultFinding } from "@devdigest/shared";
import { FrozenDiff } from "@/components/eval-case";
import { evalMessageKey, formatEvalCost } from "@/lib/eval-format";
import { s } from "./styles";

function CaseStatus({ result }: { result: AgentEvalCaseResult }) {
  const t = useTranslations("eval");
  let icon: IconName = "Clock";
  let tone = "var(--text-secondary)";
  let text = t(evalMessageKey("caseStatus", "pending"));
  if (result.status === "error") {
    icon = "AlertTriangle";
    tone = "var(--crit)";
    text = t(evalMessageKey("caseStatus", "error"));
  } else if (result.status === "scored") {
    const ok = result.passed === true;
    icon = ok ? "CheckCircle" : "XCircle";
    tone = ok ? "var(--ok)" : "var(--crit)";
    text = ok ? t("runDetail.casePassed") : t("runDetail.caseNotPassed");
  }
  const I = Icon[icon];
  return (
    <span style={s.status(tone)} data-case-status={result.status}>
      <span aria-hidden="true" style={{ display: "inline-flex" }}>
        <I size={14} />
      </span>
      {text}
    </span>
  );
}

function Place({ f }: { f: Pick<AgentEvalResultFinding, "file" | "start_line" | "end_line"> }) {
  const t = useTranslations("eval");
  return (
    <span className="mono">
      {t("runDetail.expectationLine", { file: f.file, start: f.start_line, end: f.end_line })}
    </span>
  );
}

export function CaseResult({ result }: { result: AgentEvalCaseResult }) {
  const t = useTranslations("eval");
  const [showDiff, setShowDiff] = React.useState(false);
  const scored = result.status === "scored";
  const diffId = React.useId();
  return (
    <section style={s.card} aria-label={t("runDetail.caseLabel", { name: result.name })} data-case-id={result.case_id}>
      <div style={s.head}>
        <h3 style={s.name}>{result.name}</h3>
        <span style={s.chip}>{t(evalMessageKey("kinds", result.kind))}</span>
        <CaseStatus result={result} />
        {scored && result.expected != null && result.got != null && (
          <span style={s.muted}>{t("runDetail.expectedGot", { expected: result.expected, got: result.got })}</span>
        )}
        {result.status !== "pending" && (
          <span style={s.muted}>
            {t("runDetail.costLabel")}: {formatEvalCost(result.cost_usd, result.cost_usd != null)}
          </span>
        )}
      </div>

      {result.status === "error" && (
        <div role="alert" style={s.errorText}>
          {t("runDetail.errorLabel")}: {t(evalMessageKey("caseErrors", result.error_reason))}
        </div>
      )}
      {result.status === "pending" && <div style={s.muted}>{t("runDetail.pendingCase")}</div>}

      {result.pr && (
        <div style={s.muted}>
          {result.pr.title.trim() !== ""
            ? result.pr.number != null
              ? t("runDetail.prLine", { number: result.pr.number, title: result.pr.title })
              : t("caseDialog.prNoNumber", { title: result.pr.title })
            : result.pr.number != null
              ? t("caseDialog.prNumberOnly", { number: result.pr.number })
              : t("caseDialog.prNone")}
        </div>
      )}

      {result.expectations.length > 0 && (
        <div style={s.section}>
          <h4 style={s.heading}>{t("runDetail.expectationsHeading")}</h4>
          <ul style={s.list}>
            {result.expectations.map((e, i) => (
              <li key={i} style={s.item}>
                <div style={s.itemHead}>
                  {e.start_line == null || e.end_line == null ? (
                    <span className="mono">{t("runDetail.expectationFile", { file: e.file })}</span>
                  ) : (
                    <Place f={{ file: e.file, start_line: e.start_line, end_line: e.end_line }} />
                  )}
                  {e.outcome != null && <span style={s.chip}>{t(evalMessageKey("outcomes", e.outcome))}</span>}
                </div>
                {e.title && <span>{e.title}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}

      {scored && (
        <div style={s.section}>
          <h4 style={s.heading}>{t("runDetail.keptHeading")}</h4>
          {result.kept.length === 0 ? (
            <div style={s.muted}>{t("runDetail.noFindings")}</div>
          ) : (
            <ul style={s.list}>
              {result.kept.map((f, i) => (
                <li key={i} style={s.item}>
                  <div style={s.itemHead}>
                    <span style={s.chip}>{t(evalMessageKey("labels", f.label))}</span>
                    <Place f={f} />
                    <span>{f.severity}</span>
                  </div>
                  <strong>{f.title}</strong>
                  <span style={s.muted}>{f.rationale}</span>
                  {f.suggestion && <pre className="mono" style={s.pre}>{f.suggestion}</pre>}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {result.dropped.length > 0 && (
        <div style={s.section}>
          <h4 style={s.heading}>{t("runDetail.droppedHeading")}</h4>
          <ul style={s.list}>
            {result.dropped.map((f, i) => (
              <li key={i} style={s.item}>
                <div style={s.itemHead}>
                  <Place f={f} />
                  <span>{f.severity}</span>
                </div>
                <strong>{f.title}</strong>
                <span style={s.errorText}>{t("runDetail.droppedReason", { reason: f.reason })}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {result.diff != null && (
        <div style={s.section}>
          <div>
            <Button
              kind="ghost"
              size="sm"
              aria-expanded={showDiff}
              aria-controls={diffId}
              onClick={() => setShowDiff((v) => !v)}
            >
              {showDiff ? t("runDetail.hideDiff") : t("runDetail.showDiff")}
            </Button>
          </div>
          {showDiff && (
            <div id={diffId}>
              <FrozenDiff diff={result.diff} expectations={result.expectations} />
            </div>
          )}
        </div>
      )}
    </section>
  );
}
