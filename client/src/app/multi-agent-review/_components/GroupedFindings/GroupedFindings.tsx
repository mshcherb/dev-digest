/* GroupedFindings — findings that several agents raised at the same place. Each group shows the
   representative title, severity, file:lines and the agent names; expanding it lists every member's
   original title, rationale, severity and agent. The expanded ids live in the parent, so a switch
   between Columns and Tabs keeps them (AC-56). Model text is rendered as text or Markdown (AC-60). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Markdown, SeverityBadge, type Severity } from "@devdigest/ui";
import type { MultiAgentRun } from "@devdigest/shared";
import { agentNames, membersOf, multiAgentGroups } from "./helpers";
import { s } from "./styles";

export function GroupedFindings({
  run,
  expanded,
  onToggle,
}: {
  run: Pick<MultiAgentRun, "groups" | "columns">;
  expanded: ReadonlySet<string>;
  onToggle: (groupId: string) => void;
}) {
  const t = useTranslations("multiAgentReview.groups");
  const groups = multiAgentGroups(run.groups);

  return (
    <section style={s.root} aria-label={t("title")}>
      <h2 style={s.title}>{t("title")}</h2>
      {groups.length === 0 && <div style={s.empty}>{t("none")}</div>}
      {groups.map((g) => {
        const open = expanded.has(g.id);
        return (
          <div key={g.id} style={s.group} data-group-id={g.id}>
            <div style={s.head}>
              <SeverityBadge severity={g.severity as Severity} compact />
              <span style={s.groupTitle}>{g.title}</span>
            </div>
            <div style={s.meta}>{t("lines", { file: g.file, start: g.start_line, end: g.end_line })}</div>
            <div style={s.meta}>{t("agents", { names: agentNames(g).join(", ") })}</div>
            <div>
              <Button kind="ghost" size="sm" aria-expanded={open} onClick={() => onToggle(g.id)}>
                {open ? t("collapse") : t("expand")}
              </Button>
            </div>
            {open && (
              <ul style={s.members}>
                {membersOf(g, run.columns).map((f) => (
                  <li key={f.id} style={s.member}>
                    <span style={s.memberHead}>
                      <SeverityBadge severity={f.severity as Severity} compact />
                      <strong>{f.title}</strong>
                      <span style={s.agent}>{f.attribution.agent_name}</span>
                    </span>
                    <Markdown>{f.rationale}</Markdown>
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })}
    </section>
  );
}
