/* PromptDiff — line diff of the two system prompts (AC-61). The lines come from the server (`prompt_diff`),
   nothing is diffed here. Added and removed lines carry a sign (`+` / `−`) and a hidden text, so colour is
   never the only mark (AC-94). Long runs of unchanged lines are folded behind a button that says how many
   lines it hides and stays in place when it expands, so focus is never lost. The prompt is plain text. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { AgentEvalPromptDiffLine } from "@devdigest/shared";
import { foldUnchanged } from "./helpers";
import { s } from "./styles";

const SIGN = { same: " ", added: "+", removed: "−" } as const;

function Line({ line }: { line: AgentEvalPromptDiffLine }) {
  const t = useTranslations("eval");
  return (
    <li style={{ ...s.row, ...(line.kind === "added" ? s.added : line.kind === "removed" ? s.removed : null) }} data-kind={line.kind}>
      <span style={s.sign} aria-hidden="true">{SIGN[line.kind]}</span>
      {line.kind !== "same" && <span style={s.srOnly}>{t(`compare.line.${line.kind}`)}</span>}
      <span style={s.text}>{line.text}</span>
    </li>
  );
}

export function PromptDiff({ lines }: { lines: readonly AgentEvalPromptDiffLine[] }) {
  const t = useTranslations("eval");
  const [open, setOpen] = React.useState<ReadonlySet<number>>(new Set());
  if (lines.every((l) => l.kind === "same")) {
    return <p style={s.note}>{t("compare.promptIdentical")}</p>;
  }
  const toggle = (start: number) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (!next.delete(start)) next.add(start);
      return next;
    });
  return (
    // Focusable, so the keyboard can scroll a long prompt (AC-93).
    <ul style={s.box} tabIndex={0} aria-label={t("compare.promptHeading")}>
      {foldUnchanged(lines).map((seg) => {
        if (seg.kind === "lines") return seg.lines.map((line, i) => <Line key={seg.start + i} line={line} />);
        const expanded = open.has(seg.start);
        return (
          <React.Fragment key={seg.start}>
            <li style={s.foldRow}>
              <button type="button" style={s.foldButton} aria-expanded={expanded} onClick={() => toggle(seg.start)}>
                {t(expanded ? "compare.hideUnchanged" : "compare.showUnchanged", { count: seg.lines.length })}
              </button>
            </li>
            {expanded && seg.lines.map((line, i) => <Line key={seg.start + i} line={line} />)}
          </React.Fragment>
        );
      })}
    </ul>
  );
}
