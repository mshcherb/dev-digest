"use client";

import { useTranslations } from "next-intl";
import type { ProjectDocument } from "@/lib/types";
import type { TreeNode } from "../../helpers";
import { s } from "./styles";

/** Folders and documents of the list; selecting a document previews it. Read-only. */
export function DocumentTree({
  nodes,
  documents,
  selected,
  onSelect,
}: {
  nodes: TreeNode[];
  documents: ReadonlyMap<string, ProjectDocument>;
  selected: string | null;
  onSelect: (path: string) => void;
}) {
  const t = useTranslations("context");
  const render = (list: TreeNode[], depth: number): React.ReactNode =>
    list.map((n) => {
      const indent = { paddingLeft: 8 + depth * 14 };
      if (n.kind === "dir") {
        return (
          <li key={`d:${n.path}`} role="none">
            <div style={{ ...s.dir, ...indent }} className="mono">{n.name}/</div>
            <ul role="group" style={s.list}>{render(n.children, depth + 1)}</ul>
          </li>
        );
      }
      const doc = documents.get(n.path);
      const isSelected = n.path === selected;
      return (
        <li key={`f:${n.path}`} role="none">
          <button
            type="button"
            role="treeitem"
            aria-selected={isSelected}
            aria-label={n.path}
            title={n.path}
            style={{ ...s.file, ...indent, ...(isSelected ? s.selected : null) }}
            onClick={() => onSelect(n.path)}
          >
            <span className="mono" style={s.name}>{n.name}</span>
            {doc && (
              <>
                <span style={s.badge}>{t(`sources.${doc.source}`)}</span>
                <span style={s.tokens}>{t("tokens", { count: doc.tokens })}</span>
              </>
            )}
          </button>
        </li>
      );
    });
  return (
    <ul role="tree" aria-label={t("page.treeLabel")} style={s.list}>
      {render(nodes, 0)}
    </ul>
  );
}
