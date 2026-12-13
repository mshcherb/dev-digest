/* RiskAreas — the brief's risks, shown inside the Intent card whatever state the intent is in.
   A click only reports `onOpen(path, line)`; the page decides where it goes. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Skeleton } from "@devdigest/ui";
import type { Risk } from "@devdigest/shared";
import { RiskRow } from "./_components/RiskRow";
import { s } from "./styles";

interface RiskAreasProps {
  risks: readonly Risk[];
  /** A generation is running: skeleton instead of the stored risks. */
  loading: boolean;
  onOpen: (path: string, line: number | null) => void;
}

export function RiskAreas({ risks, loading, onOpen }: RiskAreasProps) {
  const t = useTranslations("brief");
  return (
    <section aria-label={t("riskAreas.title")} style={s.wrap}>
      <h4 style={s.heading}>{t("riskAreas.title")}</h4>
      {loading ? (
        <div role="status" aria-label={t("section.generating")} style={s.skeleton}>
          <Skeleton height={36} />
          <Skeleton height={36} />
        </div>
      ) : risks.length === 0 ? (
        <span style={s.none}>{t("noRisks")}</span>
      ) : (
        <ul style={s.list}>
          {risks.map((risk, i) => (
            <li key={`${risk.title}:${i}`}>
              <RiskRow risk={risk} onOpen={onOpen} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
