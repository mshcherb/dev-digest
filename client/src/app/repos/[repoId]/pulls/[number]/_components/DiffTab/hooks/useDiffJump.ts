/* Opens the file a deep link (?file=&line=) points at and scrolls it under the sticky header.
   It runs once per file/line value; the highlight is derived by the tab from the same value,
   so it stays while the URL holds it. */
import React from "react";
import type { PrFile, SmartDiff, SmartDiffRole } from "@devdigest/shared";
import { PR_HEADER_HEIGHT_VAR } from "@/app/repos/[repoId]/pulls/[number]/constants";
import { JUMP_SCROLL_MARGIN } from "../constants";
import { roleOfPath, scrollOffsetFor, scrollParentOf } from "../helpers";

export interface DiffJumpTarget {
  file: string;
  line: number | null;
}

interface Options {
  rootRef: React.RefObject<HTMLElement | null>;
  target: DiffJumpTarget | null;
  files: PrFile[];
  order: "smart" | "original";
  smartDiff: { data: SmartDiff | undefined; isPending: boolean };
  /** Whether the line is a rendered new-side line of the file. */
  lineRendered: boolean;
  setFilesOpen: (files: PrFile[], open: boolean) => void;
  setGroupOpen: (role: SmartDiffRole, open: boolean) => void;
}

export function useDiffJump({
  rootRef,
  target,
  files,
  order,
  smartDiff,
  lineRendered,
  setFilesOpen,
  setGroupOpen,
}: Options) {
  const openedKey = React.useRef<string | null>(null);
  const doneKey = React.useRef<string | null>(null);

  // No dependency list: it re-checks after every render until the card is in the DOM.
  React.useEffect(() => {
    if (!target) return;
    const key = `${target.file}\n${target.line ?? ""}`;
    if (doneKey.current === key) return;
    const file = files.find((f) => f.path === target.file);
    if (!file) {
      doneKey.current = key; // unknown path: nothing to open, no error
      return;
    }
    const grouped = order === "smart" && !!smartDiff.data;
    // Held until the grouping answers; a failed grouping falls through to the flat list.
    if (order === "smart" && !smartDiff.data && smartDiff.isPending) return;

    if (openedKey.current !== key) {
      openedKey.current = key;
      setFilesOpen([file], true);
      if (grouped) setGroupOpen(roleOfPath(smartDiff.data, file.path) ?? "core", true);
    }

    const root = rootRef.current;
    if (!root) return;
    const card = Array.from(root.querySelectorAll<HTMLElement>("[data-diff-file]")).find(
      (el) => el.dataset.diffFile === file.path,
    );
    if (!card) return; // the group or card is not rendered yet; the next render tries again
    const lineEl =
      target.line != null && lineRendered
        ? card.querySelector<HTMLElement>(`[data-new-line="${target.line}"]`)
        : null;
    if (target.line != null && lineRendered && !lineEl) return; // card open, lines not rendered yet
    doneKey.current = key;

    const element = lineEl ?? card;
    const container = scrollParentOf(element);
    if (!container) return;
    const published =
      container.style.getPropertyValue(PR_HEADER_HEIGHT_VAR) ||
      getComputedStyle(container).getPropertyValue(PR_HEADER_HEIGHT_VAR);
    container.scrollTop = scrollOffsetFor({
      scrollTop: container.scrollTop,
      elementTop: element.getBoundingClientRect().top,
      containerTop: container.getBoundingClientRect().top,
      headerHeight: Number.parseFloat(published) || 0,
      margin: JUMP_SCROLL_MARGIN,
    });
  });
}
