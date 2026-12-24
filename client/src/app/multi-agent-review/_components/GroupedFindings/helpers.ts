/* Pure rules of the grouped findings list. */
import type { AgentColumn, AgentColumnFinding, FindingGroup } from "@devdigest/shared";

/** The server drops singletons; the UI still shows only groups whose members come from 2+ distinct runs. */
export function multiAgentGroups(groups: readonly FindingGroup[]): FindingGroup[] {
  return groups.filter((g) => new Set(g.agents.map((a) => a.run_id)).size >= 2);
}

/** Distinct agent names of a group, in the order of its attributions. */
export function agentNames(group: Pick<FindingGroup, "agents">): string[] {
  return [...new Set(group.agents.map((a) => a.agent_name))];
}

/** The member findings of a group as stored in the columns (their original text), in member order. */
export function membersOf(
  group: Pick<FindingGroup, "member_finding_ids">,
  columns: readonly Pick<AgentColumn, "findings">[],
): AgentColumnFinding[] {
  const byId = new Map(columns.flatMap((c) => c.findings).map((f) => [f.id, f]));
  return group.member_finding_ids.flatMap((id) => {
    const f = byId.get(id);
    return f ? [f] : [];
  });
}
