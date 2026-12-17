/* DeleteCaseDialog — the question before a case is deleted from its row (AC-21): it says what goes
   (the case) and what stays (the results of earlier runs). A failed delete is shown inside, in our
   own text, and the dialog stays. `onDeleted` fires once, before `onClose`. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Modal } from "@devdigest/ui";
import { DialogPortal, ErrorLine, PendingButton } from "@/components/eval-case";
import { useDeleteEvalCase } from "@/lib/hooks/evals";
import { s } from "./styles";

export interface DeleteCaseDialogProps {
  caseId: string;
  caseName: string;
  onClose: () => void;
  onDeleted: () => void;
}

export function DeleteCaseDialog({ caseId, caseName, onClose, onDeleted }: DeleteCaseDialogProps) {
  const t = useTranslations("eval");
  const remove = useDeleteEvalCase();

  const submit = () => {
    if (remove.isPending) return;
    remove.mutate(caseId, {
      onSuccess: () => {
        onDeleted();
        onClose();
      },
    });
  };

  return (
    <DialogPortal>
      <Modal
        width={480}
        title={t("caseDialog.deleteRowTitle")}
        onClose={onClose}
        footer={
          <div style={s.footer}>
            {remove.isError && <ErrorLine error={remove.error} />}
            <div style={s.buttons}>
              <Button kind="ghost" autoFocus disabled={remove.isPending} onClick={onClose}>
                {t("common.cancel")}
              </Button>
              <PendingButton kind="danger" pending={remove.isPending} onClick={submit}>
                {remove.isPending ? t("common.deleting") : t("caseDialog.deleteConfirm")}
              </PendingButton>
            </div>
          </div>
        }
      >
        <div style={s.body}>
          <p style={s.text}>{t("caseDialog.deleteRowBody", { name: caseName })}</p>
        </div>
      </Modal>
    </DialogPortal>
  );
}
