// Builds the `RunTrace` document of an ingested CI run (AC-43). CI ships no prompt data back, so the prompt
// sections are empty; the configuration, the stats and the log carry what is known.
import { RunTrace } from '@devdigest/shared';
import type { AcceptedRun } from '../application/ports.js';
import { cleanDeep } from '../domain/text-clean.js';
import { DIGEST_MATCHED_MSG, DIGEST_UNAVAILABLE_MSG, severityCountsMsg } from '../domain/ci-trace-log.js';

export function buildCiTrace(record: AcceptedRun): RunTrace {
  const { artifact, installation, digest, prNumber, run } = record;
  const log = [
    `Result read from GitHub Actions run ${run.id} (attempt ${run.attempt}) of ${installation.repo}`,
    'Checked: repository, head repository, event, workflow path, commit SHA, run id, attempt, agent slug',
    digest === 'matched' ? DIGEST_MATCHED_MSG : DIGEST_UNAVAILABLE_MSG,
    `Runner ${artifact.runner_version} reported ${artifact.findings_count} finding(s)`,
    severityCountsMsg(artifact),
  ];
  const trace = {
    config: {
      agent: artifact.agent ?? installation.agentSlug,
      version: artifact.agent_version === null ? null : String(artifact.agent_version),
      provider: artifact.provider,
      model: artifact.model ?? '',
      pr: prNumber,
      source: 'ci' as const,
      skills: null,
      ...(artifact.commit_sha === null ? {} : { commit_sha: artifact.commit_sha }),
      ...(artifact.dependencies === null ? {} : { dependencies: artifact.dependencies }),
    },
    stats: {
      duration_ms: artifact.duration_ms ?? 0,
      tokens_in: artifact.tokens_in ?? 0,
      tokens_out: artifact.tokens_out ?? 0,
      cost_usd: artifact.cost_usd,
      findings: artifact.findings_count,
      grounding: 'n/a (CI)',
    },
    prompt_assembly: { system: '', user: '' },
    tool_calls: [],
    raw_output: '',
    memory_pulled: [],
    specs_read: [],
    log: log.map((msg) => ({ t: '00.00', kind: 'info' as const, msg })),
  };
  return RunTrace.parse(cleanDeep(trace));
}
