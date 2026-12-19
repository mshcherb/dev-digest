/* FrozenDiff — the diff a case was frozen from, one heading per file. Rows come from `parsePatch`
   on the patch only (after the file header). Everything is rendered as text, never as HTML. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { AgentEvalExpectation } from "@devdigest/shared";
import { parsePatch } from "@/components/diff-viewer";
import { expectedMarks, isExpectedLine, splitFrozenDiff, type FrozenFile } from "../helpers";
import { s } from "./styles";

function FileSection({ file, expectations }: { file: FrozenFile; expectations: readonly AgentEvalExpectation[] }) {
  const t = useTranslations("eval");
  const lines = React.useMemo(() => parsePatch(file.patch), [file.patch]);
  const marks = expectedMarks(file.path, expectations);
  return (
    <section style={s.file}>
      <h4 className="mono" style={s.path}>
        {file.path}
        {marks.wholeFile && <span style={{ ...s.mark, ...s.wholeMark }}>{t("diff.expected")}</span>}
      </h4>
      <div style={s.rows}>
        {lines.length === 0 && <div style={s.noChanges}>{t("diff.noChanges")}</div>}
        {lines.map((ln, i) => {
          if (ln.kind === "hunk") {
            return (
              <div key={i} className="mono" style={s.hunk}>
                {ln.text}
              </div>
            );
          }
          const expected = isExpectedLine(ln, marks);
          return (
            <div key={i} data-kind={ln.kind} data-expected={expected ? "true" : undefined} style={s.row(ln.kind, expected)}>
              <span className="mono tnum" style={s.lineNo}>
                {ln.kind === "del" ? ln.oldNo : ln.newNo}
              </span>
              <span className="mono" style={s.sign(ln.kind)}>
                {ln.kind === "add" ? (
                  <span role="img" aria-label={t("diff.added")}>
                    +
                  </span>
                ) : ln.kind === "del" ? (
                  <span role="img" aria-label={t("diff.removed")}>
                    −
                  </span>
                ) : null}
              </span>
              <span className="mono" style={s.text}>
                {ln.text || " "}
              </span>
              {expected && <span style={s.mark}>{t("diff.expected")}</span>}
            </div>
          );
        })}
      </div>
    </section>
  );
}

export function FrozenDiff({
  diff,
  expectations,
}: {
  diff: string;
  /** Lines to mark as expected; the file is matched by normalised path. */
  expectations: readonly AgentEvalExpectation[];
}) {
  const t = useTranslations("eval");
  const files = React.useMemo(() => splitFrozenDiff(diff), [diff]);
  if (files.length === 0) return <div style={s.empty}>{t("diff.empty")}</div>;
  return (
    <div style={s.list}>
      {files.map((file, i) => (
        <FileSection key={`${i}:${file.path}`} file={file} expectations={expectations} />
      ))}
    </div>
  );
}
