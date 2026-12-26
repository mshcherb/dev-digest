"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Badge, Checkbox, EmptyState, FormField, SelectInput } from "@devdigest/ui";
import type { Repo } from "@devdigest/shared";
import { s } from "../../styles";

export interface TargetStepProps {
  repos: Repo[] | undefined;
  loading: boolean;
  repo: string | null;
  onRepo: (fullName: string) => void;
  providerOk: boolean;
  /** Other agents whose pending or merged installation this export replaces (AC-15). */
  replaced: { id: string; agentName: string }[];
  confirmReplace: boolean;
  onConfirmReplace: (value: boolean) => void;
  nextVersion: number;
}

/** Step 1: the one target (GitHub Actions) and the repository. */
export function TargetStep(p: TargetStepProps) {
  const t = useTranslations("ci.exportWizard.target");

  if (p.loading || !p.repos) return <div style={s.muted}>{t("loadingRepos")}</div>;
  if (p.repos.length === 0) {
    return (
      <div>
        <EmptyState icon="GitBranch" title={t("noRepoTitle")} body={t("noRepoBody")} />
        <div style={{ textAlign: "center" }}>
          <Link href="/onboarding" style={s.link}>
            {t("noRepoLink")}
          </Link>
        </div>
      </div>
    );
  }

  const repo = p.repo ?? "";
  return (
    <div style={s.col}>
      <div role="radiogroup" aria-label={t("cardTitle")}>
        <div role="radio" aria-checked="true" style={s.card}>
          <div style={s.grow}>
            <div style={s.cardTitle}>{t("cardTitle")}</div>
            <div style={s.cardDesc}>{t("cardDesc")}</div>
          </div>
          <Badge color="var(--ok)">{t("recommended")}</Badge>
        </div>
      </div>
      {!p.providerOk && (
        <div role="alert" style={s.warn}>
          {t("providerUnsupported")}
        </div>
      )}
      <FormField label={t("repoLabel")} hint={t("repoHint")}>
        <SelectInput
          value={repo}
          onChange={p.onRepo}
          options={p.repos.map((r) => ({ value: r.full_name, label: r.full_name }))}
        />
      </FormField>
      <div style={s.muted}>{t("version", { version: p.nextVersion })}</div>
      {p.replaced.map((r) => (
        <div key={r.id} style={s.notice}>
          {t("replaces", { agent: r.agentName, repo })}
        </div>
      ))}
      {p.replaced.length > 0 && (
        <Checkbox
          checked={p.confirmReplace}
          onChange={p.onConfirmReplace}
          label={t("confirmReplace", { agent: p.replaced.map((r) => r.agentName).join(", "), repo })}
        />
      )}
    </div>
  );
}
