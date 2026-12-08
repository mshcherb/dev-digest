/* MissingDataNotice — one line per input the brief was built without (or with a cut or degraded
   copy of), with its reason. Lines come from messages; paths are shown as plain text. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { MissingInput } from "@devdigest/shared";
import { describeMissing, type MissingLine } from "../../helpers";
import { s } from "./styles";

type Translate = (key: string) => string;

/** Message values of one line: reasons and section names are messages, paths and unknown parts are data. */
function valuesOf(line: MissingLine, t: Translate) {
  return {
    path: line.path ?? "",
    section: line.sectionKey ? t(line.sectionKey) : "",
    reason: line.raw?.reason ?? (line.reasonKey ? t(line.reasonKey) : (line.reasonRaw ?? "")),
    input: line.raw?.input ?? "",
  };
}

export function MissingDataNotice({ entries }: { entries: readonly MissingInput[] }) {
  const t = useTranslations("brief.missing");
  if (entries.length === 0) return null;
  return (
    <aside aria-label={t("title")} style={s.wrap}>
      <h4 style={s.heading}>{t("title")}</h4>
      <ul style={s.list}>
        {entries.map((entry, i) => {
          const line = describeMissing(entry);
          return (
            <li key={`${entry.input}:${i}`} style={s.item}>
              {t(`line.${line.key}`, valuesOf(line, t))}
            </li>
          );
        })}
      </ul>
    </aside>
  );
}
