"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button } from "@devdigest/ui";
import type { CiExport } from "@devdigest/shared";
import { ApiError } from "@/lib/api";
import type { InstallAction } from "../../helpers";
import { s } from "../../styles";

export type InstallResult = { kind: "pr"; data: CiExport } | { kind: "zip" } | null;

export interface InstallStepProps {
  repo: string;
  action: InstallAction;
  onAction: (action: InstallAction) => void;
  result: InstallResult;
  error: unknown;
  onRetry: () => void;
}

const isWebUrl = (url: string | null): url is string => !!url && /^https?:\/\//i.test(url);

/** Step 4: pick "open a PR" or "download a zip"; shows the outcome after the footer's Install. */
export function InstallStep(p: InstallStepProps) {
  const t = useTranslations("ci.exportWizard.installStep");
  const tw = useTranslations("ci.exportWizard");

  if (p.result) {
    const installation = p.result.kind === "pr" ? p.result.data.installation : null;
    if (installation?.status === "failed") {
      // The commit went through but the PR did not (AC-97).
      return (
        <div role="alert" style={s.warn}>
          <div style={{ fontWeight: 600 }}>{t("failedTitle")}</div>
          {installation.error && <div style={s.muted}>{installation.error}</div>}
          <div>{t("failedBody")}</div>
        </div>
      );
    }
    const prUrl = p.result.kind === "pr" ? (p.result.data.pr_url ?? installation?.pr_url ?? null) : null;
    return (
      <div style={s.col}>
        {p.result.kind === "pr" ? (
          <>
            <div style={{ fontWeight: 600 }}>{t("successTitle")}</div>
            {isWebUrl(prUrl) && (
              <a href={prUrl} target="_blank" rel="noopener noreferrer" style={s.link}>
                {t("prLink")}
              </a>
            )}
          </>
        ) : (
          <div style={{ fontWeight: 600 }}>{t("zipDone")}</div>
        )}
        <div style={s.notice}>{t("secretReminder", { repo: p.repo })}</div>
        <div style={s.notice}>{t("requiredCheck")}</div>
      </div>
    );
  }

  const options: { value: InstallAction; title: string; body: string }[] = [
    { value: "open_pr", title: t("prTitle"), body: t("prBody", { repo: p.repo }) },
    { value: "zip", title: t("zipTitle"), body: t("zipBody") },
  ];
  const apiError = p.error instanceof ApiError ? p.error : null;
  const permission = apiError?.code === "github_permission_missing";
  const message = p.error instanceof Error ? p.error.message : String(p.error);
  return (
    <div style={s.col}>
      <div role="radiogroup" style={s.col}>
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={p.action === o.value}
            onClick={() => p.onAction(o.value)}
            style={{ ...s.option, ...(p.action === o.value ? s.optionOn : null) }}
          >
            <span style={s.col}>
              <span style={s.cardTitle}>{o.title}</span>
              <span style={s.cardDesc}>{o.body}</span>
            </span>
          </button>
        ))}
      </div>
      {!!p.error && (
        <div role="alert" style={s.warn}>
          <div style={{ fontWeight: 600 }}>{permission ? t("permissionTitle") : t("errorTitle")}</div>
          <div>{message}</div>
          {!permission && (
            <div style={{ marginTop: 8 }}>
              <Button kind="secondary" size="sm" icon="RefreshCw" onClick={p.onRetry}>
                {tw("retry")}
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
