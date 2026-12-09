/* BriefStatus — the PR Brief block while there is no brief to show: the stored one is loading
   (skeleton, never a Generate button), failed to load (Retry), or does not exist ("No brief yet"). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Skeleton } from "@devdigest/ui";
import { s } from "./styles";

interface BriefStatusProps {
  phase: "loading" | "error" | "empty";
  /** A generation is running. */
  pending: boolean;
  /** The server's message of a failed load. */
  errorMessage?: string;
  onGenerate: () => void;
  onRetry: () => void;
}

export function BriefStatus({ phase, pending, errorMessage, onGenerate, onRetry }: BriefStatusProps) {
  const t = useTranslations("brief.section");
  if (phase === "loading") {
    return (
      <div role="status" aria-label={t("loading")} style={s.box}>
        <div style={s.skeleton}>
          <Skeleton height={16} width="80%" />
          <Skeleton height={16} width="50%" />
        </div>
      </div>
    );
  }
  if (phase === "error") {
    return (
      <div role="alert" style={s.box}>
        <span style={s.error}>
          {t("loadError")} {errorMessage}
        </span>
        <Button size="sm" icon="RefreshCw" onClick={onRetry}>
          {t("retry")}
        </Button>
      </div>
    );
  }
  return (
    <div style={s.box}>
      <span style={s.title}>{t("empty")}</span>
      {pending ? (
        <div role="status" aria-label={t("generating")} style={s.skeleton}>
          <Skeleton height={16} width="80%" />
          <Skeleton height={16} width="50%" />
        </div>
      ) : (
        <span style={s.hint}>{t("emptyHint")}</span>
      )}
      <Button kind="primary" size="sm" icon="Sparkles" loading={pending} disabled={pending} onClick={onGenerate}>
        {pending ? t("generating") : t("generate")}
      </Button>
    </div>
  );
}
