/* PromptDiff — line diff of the two system prompts (AC-61). Added and removed lines carry a sign
   (`+` / `−`) and a hidden text, so colour is never the only mark (AC-94). The prompt is plain text. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { AgentEvalPromptDiffLine } from "@devdigest/shared";
import { s } from "./styles";

const SIGN = { same: " ", added: "+", removed: "−" } as const;

export function PromptDiff({ lines }: { lines: readonly AgentEvalPromptDiffLine[] }) {
  const t = useTranslations("eval");
  if (lines.every((l) => l.kind === "same")) {
    return <p style={s.note}>{t("compare.promptIdentical")}</p>;
  }
  return (
    // Focusable, so the keyboard can scroll a long prompt (AC-93).
    <ul style={s.box} tabIndex={0} aria-label={t("compare.promptHeading")}>
      {lines.map((line, i) => (
        <li key={i} style={{ ...s.row, ...(line.kind === "added" ? s.added : line.kind === "removed" ? s.removed : null) }} data-kind={line.kind}>
          <span style={s.sign} aria-hidden="true">{SIGN[line.kind]}</span>
          {line.kind !== "same" && <span style={s.srOnly}>{t(`compare.line.${line.kind}`)}</span>}
          <span style={s.text}>{line.text}</span>
        </li>
      ))}
    </ul>
  );
}
