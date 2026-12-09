/* RiskRow — one risk: a button (severity icon, title, first reference) that opens the first
   reference, and a separate expand button for the explanation and every reference.
   The severity is also text (visually hidden) so it never rests on colour alone. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Icon } from "@devdigest/ui";
import type { Risk, RiskSeverity } from "@devdigest/shared";
import { parseFileRef } from "../../../../helpers";
import { s } from "./styles";

const SEVERITY_META: Record<RiskSeverity, { color: string; icon: "AlertOctagon" | "AlertTriangle" | "Info" }> = {
  high: { color: "var(--crit)", icon: "AlertOctagon" },
  medium: { color: "var(--warn)", icon: "AlertTriangle" },
  low: { color: "var(--info)", icon: "Info" },
};

interface RiskRowProps {
  risk: Risk;
  onOpen: (path: string, line: number | null) => void;
}

export function RiskRow({ risk, onOpen }: RiskRowProps) {
  const t = useTranslations("brief");
  const [open, setOpen] = React.useState(false);
  const detailsId = React.useId();
  const meta = SEVERITY_META[risk.severity];
  const SeverityIcon = Icon[meta.icon];
  const first = risk.file_refs[0];
  const open_ = (ref: string) => {
    const { path, line } = parseFileRef(ref);
    onOpen(path, line);
  };

  return (
    <div style={s.row}>
      <div style={s.rowBox}>
        <button type="button" style={s.title} onClick={() => first && open_(first)}>
          <span style={s.icon(meta.color)} data-severity={risk.severity}>
            <SeverityIcon size={16} />
          </span>
          <span style={s.text}>
            <span style={s.hidden}>{t(`riskAreas.severity.${risk.severity}`)}: </span>
            <span style={s.titleText}>{risk.title}</span>
            {first && (
              <span className="mono" style={s.ref}>
                {first}
              </span>
            )}
          </span>
        </button>
        {open && (
          <div id={detailsId} style={s.details}>
            <p style={s.explanation}>{risk.explanation}</p>
            <div style={s.refs} role="group" aria-label={t("riskAreas.references")}>
              {risk.file_refs.map((ref, i) => (
                <button
                  key={`${ref}:${i}`}
                  type="button"
                  className="mono"
                  style={s.refButton}
                  onClick={() => open_(ref)}
                >
                  {ref}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
      <button
        type="button"
        style={s.toggle}
        aria-expanded={open}
        aria-controls={open ? detailsId : undefined}
        aria-label={t(open ? "riskAreas.collapse" : "riskAreas.expand", { title: risk.title })}
        onClick={() => setOpen((o) => !o)}
      >
        {open ? <Icon.ChevronDown size={16} /> : <Icon.ChevronRight size={16} />}
      </button>
    </div>
  );
}
