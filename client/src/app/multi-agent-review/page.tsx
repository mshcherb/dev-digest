/* Route: /multi-agent-review — opens the latest multi-agent run of the workspace, or Configure run. */
"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ErrorState, Skeleton } from "@devdigest/ui";
import { AppShell } from "@/components/app-shell";
import { useLatestMultiAgentRun } from "@/lib/hooks/multi-agent";

export default function MultiAgentLandingPage() {
  const t = useTranslations("multiAgentReview.landing");
  const tc = useTranslations("multiAgentReview.breadcrumb");
  const router = useRouter();
  const latest = useLatestMultiAgentRun();

  React.useEffect(() => {
    // `data` is undefined while loading and null when the workspace has no multi-agent run.
    if (latest.data === undefined) return;
    router.replace(latest.data ? `/multi-agent-review/${latest.data.id}` : "/multi-agent-review/new");
  }, [latest.data, router]);

  const crumb = [{ label: tc("root") }];
  if (latest.isError) {
    return (
      <AppShell crumb={crumb}>
        <ErrorState title={t("error")} onRetry={() => void latest.refetch()} />
      </AppShell>
    );
  }
  return (
    <AppShell crumb={crumb}>
      <div style={{ padding: "24px 32px" }} role="status" aria-label={t("loading")}>
        <Skeleton width="40%" height={24} />
      </div>
    </AppShell>
  );
}
