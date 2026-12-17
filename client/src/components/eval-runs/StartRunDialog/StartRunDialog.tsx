/* StartRunDialog — "Run all evals" and "Run" of one case ask first (AC-70, AC-25): how many cases go
   to which model, and the cost warning. The request is sent only by "Start run". A missing key links to Settings (AC-51).
   Rendered through DialogPortal, so a row or a card that opens it does not receive its events. */
"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button, Modal } from "@devdigest/ui";
import { DialogPortal, PendingButton } from "@/components/eval-case";
import { useStartEvalRun } from "@/lib/hooks/evals";
import { evalErrorKey, evalErrorValues, missingKeyProvider, runningRunId } from "@/lib/eval-format";
import { s } from "./styles";

interface StartRunDialogBase {
  agentId: string;
  provider: string;
  model: string;
  /** Close button, Escape, Cancel, and after a successful start (after `onStarted`). */
  onClose: () => void;
  /** The id of the run that was started; fires before `onClose`. */
  onStarted?: (runId: string) => void;
}

export interface StartRunDialogProps extends StartRunDialogBase {
  /** Confirmed cases a full run will send; with `single` it is not shown. */
  caseCount: number;
  /** Ask about one case only and start a `single` run of it (AC-25). */
  single?: { id: string; name: string };
}

export function StartRunDialog({ agentId, caseCount, single, provider, model, onClose, onStarted }: StartRunDialogProps) {
  const t = useTranslations("eval");
  const start = useStartEvalRun(agentId);
  const error = start.error;
  const keyProvider = missingKeyProvider(error);
  const blockingRun = runningRunId(error);

  const submit = () => {
    if (start.isPending) return;
    start.mutate(single?.id, {
      onSuccess: (started) => {
        onStarted?.(started.run_id);
        onClose();
      },
    });
  };

  return (
    <DialogPortal>
      <Modal
        width={520}
        title={single ? t("runs.start.titleCase") : t("runs.start.title")}
        onClose={onClose}
        footer={
          <div style={s.footer}>
            {error != null && (
              <div role="alert" style={s.error}>
                <span>{t(evalErrorKey(error), evalErrorValues(error))}</span>
                {keyProvider && (
                  <Link href="/settings/api-keys" style={s.link}>
                    {t("errors.settingsLink")}
                  </Link>
                )}
                {blockingRun && (
                  <Link href={`/eval/runs/${blockingRun}`} style={s.link}>
                    {t("runs.start.openRunning")}
                  </Link>
                )}
              </div>
            )}
            <div style={s.buttons}>
              <Button kind="ghost" onClick={onClose}>
                {t("common.cancel")}
              </Button>
              <PendingButton kind="primary" pending={start.isPending} onClick={submit}>
                {start.isPending ? t("runs.start.starting") : t("runs.start.confirm")}
              </PendingButton>
            </div>
          </div>
        }
      >
        <div style={s.body}>
          <p style={s.text}>
            {single
              ? t("runs.start.bodyCase", { name: single.name, provider, model })
              : t("runs.start.body", { count: caseCount, provider, model })}
          </p>
        </div>
      </Modal>
    </DialogPortal>
  );
}
