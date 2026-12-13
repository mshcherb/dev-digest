/* ReviewFocusCard — where to look first, as `file:line — reason` buttons in stored order.
   The counter is the number of items shown. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Card, SectionLabel, Skeleton } from "@devdigest/ui";
import type { ReviewFocusItem } from "@devdigest/shared";
import { s } from "./styles";

interface ReviewFocusCardProps {
  items: readonly ReviewFocusItem[];
  /** A generation is running: skeleton instead of the stored items. */
  loading: boolean;
  onOpen: (path: string, line: number | null) => void;
}

export function ReviewFocusCard({ items, loading, onOpen }: ReviewFocusCardProps) {
  const t = useTranslations("brief");
  return (
    <section aria-label={t("reviewFocus.title")}>
      <SectionLabel
        icon="ListChecks"
        right={!loading && <Badge color="var(--text-secondary)">{t("reviewFocus.count", { count: items.length })}</Badge>}
      >
        {t("reviewFocus.title")}
      </SectionLabel>
      <Card>
        {loading ? (
          <div role="status" aria-label={t("reviewFocus.generating")} style={s.skeleton}>
            <Skeleton height={16} />
            <Skeleton height={16} width="70%" />
          </div>
        ) : items.length === 0 ? (
          <span style={s.none}>{t("reviewFocus.empty")}</span>
        ) : (
          <ul style={s.list}>
            {items.map((item, i) => (
              <li key={`${item.file}:${item.line}:${i}`}>
                <button type="button" style={s.item} onClick={() => onOpen(item.file, item.line)}>
                  <span className="mono" style={s.file}>
                    {item.line == null ? item.file : `${item.file}:${item.line}`}
                  </span>
                  {` — ${item.reason}`}
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </section>
  );
}
