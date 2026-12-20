#!/usr/bin/env node
// Grades every run of one iteration. Graders named in a case's checks.json are checked in code
// (regex, vitest, comment-before-expect, mutation); the rest are LLM graders whose verdicts are read from
// <run>/llm-grades.json ({ "<grader id>": { "passed": bool, "evidence": "..." } }) or left pending.
// Writes <run>/grading.json (Skill Creator schema: text, passed, evidence) and prints a table.
// Usage: node scripts/skill-eval/grade.mjs --skill <skill dir> --iteration <dir> [--vitest <bin>]
import { readFileSync, writeFileSync, existsSync, mkdtempSync, cpSync, symlinkSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { parseArgs, listCases, loadCase, listRunDirs, commentBeforeExpect, regexCheck, applyMutant } from './lib.mjs';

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
    const { total, missing } = commentBeforeExpect(source, check);
    if (total === 0) return { passed: false, evidence: 'no expect statements found' };
    return {
      passed: missing.length === 0,
      evidence: `${total - missing.length}/${total} expect statements have a comment above` +
        (missing.length ? `; missing at lines ${missing.join(', ')}` : ''),
    };
  }
  if (check.kind === 'vitest') {
    const res = vitest(outputs, testFile);
    return { passed: res.status === 0, evidence: `exit ${res.status}; ${res.summary}` };
  }
  if (check.kind === 'mutation') return runMutation(check, outputs, testFile);
  return { passed: false, evidence: `unknown check kind ${check.kind}` };
}

function vitest(cwd, testFile) {
  const bin = args.vitest ?? join(cwd, 'node_modules', '.bin', 'vitest');
  const res = spawnSync(bin, ['run', testFile, '--reporter=dot'], { cwd, encoding: 'utf8', timeout: 120_000 });
  const out = `${res.stdout}\n${res.stderr}`;
  const summary = (out.match(/Tests\s+[^\n]+/) ?? ['no Tests line'])[0].replace(/\x1b\[[0-9;]*m/g, '').trim();
  return { status: res.status, summary };
}

/**
 * Deterministic proof that the tests catch a behaviour: break the code under test in a copy of the
 * run's outputs, one mutant at a time, and require the test file to fail (the mutant is "killed").
 * Passes only when the unmutated copy is green and every mutant is killed.
 */
function runMutation(check, outputs, testFile) {
  const work = mkdtempSync(join(tmpdir(), 'skill-eval-mut-'));
  try {
    cpSync(outputs, work, { recursive: true, filter: (src) => !src.startsWith(join(outputs, 'node_modules')) });
    if (existsSync(join(outputs, 'node_modules'))) symlinkSync(realpathSync(join(outputs, 'node_modules')), join(work, 'node_modules'));
    const base = vitest(work, testFile);
    if (base.status !== 0) return { passed: false, evidence: `unmutated tests fail (exit ${base.status}), mutants not run` };
    const survived = [];
    const invalid = [];
    for (const [i, m] of check.mutants.entries()) {
      const label = m.label ?? `mutant ${i + 1}`;
      const path = join(work, m.file);
      const original = readFileSync(path, 'utf8');
      const applied = applyMutant(original, m);
      if (!applied.ok) {
        invalid.push(`${label}: ${applied.reason}`);
        continue;
      }
      writeFileSync(path, applied.text);
      const res = vitest(work, testFile);
      writeFileSync(path, original);
      if (res.status === 0) survived.push(label);
    }
    const total = check.mutants.length;
    const killed = total - survived.length - invalid.length;
    const parts = [`killed ${killed}/${total}`];
    if (survived.length) parts.push(`survived: ${survived.join('; ')}`);
    if (invalid.length) parts.push(`invalid: ${invalid.join('; ')}`);
    return { passed: killed === total, evidence: parts.join('; ') };
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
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
