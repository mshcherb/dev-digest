/* InputTabs — the "Input" of an eval case in two tabs: Diff and PR meta. Both panels stay mounted
   (the inactive one is `hidden`), so a form field in either keeps its value and stays reachable by
   its label. Accessible tabs: role tablist / tab / tabpanel, one tab stop (roving tabindex), Left /
   Right / Home / End move and select. `value` / `onChange` make it controlled when the owner must
   switch tabs (a rejected diff shows the Diff tab). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { s } from "./styles";

export type InputTab = "diff" | "meta";
const ORDER = ["diff", "meta"] as const satisfies readonly InputTab[];

export function InputTabs({
  diff,
  meta,
  value,
  onChange,
}: {
  diff: React.ReactNode;
  meta: React.ReactNode;
  value?: InputTab;
  onChange?: (next: InputTab) => void;
}) {
  const t = useTranslations("eval");
  const base = React.useId();
  const [own, setOwn] = React.useState<InputTab>("diff");
  const current = value ?? own;
  const refs = React.useRef<Record<InputTab, HTMLButtonElement | null>>({
    diff: null,
    meta: null,
  });
  const select = (next: InputTab, focus: boolean) => {
    setOwn(next);
    onChange?.(next);
    if (focus) refs.current[next]?.focus();
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    const i = ORDER.indexOf(current);
    let next: InputTab | null = null;
    if (e.key === "ArrowRight") next = ORDER[(i + 1) % ORDER.length]!;
    else if (e.key === "ArrowLeft") next = ORDER[(i + ORDER.length - 1) % ORDER.length]!;
    else if (e.key === "Home") next = ORDER[0];
    else if (e.key === "End") next = ORDER[ORDER.length - 1]!;
    if (next == null) return;
    e.preventDefault();
    select(next, true);
  };
  const label: Record<InputTab, string> = {
    diff: t("inputTabs.diff"),
    meta: t("inputTabs.meta"),
  };
  const panels: Record<InputTab, React.ReactNode> = { diff, meta };
  return (
    <div style={s.wrap}>
      <div style={s.heading}>{t("inputTabs.heading")}</div>
      <div role="tablist" aria-label={t("inputTabs.heading")} style={s.list} onKeyDown={onKeyDown}>
        {ORDER.map((k) => (
          <button
            key={k}
            ref={(el) => {
              refs.current[k] = el;
            }}
            type="button"
            role="tab"
            id={`${base}-tab-${k}`}
            aria-selected={current === k}
            aria-controls={`${base}-panel-${k}`}
            tabIndex={current === k ? 0 : -1}
            style={s.tab(current === k)}
            onClick={() => select(k, false)}
          >
            {label[k]}
          </button>
        ))}
      </div>
      {ORDER.map((k) => (
        <div
          key={k}
          role="tabpanel"
          id={`${base}-panel-${k}`}
          aria-labelledby={`${base}-tab-${k}`}
          hidden={current !== k}
          style={s.panel}
        >
          {panels[k]}
        </div>
      ))}
    </div>
  );
}
