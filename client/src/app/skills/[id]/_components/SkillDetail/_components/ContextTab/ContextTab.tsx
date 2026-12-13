"use client";

import { useTranslations } from "next-intl";
import type { Skill } from "@devdigest/shared";
import { ContextAttachments } from "@/components/context-attachments";
import { useContextFiles, useSetSkillContext, useSkillContext } from "@/lib/hooks/context";
import { useActiveRepo } from "@/lib/repo-context";
import { s } from "./styles";

/** Context tab of a skill: the documents it attaches, which every agent that uses it inherits. */
export function ContextTab({ skill }: { skill: Skill }) {
  const t = useTranslations("context");
  const { repoId } = useActiveRepo();
  const list = useContextFiles(repoId);
  const context = useSkillContext(skill.id, repoId);
  const setPaths = useSetSkillContext(skill.id, repoId ?? "");
  const serialized = context.data?.attached.some((d) => !d.missing) ? context.data.serialized : null;
  return (
    <div style={s.wrap}>
      <ContextAttachments
        repoId={repoId}
        list={list}
        context={context}
        onChange={(paths) => setPaths.mutate(paths)}
        title={t("attachments.skillTitle")}
        hint={t("attachments.skillInherit")}
        afterAttached={
          repoId && serialized ? (
            <section style={s.serialized} aria-label={t("attachments.serializesAs")}>
              <h3 style={s.h3}>{t("attachments.serializesAs")}</h3>
              <pre data-testid="serialized" style={s.pre}>
                {serialized}
              </pre>
            </section>
          ) : null
        }
      />
    </div>
  );
}
