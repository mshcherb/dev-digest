#!/usr/bin/env node
// Grades every run of one iteration. Graders named in a case's checks.json are checked in code
// (regex, vitest, comment-before-expect); the rest are LLM graders whose verdicts are read from
// <run>/llm-grades.json ({ "<grader id>": { "passed": bool, "evidence": "..." } }) or left pending.
// Writes <run>/grading.json (Skill Creator schema: text, passed, evidence) and prints a table.
// Usage: node scripts/skill-eval/grade.mjs --skill <skill dir> --iteration <dir> [--vitest <bin>]
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { parseArgs, listCases, loadCase, listRunDirs, commentBeforeExpect, regexCheck } from './lib.mjs';

const args = parseArgs(process.argv.slice(2), { skill: 'value', iteration: 'value', vitest: 'value' });
if (!args.skill || !args.iteration) {
  console.error('usage: grade.mjs --skill <dir> --iteration <dir> [--vitest <bin>]');
  process.exit(2);
}
const evalsDir = join(resolve(args.skill), 'evals');
const iteration = resolve(args.iteration);

function runCheck(check, outputs, testFile) {
  const path = join(outputs, testFile);
  if (!existsSync(path)) return { passed: false, evidence: `${testFile} not found` };
  const source = readFileSync(path, 'utf8');
  if (check.kind === 'regex') {
    const failed = regexCheck(source, check);
    return { passed: failed.length === 0, evidence: failed.length ? failed.join('; ') : 'all patterns satisfied' };
  }
  if (check.kind === 'comment-before-expect') {
    const { total, missing } = commentBeforeExpect(source);
    if (total === 0) return { passed: false, evidence: 'no expect statements found' };
    return {
      passed: missing.length === 0,
      evidence: `${total - missing.length}/${total} expect statements have a comment above` +
        (missing.length ? `; missing at lines ${missing.join(', ')}` : ''),
    };
  }
  if (check.kind === 'vitest') {
    const bin = args.vitest ?? join(outputs, 'node_modules', '.bin', 'vitest');
    const res = spawnSync(bin, ['run', testFile, '--reporter=dot'], { cwd: outputs, encoding: 'utf8', timeout: 120_000 });
    const out = `${res.stdout}\n${res.stderr}`;
    const summary = (out.match(/Tests\s+[^\n]+/) ?? ['no Tests line'])[0].replace(/\x1b\[[0-9;]*m/g, '').trim();
    return { passed: res.status === 0, evidence: `exit ${res.status}; ${summary}` };
  }
  return { passed: false, evidence: `unknown check kind ${check.kind}` };
}

const rows = [];
for (const name of listCases(evalsDir)) {
  const c = loadCase(evalsDir, name);
  const caseOut = join(iteration, name);
  if (!existsSync(caseOut)) continue;
  for (const run of listRunDirs(caseOut)) {
    const outputs = join(run.dir, 'outputs');
    const llmPath = join(run.dir, 'llm-grades.json');
    const llm = existsSync(llmPath) ? JSON.parse(readFileSync(llmPath, 'utf8')) : {};
    const expectations = [];
    const pending = [];
    for (const g of c.graders) {
      const check = c.checks.checks?.[g.id];
      let verdict;
      if (check) verdict = { ...runCheck(check, outputs, c.checks.testFile), method: `code:${check.kind}` };
      else if (llm[g.id]) verdict = { ...llm[g.id], method: 'llm' };
      else {
        pending.push(g.id);
        continue;
      }
      expectations.push({ text: g.text, passed: verdict.passed, evidence: `[${verdict.method}] ${verdict.evidence}`, grader: g.id });
      rows.push({ case: name, config: run.config, run: run.dir, grader: g.id, method: verdict.method, passed: verdict.passed });
    }
    const passed = expectations.filter((e) => e.passed).length;
    writeFileSync(
      join(run.dir, 'grading.json'),
      JSON.stringify(
        {
          expectations,
          summary: { passed, failed: expectations.length - passed, total: expectations.length, pass_rate: expectations.length ? +(passed / expectations.length).toFixed(2) : 0 },
          pending_llm_graders: pending,
        },
        null,
        2,
      ) + '\n',
    );
    console.log(`${name}\t${run.config}\t${passed}/${expectations.length}${pending.length ? `\tpending: ${pending.join(',')}` : ''}`);
  }
}
writeFileSync(join(iteration, 'grades.tsv'), ['case\tconfig\trun\tgrader\tmethod\tpassed', ...rows.map((r) => Object.values(r).join('\t'))].join('\n') + '\n');
