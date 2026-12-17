/* DiscardGuard — the one question every eval editor asks before it drops unsaved edits: "Discard
   changes?" with "Keep editing" (the focused default) and "Discard changes". Escape, its cross and a
   click outside mean "keep editing", and only the question closes: `Modal` lets the newest open
   dialog answer the keyboard. Without edits the action runs at once. The question is its own
   dialog, so focus goes into it and returns to where it was when it closes. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Modal } from "@devdigest/ui";
import { DialogPortal } from "../dialog";
import { s } from "../styles";

export function DiscardChangesDialog({ onKeep, onDiscard }: { onKeep: () => void; onDiscard: () => void }) {
  const t = useTranslations("eval");
  return (
    <DialogPortal>
      <Modal
        width={440}
        title={t("discard.title")}
        onClose={onKeep}
        footer={
          <div style={s.buttons}>
            <Button kind="danger" data-role="discard" onClick={onDiscard}>
              {t("discard.discard")}
            </Button>
            <Button kind="primary" autoFocus data-role="keep" onClick={onKeep}>
              {t("discard.keep")}
            </Button>
          </div>
        }
      >
        <div style={s.body}>{t("discard.body")}</div>
      </Modal>
    </DialogPortal>
  );
}

/**
 * `run(action)` runs `action` now, or after the user agrees to discard when `dirty`. Render `dialog`
 * next to the editor's own dialog. Pass `dirty = false` while a save is in flight: edits that are
 * being sent are not unsaved (a failure then reaches the user as a toast, see `createQueryClient`).
 */
export function useDiscardGuard(dirty: boolean) {
  const [pending, setPending] = React.useState<(() => void) | null>(null);
  const run = React.useCallback(
    (action: () => void) => {
      if (dirty) setPending(() => action);
      else action();
    },
    [dirty],
  );
  const dialog = pending ? (
    <DiscardChangesDialog
      onKeep={() => setPending(null)}
      onDiscard={() => {
        setPending(null);
        pending();
      }}
    />
  ) : null;
  return { run, dialog };
}
