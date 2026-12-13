"use client";

import { useTranslations } from "next-intl";
import { useActiveRepo } from "@/lib/repo-context";
import { s } from "./styles";

/** No active repository: say so and let the user pick one. No document list. */
export function NoRepositoryState() {
  const t = useTranslations("context");
  const { repos, setRepoId } = useActiveRepo();
  return (
    <div style={s.wrap}>
      <p style={s.text}>{t("attachments.noRepo")}</p>
      <select
        aria-label={t("attachments.pickRepo")}
        style={s.select}
        defaultValue=""
        onChange={(e) => e.target.value && setRepoId(e.target.value)}
      >
        <option value="" disabled>
          {t("attachments.pickRepo")}
        </option>
        {repos.map((r) => (
          <option key={r.id} value={r.id}>
            {r.full_name}
          </option>
        ))}
      </select>
    </div>
  );
}
