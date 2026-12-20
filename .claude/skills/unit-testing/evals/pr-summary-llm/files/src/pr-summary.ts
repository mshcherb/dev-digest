export interface LLMProvider {
  complete(request: { model: string; system: string; prompt: string }): Promise<{ text: string }>;
}

export interface PullRequest {
  number: number;
  title: string;
  diff: string;
}

export type Risk = 'low' | 'medium' | 'high';

export interface PrSummary {
  id: string;
  prNumber: number;
  title: string;
  risk: Risk;
  bullets: string[];
  generatedAt: string;
}

const RISKS: readonly Risk[] = ['low', 'medium', 'high'];
const MAX_DIFF_CHARS = 20_000;

export async function summarizePullRequest(llm: LLMProvider, pr: PullRequest): Promise<PrSummary> {
  if (pr.diff.trim() === '') {
    throw new Error(`PR #${pr.number} has an empty diff`);
  }

  const { text } = await llm.complete({
    model: 'gpt-4.1-mini',
    system: 'Summarize the pull request. Reply with JSON: {"risk": "low|medium|high", "bullets": string[]}',
    prompt: `#${pr.number} ${pr.title}\n\n${pr.diff.slice(0, MAX_DIFF_CHARS)}`,
  });

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error(`model reply for PR #${pr.number} is not JSON`);
  }

  const { risk, bullets } = parsed as { risk?: unknown; bullets?: unknown };
  if (typeof risk !== 'string' || !RISKS.includes(risk as Risk)) {
    throw new Error(`model reply for PR #${pr.number} has an invalid risk`);
  }
  if (!Array.isArray(bullets) || !bullets.every((b) => typeof b === 'string')) {
    throw new Error(`model reply for PR #${pr.number} has invalid bullets`);
  }

  return {
    id: crypto.randomUUID(),
    prNumber: pr.number,
    title: pr.title.trim(),
    risk: risk as Risk,
    bullets: bullets.map((b: string) => b.trim()).filter((b) => b !== '').slice(0, 5),
    generatedAt: new Date().toISOString(),
  };
}
