# skill-eval

Reusable helpers for Skill Creator runs on any skill in `.claude/skills/`: lay out an iteration, then grade
it in code (regex, vitest, comment parser, mutation testing) wherever a check can be written as code, and
leave only the semantic checks to an LLM judge.
No dependencies beyond Node 22.

## Case layout (inside a skill)

```
.claude/skills/<skill>/evals/<case>/
├── prompt.md        # settings block + the user's task (format read by `claude plugin eval`)
├── case.yaml        # schema_version, name, expected_outcome, scaffold_script
├── place-files.sh   # copies files/ into the run directory (for `claude plugin eval --scaffold`)
├── files/           # fixtures: the code to work on, without hint comments
├── graders/NN-*.md  # one statement per file (type: llm for the CLI)
└── checks.json      # optional: which graders are checked in code, and how
```

`checks.json`:

```json
{
  "testFile": "src/foo.test.ts",
  "checks": {
    "01-tests-pass": { "kind": "vitest" },
    "02-frozen-clock": { "kind": "regex", "all": ["vi\\.useFakeTimers\\("], "any": ["..."], "none": ["..."] },
    "07-comment-before-expect": { "kind": "comment-before-expect" }
  }
}
```

- `regex`: every `all` pattern matches, at least one `any` pattern matches, no `none` pattern matches
  (flags default to `m`).
- `vitest`: `vitest run <testFile>` in the run's `outputs/` exits 0.
- `comment-before-expect`: every `expect(...)` statement has a comment directly above it; a tight group of
  consecutive expects may share one comment, unless the check sets `"everyExpect": true`.
- `mutation`: `{ "mutants": [{ "label", "file", "find", "replace" }] }`. In a temporary copy of `outputs/`,
  each mutant replaces one literal text in the code under test (`find` must occur exactly once), and
  `vitest run <testFile>` must fail. Passes when the unmutated copy is green and every mutant is killed.
  Use it for "the tests cover X" graders (boundaries, error paths, what is sent to a dependency): it is
  deterministic and does not depend on how the test is written.
- Prefer, in order: `regex` / `comment-before-expect` for how the test is written, `mutation` for what it
  covers, `vitest` for whether it runs. Keep an LLM grader only for meaning that code cannot judge (for
  example, whether a comment states behaviour rather than restating the code).
- A grader that is not in `checks.json` is an LLM grader. Its verdict goes into `<run>/llm-grades.json`
  (`{ "<grader id>": { "passed": true, "evidence": "..." } }`), written by
  `judge.mjs`: Haiku by default, majority of 3 votes, and a vote counts only if its quote is in the file.

## Commands (from the repository root)

```bash
node scripts/skill-eval/prepare.mjs --skill <skill dir> --iteration <workspace>/iteration-1 \
  --node-modules "$PWD/evals/node_modules"            # [--configs with_skill,without_skill] [--runs 3] [--cases a,b]
node scripts/skill-eval/run.mjs --skill <skill dir> --iteration <workspace>/iteration-1   # [--model sonnet] [--parallel 3]
node scripts/skill-eval/judge.mjs --skill <skill dir> --iteration <workspace>/iteration-1 # [--model claude-haiku-4-5] [--votes 3]
node scripts/skill-eval/grade.mjs --skill <skill dir> --iteration <workspace>/iteration-1
node --test scripts/skill-eval/lib.test.mjs
```

`prepare.mjs` writes `eval_metadata.json` per case, and per run an `outputs/` with the fixtures and a linked
`node_modules`, plus `executor-prompt.md` (the with-skill prompt points at `<skill>/SKILL.md`, the baseline
forbids skills). `grade.mjs` writes `grading.json` per run (Skill Creator schema: `text`, `passed`,
`evidence`, plus `pending_llm_graders`) and `grades.tsv` for the iteration; feed the iteration to Skill
Creator's `aggregate_benchmark.py` and `generate_review.py`.

`run.mjs` starts one headless `claude -p` per run with no skills, user settings or MCP servers, and writes
`transcript.jsonl` and `timing.json`; finished runs are skipped. Do not use subagents of a session in this
repository for the baseline: an installed skill's description is in their skill list.

Keep the workspace outside the repository (for example the session scratchpad): runs write files, and inside
it they would load the project `CLAUDE.md`.
