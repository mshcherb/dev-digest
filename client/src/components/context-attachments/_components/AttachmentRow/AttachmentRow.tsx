"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Checkbox, Icon } from "@devdigest/ui";
import type { Row } from "../../helpers";
import { s } from "./styles";

/**
 * One document row. Own rows have a checkbox and, when attached, a drag handle (Alt+arrows too).
 * A row with `skillName` is inherited from a skill: read-only, no checkbox, no handle.
 */
export function AttachmentRow({
  row,
  skillName,
  dragging = false,
  canDrop = false,
  onToggle,
  onDetach,
  onPreview,
  onStep,
  onDragStart,
  onDragEnd,
  onDrop,
}: {
  row: Row;
  skillName?: string;
  dragging?: boolean;
  canDrop?: boolean;
  onToggle?: (attach: boolean) => void;
  onDetach?: () => void;
  onPreview?: () => void;
  onStep?: (delta: -1 | 1) => void;
  onDragStart?: () => void;
  onDragEnd?: () => void;
  onDrop?: () => void;
}) {
  const t = useTranslations("context");
  const rowRef = React.useRef<HTMLLIElement>(null);
  const [over, setOver] = React.useState(false);
  const reorderable = row.attached && !skillName;

  return (
    <li
      ref={rowRef}
      data-testid={skillName ? "inherited-row" : "context-row"}
      data-missing={row.missing || undefined}
      style={s.row(row.attached, dragging, over && canDrop, row.missing)}
      onKeyDown={(e) => {
        if (!reorderable || !e.altKey || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
        e.preventDefault();
        onStep?.(e.key === "ArrowUp" ? -1 : 1);
      }}
      onDragOver={(e) => {
        if (!canDrop) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        if (canDrop) onDrop?.();
      }}
    >
      {reorderable ? (
        <span
          role="button"
          tabIndex={0}
          draggable
          aria-label={t("attachments.reorder", { path: row.path })}
          title={t("attachments.reorder", { path: row.path })}
          style={s.handle(true)}
          onDragStart={(e) => {
            // Firefox starts a drag only when data is set.
            e.dataTransfer?.setData("text/plain", row.path);
            if (rowRef.current) e.dataTransfer?.setDragImage?.(rowRef.current, 12, 12);
            onDragStart?.();
          }}
          onDragEnd={onDragEnd}
        >
          <Icon.Menu size={14} />
        </span>
      ) : (
        <span aria-hidden style={s.handle(false)}>
          <Icon.Menu size={14} />
        </span>
      )}
      <div style={s.name}>
        {skillName || row.missing ? (
          <span className="mono" style={s.path}>
            {row.path}
          </span>
        ) : (
          <Checkbox
            checked={row.attached}
            onChange={(on) => onToggle?.(on)}
            ariaLabel={t("attachments.attachPath", { path: row.path })}
            label={
              <span className="mono" style={s.path}>
                {row.path}
              </span>
            }
          />
        )}
      </div>
      {skillName && <span style={s.chip}>{t("attachments.fromSkill", { skill: skillName })}</span>}
      {row.missing ? (
        <>
          <span style={s.missing}>{t("attachments.missing")}</span>
          <Button kind="ghost" size="sm" onClick={onDetach} aria-label={t("attachments.detachPath", { path: row.path })}>
            {t("attachments.detach")}
          </Button>
        </>
      ) : (
        <>
          {row.source && <span style={s.chip}>{t(`sources.${row.source}`)}</span>}
          {row.tokens != null && <span style={s.tokens}>{t("tokens", { count: row.tokens })}</span>}
          <Button kind="ghost" size="sm" onClick={onPreview} aria-label={t("attachments.previewPath", { path: row.path })}>
            {t("attachments.preview")}
          </Button>
        </>
      )}
    </li>
  );
}
