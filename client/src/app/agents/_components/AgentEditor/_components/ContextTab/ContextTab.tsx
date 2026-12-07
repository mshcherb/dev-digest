"use client";

import type { Agent } from "@devdigest/shared";
import { ContextAttachments } from "@/components/context-attachments";
import { useContextFiles, useAgentContext, useSetAgentContext } from "@/lib/hooks/context";
import { useActiveRepo } from "@/lib/repo-context";

/** Context tab — the project documents this agent attaches for the active repository, in prompt order. */
export function ContextTab({ agent }: { agent: Agent }) {
  const { repoId } = useActiveRepo();
  const list = useContextFiles(repoId);
  const context = useAgentContext(agent.id, repoId);
  const setPaths = useSetAgentContext(agent.id, repoId ?? "");
  return (
    <ContextAttachments
      repoId={repoId}
      list={list}
      context={context}
      onChange={(paths) => setPaths.mutate(paths)}
    />
  );
}
