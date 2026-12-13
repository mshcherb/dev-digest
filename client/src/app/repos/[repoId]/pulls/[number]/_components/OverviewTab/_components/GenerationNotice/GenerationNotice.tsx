/* GenerationNotice — why the last Generate / Refresh failed, with what to do next. The earlier
   brief stays on screen; this only adds the message. */
"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button } from "@devdigest/ui";
import { generationNoticeOf } from "../../helpers";
import { s } from "./styles";

interface GenerationNoticeProps {
  error: unknown;
  pending: boolean;
  onRetry: () => void;
}

export function GenerationNotice({ error, pending, onRetry }: GenerationNoticeProps) {
  const t = useTranslations("brief.failure");
  const notice = generationNoticeOf(error);
  if (!notice) return null;
  return (
    <div role="alert" style={s.wrap}>
      <span>
        {notice.key
          ? t(notice.key, { provider: notice.provider ?? "" })
          : notice.text}
      </span>
      {notice.settingsLink && (
        <Link href="/settings/api-keys" style={s.link}>
          {t("settingsLink")}
        </Link>
      )}
      {notice.retry && (
        <Button size="sm" icon="RefreshCw" disabled={pending} onClick={onRetry}>
          {t("retry")}
        </Button>
      )}
    </div>
  );
}
