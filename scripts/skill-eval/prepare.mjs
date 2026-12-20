#!/usr/bin/env node
// Lays out one Skill Creator iteration for a skill's case folders:
//   <iteration>/<case>/eval_metadata.json
//   <iteration>/<case>/<config>/[run-N/]outputs/   (input files copied, node_modules linked)
//   <iteration>/<case>/<config>/[run-N/]executor-prompt.md
// Usage: node scripts/skill-eval/prepare.mjs --skill <skill dir> --iteration <dir>
//          [--configs with_skill,without_skill] [--runs 1] [--cases a,b] [--node-modules <dir>]
import { mkdirSync, writeFileSync, cpSync, existsSync, symlinkSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs, listCases, loadCase } from './lib.mjs';

const args = parseArgs(process.argv.slice(2), {
  skill: 'value',
  iteration: 'value',
  configs: 'value',
  runs: 'value',
  cases: 'value',
  'node-modules': 'value',
});
if (!args.skill || !args.iteration) {
  console.error('usage: prepare.mjs --skill <dir> --iteration <dir> [--configs a,b] [--runs N] [--cases a,b] [--node-modules <dir>]');
  process.exit(2);
}
const skillDir = resolve(args.skill);
const evalsDir = join(skillDir, 'evals');
const iteration = resolve(args.iteration);
const configs = (args.configs ?? 'with_skill,without_skill').split(',');
const runs = Number(args.runs ?? 1);
const nodeModules = args['node-modules'] ? resolve(args['node-modules']) : null;

function executorPrompt(c, config, outputs) {
  const rules = [
    `Work only inside ${outputs}. It is your project root: the input files are already there.`,
    'Do not read, list or change anything outside it, and do not open any .claude/ folder.',
    config === 'with_skill'
      ? `Before you start, read ${join(skillDir, 'SKILL.md')} and follow it. Do not invoke any other skill.`
      : 'Do not invoke any skill (no Skill tool calls) and do not read any SKILL.md file.',
    'Do not install packages: node_modules is already linked. Do not commit or use git.',
    'Finish with a short report: files written, the test command you ran and its result.',
  ];
  return `${rules.map((r) => `- ${r}`).join('\n')}\n\nTask:\n${c.prompt}\n`;
}

const only = args.cases?.split(',');
for (const name of listCases(evalsDir).filter((n) => !only || only.includes(n))) {
  const c = loadCase(evalsDir, name);
  const caseOut = join(iteration, name);
  mkdirSync(caseOut, { recursive: true });
  writeFileSync(
    join(caseOut, 'eval_metadata.json'),
    JSON.stringify({ eval_name: name, prompt: c.prompt, assertions: c.graders.map((g) => g.text) }, null, 2) + '\n',
  );
  for (const config of configs) {
    for (let r = 1; r <= runs; r++) {
      const runDir = runs === 1 ? join(caseOut, config) : join(caseOut, config, `run-${r}`);
      const outputs = join(runDir, 'outputs');
      mkdirSync(outputs, { recursive: true });
      if (existsSync(join(c.dir, 'files'))) cpSync(join(c.dir, 'files'), outputs, { recursive: true });
      if (nodeModules && !existsSync(join(outputs, 'node_modules'))) symlinkSync(nodeModules, join(outputs, 'node_modules'));
      writeFileSync(join(runDir, 'executor-prompt.md'), executorPrompt(c, config, outputs));
      console.log(runDir);
    }
  }
}
