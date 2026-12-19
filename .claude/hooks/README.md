# Project hooks

Command hooks for Claude Code, wired in `.claude/settings.json`. Tests: `node --test .claude/hooks/*.test.mjs`.

| Hook | Guards |
|---|---|
| `agent-guard.mjs` | what each project agent may write and run (see the comment at the top of the file) |
| `push-test-gate.mjs` | no `git push` while unit tests are red |

## push-test-gate

Before a Bash command that contains `git push`, the hook runs the unit tests of the packages changed since the branch
left `main` (committed or not) and denies the call if one of them is not green. The answer names only the suites, for
example `client-unit (failed)`. When all are green it stays silent, so the normal permission prompt still applies.

- **Suites** are constants in the file and follow the CI path filters: `server-unit` (no `*.it.test.ts`), `client-unit`,
  `reviewer-core-unit`, `mcp-server-unit`, `evals-unit` (no model calls), `hooks-unit`. A change outside these packages
  runs nothing. If the fork point from `main` cannot be found, all suites run. All of them together took about 32 s on 2026-12-17.
- **Safety**: no text from the command, a file or the diff is executed or printed. Suites inherit only
  `PATH`; they get an empty `HOME`, a `DATABASE_URL` that cannot be reached and no `server/.env` through dotenv. Their
  output is dropped.
- **Fails closed**: a missing `node_modules`, a timeout (120 s per suite, 220 s in total), broken hook input or a crash
  denies the push (`onFailure: "block"` covers a killed hook).
- It is a mechanical check. It does not replace `/pr-self-review`, whose gate runs on the same command.

### Forms it recognises

`git push`, `cd x && git push`, `git -C x push` and other global options, `VAR=1 git push`, `env … git push`, `sudo`,
`timeout`, `time`, `command` and similar wrappers, redirections, subshells, `$(git push)`, `bash -c "git push"`,
`bash <<EOF`, `eval`. A substitution inside an argument (`git -C $(…) push`, backticks, `${…}`) is one word of unknown value.
Text with a quote or substitution whose end is not found counts as a push if it mentions `git` and then `push`.

### What it does not catch

- A push hidden in a script, an npm script, a git alias, a variable (`g=git; $g push`), the output of a substitution
  (`$(which git) push`), another program, or a tool other than Bash. Pushes typed by the user in their own terminal are not hooked at all.
- In a heredoc fed to a shell: a push whose quotes or substitution span several lines (`git -C "$(a`, then `b)" push`).
  Heredoc lines are read one by one; only lines continued with a backslash are joined.
- `gh pr create`, which can push the branch itself.
- Integration tests, e2e, type checks and lint: CI runs them.
- Tests judge the working tree of this checkout, not the pushed commits. An uncommitted fix can hide a red commit, and
  a push from another worktree or repository is judged by this checkout.
- A test is code of the branch and runs with your user rights, as with `pnpm test`: it can still open `.env` or any
  other file you can read. The short environment only prevents accidental use of real keys.

The opposite mistake is cheap: a line that starts with `git push` inside a heredoc counts as a push and costs one test run.

### Turning it off

Remove the `push-test-gate` entry from `hooks.PreToolUse` in `.claude/settings.json`. This is the user's decision;
Claude must not do it to get a push through.

### Caught case

None yet in real work. Add the first real one here: date, what the agent tried to do, which suite stopped it.

Demonstration, not a real case (2026-12-17): in a scratch clone with a local bare remote, `countBlockers` in `reviewer-core`
was broken on purpose. Headless Claude Code was asked to run `git push origin HEAD`; the hook denied it with
`reviewer-core-unit (failed)` and the remote stayed empty. With the code restored the same command pushed the branch.
