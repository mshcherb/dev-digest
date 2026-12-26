"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, Checkbox, FormField } from "@devdigest/ui";
import type { CiPostAs, CiTrigger } from "@devdigest/shared";
import { ALL_TRIGGERS, POST_AS_LABEL_KEY, POST_AS_VALUES } from "../../constants";
import type { PendingOption } from "../../helpers";
import { s } from "../../styles";

export interface ConfigureStepProps {
  triggers: CiTrigger[];
  postAs: CiPostAs;
  onTriggers: (triggers: CiTrigger[]) => void;
  onPostAs: (postAs: CiPostAs) => void;
  /** A change waiting for the user to confirm that workflow edits are replaced (AC-19). */
  pending: PendingOption | null;
  onConfirmPending: () => void;
  onCancelPending: () => void;
}

/** Step 3: triggers and where the result is posted. */
export function ConfigureStep(p: ConfigureStepProps) {
  const t = useTranslations("ci.exportWizard.configure");
  const toggle = (trigger: CiTrigger, on: boolean) =>
    p.onTriggers(on ? [...p.triggers, trigger] : p.triggers.filter((x) => x !== trigger));

  return (
    <div style={s.col}>
      <FormField label={t("triggerLabel")} hint={t("triggerMin")}>
        <div style={s.col}>
          {ALL_TRIGGERS.map((trigger) => (
            <Checkbox
              key={trigger}
              checked={p.triggers.includes(trigger)}
              onChange={(on) => toggle(trigger, on)}
              label={t(`triggers.${trigger}`)}
            />
          ))}
        </div>
      </FormField>
      <FormField label={t("postResultsLabel")}>
        <div role="radiogroup" aria-label={t("postResultsLabel")} style={s.col}>
          {POST_AS_VALUES.map((v) => (
            <button
              key={v}
              type="button"
              role="radio"
              aria-checked={p.postAs === v}
              onClick={() => p.onPostAs(v)}
              style={{ ...s.option, ...(p.postAs === v ? s.optionOn : null), alignItems: "center" }}
            >
              <span style={s.grow}>{t(`postAs.${POST_AS_LABEL_KEY[v]}`)}</span>
              {v === "github_review" && <Badge color="var(--ok)">{t("recommended")}</Badge>}
            </button>
          ))}
        </div>
      </FormField>
      <div style={s.notice}>{t("note")}</div>
      {p.pending && (
        <div role="alertdialog" aria-label={t("replaceWarning")} style={s.warn}>
          <div style={{ fontWeight: 600 }}>{t("replaceWarning")}</div>
          <div style={s.muted}>{t("replaceBody")}</div>
          <div style={{ ...s.row, marginTop: 8 }}>
            <Button kind="danger" size="sm" onClick={p.onConfirmPending}>
              {t("replaceConfirm")}
            </Button>
            <Button kind="ghost" size="sm" onClick={p.onCancelPending}>
              {t("replaceCancel")}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
