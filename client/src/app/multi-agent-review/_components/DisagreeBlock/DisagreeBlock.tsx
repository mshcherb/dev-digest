/* DisagreeBlock — one row per contended location with every agent's take. "Show only conflicts" is
   held by the parent so a mode switch keeps it. The rows come from each re-read of the run, so a
   `pending` take turns into the final one without a reload (AC-24). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, SeverityBadge, Toggle, type Severity } from "@devdigest/ui";
import type { Conflict, ConflictTake } from "@devdigest/shared";
import { s } from "./styles";

function TakeVerdict({ verdict }: { verdict: ConflictTake["verdict"] }) {
  const t = useTranslations("multiAgentReview.conflicts");
  if (verdict === "CRITICAL" || verdict === "WARNING" || verdict === "SUGGESTION") {
    return (
      <>
        <SeverityBadge severity={verdict as Severity} compact />
        <span>{t(`severity.${verdict}`)}</span>
      </>
    );
  }
  return <span style={s.verdictMuted}>{t(`take.${verdict}`)}</span>;
}

export function DisagreeBlock({
  conflicts,
  onlyConflicts,
  onOnlyConflictsChange,
}: {
  conflicts: readonly Conflict[];
  onlyConflicts: boolean;
  onOnlyConflictsChange: (on: boolean) => void;
}) {
  const t = useTranslations("multiAgentReview.conflicts");
  const rows = onlyConflicts ? conflicts.filter((c) => c.is_conflict) : conflicts;

  return (
    <section style={s.root} aria-label={t("title")}>
      <div style={s.head}>
        <h2 style={s.title}>{t("title")}</h2>
        <span style={s.toggle}>
          <Toggle on={onlyConflicts} onChange={onOnlyConflictsChange} label={t("onlyConflicts")} />
          {t("onlyConflicts")}
        </span>
      </div>
      {conflicts.length === 0 ? (
        <div style={s.empty}>{t("noOverlap")}</div>
      ) : rows.length === 0 ? (
        <div style={s.empty}>{t("noConflicts")}</div>
      ) : (
        rows.map((c) => (
          <div
            key={`${c.file}:${c.line}-${c.end_line}`}
            data-conflict={c.is_conflict}
            style={{ ...s.row, ...(c.is_conflict ? s.rowConflict : null) }}
          >
            <div style={s.rowHead}>
              <span style={s.rowTitle}>{c.title}</span>
              {c.is_conflict && <Badge color="var(--warn)">{t("conflict")}</Badge>}
            </div>
            <div style={s.location}>
              {c.file}:{c.line === c.end_line ? c.line : `${c.line}-${c.end_line}`}
            </div>
            <ul style={s.takes}>
              {c.takes.map((take, i) => (
                <li key={`${take.persona}:${i}`} style={s.take}>
                  <span style={s.persona}>{take.persona}</span>
                  <TakeVerdict verdict={take.verdict} />
                </li>
              ))}
            </ul>
          </div>
        ))
      )}
    </section>
  );
}
