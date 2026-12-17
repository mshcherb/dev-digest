#!/usr/bin/env node
// PreToolUse gate (wired in .claude/settings.json, matcher "Bash"): no `git push` while unit tests are red.
// Reads the hook payload on stdin. For a push it runs the fixed unit suites of the packages changed on the
// branch and answers `deny` with the names of the suites that failed. Any other command passes at once.
// - Commands are constants below. Nothing from the payload, the diff or a file is executed or printed.
// - Suites get a minimal environment, an empty HOME and an unreachable database; their output is dropped.
// - Whatever goes wrong (suite missing, timeout, internal error) is a deny, never a silent pass.
// It does not review code: that is pr-self-review. What it cannot see is listed in README.md next to it.
import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const VITEST = 'node_modules/vitest/vitest.mjs';
const SUITE_MS = 120_000;
/** With up to 80 s of git calls this stays within the 300 s hook timeout of settings.json, so the gate answers before it is killed. */
const TOTAL_MS = 220_000;

/** Same cross-package triggers as the CI path filters. All arguments go to `node`. */
export const SUITES = [
  { name: 'server-unit', cwd: 'server', when: /^(server|reviewer-core)\//, args: [VITEST, 'run', '--exclude', '**/*.it.test.ts'] },
  { name: 'client-unit', cwd: 'client', when: /^(client\/|server\/test\/fixtures\/latest-review-cases\.ts$)/, args: [VITEST, 'run'] },
  { name: 'reviewer-core-unit', cwd: 'reviewer-core', when: /^(reviewer-core|server\/src\/vendor\/shared)\//, args: [VITEST, 'run'] },
  { name: 'mcp-server-unit', cwd: 'mcp-server', when: /^mcp-server\//, args: [VITEST, 'run'] },
  { name: 'evals-unit', cwd: 'evals', when: /^evals\//, args: [VITEST, 'run', 'src'] },
  { name: 'hooks-unit', cwd: '.', when: /^\.claude\/hooks\//, args: ['--test', '.claude/hooks/agent-guard.test.mjs', '.claude/hooks/push-test-gate.test.mjs'] },
];

// --- Is it a push? ----------------------------------------------------------

const KEYWORDS = new Set(['if', 'then', 'else', 'elif', 'do', 'while', 'until', '!', '{']);
const WRAPPERS = new Set(['env', 'time', 'command', 'exec', 'sudo', 'nohup', 'nice', 'timeout', 'setsid', 'stdbuf', 'xargs']);
const SHELLS = new Set(['sh', 'bash', 'zsh', 'dash', 'eval']);
const GIT_VALUE_OPTIONS = new Set(['-C', '-c', '--git-dir', '--work-tree', '--namespace', '--config-env', '--attr-source']);
const base = (word) => word.slice(word.lastIndexOf('/') + 1);

const PUSH = ['git', 'push'];
/** Stands in a word for the unknown output of a substitution. */
const UNKNOWN = '$_';
const MAX_NESTING = 100;

/**
 * Split a command line into simple commands (arrays of unquoted words), appended to `commands`. Commands of
 * substitutions and heredoc lines are split out as commands of their own. One pass: a substitution is parsed by
 * the same code as the text around it, and that parse finds its end. If a construct has no end, the rest of the
 * text is hidden, so if the text could be a push it is reported as one.
 */
export function simpleCommands(text, commands = []) {
  let i = 0;
  let nesting = 0;
  let heredocs = []; // { delimiter, tabs, quoted } whose bodies start after the next newline
  let checked = false;
  const suspect = () => {
    if (checked) return;
    checked = true;
    const from = text.search(/\bgit\b/);
    if (from !== -1 && /\bpush\b/.test(text.slice(from))) commands.push(PUSH);
  };
  const unclosed = () => { suspect(); i = text.length; };
  /** Move `i` to the next `end` that has no backslash before it. */
  const skipTo = (end) => {
    while (i < text.length && text[i] !== end) i += text[i] === '\\' ? 2 : 1;
    if (i >= text.length) unclosed();
  };
  const atExpansion = () => text[i] === '`' || (text[i] === '$' && (text[i + 1] === '(' || text[i + 1] === '{'));

  /** Read the backticks, `$(…)`, `$((…))` or `${…}` at `i`; leaves `i` on its last character and returns the text for the word. */
  function expansion(quoted) {
    const start = i;
    if (text[i] === '`') {
      i++;
      skipTo('`');
      simpleCommands(text.slice(start + 1, i).replace(quoted ? /\\([`\\$"])/g : /\\([`\\$])/g, '$1'), commands);
      return UNKNOWN;
    }
    if (++nesting > MAX_NESTING) { commands.push(PUSH); i = text.length; return UNKNOWN; } // nobody writes this by hand
    const braces = text[i + 1] === '{';
    const arithmetic = text.startsWith('$((', i);
    i += arithmetic ? 3 : 2;
    if (braces) literal('}', quoted);
    else {
      const outer = heredocs;
      heredocs = [];
      list(true, arithmetic);
      for (const heredoc of heredocs) outer.push(heredoc);
      heredocs = outer;
      if (arithmetic && text[++i] !== ')') unclosed(); // `$((a); b)` is a subshell, not arithmetic
    }
    nesting--;
    return braces ? text.slice(start, i + 1) : UNKNOWN;
  }

  /** Read text up to `end` (`"` or `}`), where only expansions and nested quotes are special; leaves `i` on `end`. */
  function literal(end, quoted) {
    let raw = '';
    for (; i < text.length && text[i] !== end; i++) {
      if (text[i] === '\\' && i + 1 < text.length) { if (text[++i] !== '\n') raw += text[i]; }
      else if (atExpansion()) raw += expansion(quoted);
      else if (end === '}' && text[i] === '"') { i++; literal('"', true); }
      else if (end === '}' && text[i] === "'") {
        if (quoted) suspect(); // a quote or a plain character, depending on the operator
        else { i++; while (i < text.length && text[i] !== "'") i++; }
      } else raw += text[i];
    }
    if (i >= text.length) unclosed();
    return raw;
  }

  /**
   * Read the body that starts after the newline at `i`; leaves `i` on the newline after the delimiter. Each line is
   * parsed alone. Continued lines are also parsed joined: by the heredoc itself if the delimiter is unquoted, else by
   * the shell that may read the body as a script.
   */
  function heredocBody({ delimiter, tabs, quoted }) {
    let joined = '';
    let continued = false; // joined by the heredoc itself, so the next line cannot be the delimiter
    while (i < text.length) {
      const end = text.indexOf('\n', i + 1);
      let line = text.slice(i + 1, end === -1 ? undefined : end);
      i = end === -1 ? text.length : end;
      if (tabs && !continued) line = line.replace(/^\t+/, '');
      if (!continued && line === delimiter) break;
      simpleCommands(line, commands);
      let slashes = 0;
      while (line[line.length - 1 - slashes] === '\\') slashes++;
      continued = !quoted && slashes % 2 === 1;
      const drop = slashes % 2 === 1 ? 1 : !quoted && slashes % 4 === 2 ? 2 : 0; // unquoted: `\\\\` reaches the script as `\\`
      if (drop) joined += line.slice(0, -drop);
      else if (joined) { simpleCommands(joined + line, commands); joined = ''; }
    }
    if (joined) simpleCommands(joined, commands);
  }

  /** Read commands to the end of the text or, in a substitution, to the `)` that closes it. */
  function list(substitution, arithmetic) {
    const open = []; // '(' and 'case': a `)` directly inside `case` ends a pattern
    let words = [];
    let word = null;
    let redirect = null; // the next word is a redirection target or a heredoc delimiter, not an argument
    let redirectEnd = 0;
    let separator = '';
    const endWord = () => {
      if (word === null) return;
      if (redirect === null) words.push(word);
      else if (redirect.startsWith('<<')) heredocs.push({ delimiter: word, tabs: redirect === '<<-', quoted: /['"\\]/.test(text.slice(redirectEnd, i)) });
      redirect = null;
      word = null;
    };
    const endCommand = () => {
      endWord();
      redirect = null;
      // Seeing `case` where there is none is safe: the substitution then has no end. `a|esac)` is a pattern.
      if (words.some((w, k) => w === 'case' && (words[k + 2] === 'in' ? words[k + 3] !== 'esac' : words.length === k + 2))) open.push('case');
      else if (words[0] === 'esac' && open.at(-1) === 'case' && separator !== '|') open.pop();
      separator = text[i];
      if (words.length) commands.push(words);
      words = [];
    };
    for (; i < text.length; i++) {
      const c = text[i];
      if (c === '\\') {
        if (text[i + 1] !== '\n') word = (word ?? '') + (text[i + 1] ?? '');
        i++;
      } else if (c === '#' && word === null) {
        const end = text.indexOf('\n', i);
        i = end === -1 ? text.length : end - 1;
      } else if (c === "'") {
        const end = text.indexOf("'", i + 1);
        if (end === -1) { unclosed(); break; }
        word = (word ?? '') + text.slice(i + 1, end);
        i = end;
      } else if (c === '$' && text[i + 1] === "'") {
        const from = (i += 2);
        skipTo("'");
        word = (word ?? '') + text.slice(from, i);
      } else if (c === '"') {
        i++;
        word = (word ?? '') + literal('"', true);
      } else if (atExpansion()) word = (word ?? '') + expansion(false);
      else if ((c === '<' || c === '>') && !arithmetic) {
        if (/^\d+$/.test(word ?? '')) word = null; // `2>`: a file descriptor, not an argument
        endWord();
        const op = /^(?:<<<|<<-?|<&|<>|<|>>|>&|>\||>)/.exec(text.slice(i, i + 3))[0];
        i += op.length - 1;
        redirectEnd = i + 1;
        if (op !== '<<<') redirect = op; // a here-string stays an argument: `bash <<< "git push"`
      } else if (c === '\n' && (endCommand(), heredocs.length)) {
        heredocs.forEach(heredocBody);
        heredocs = [];
      } else if (/[;&|()\n]/.test(c)) {
        endCommand();
        if (c === '(') open.push('(');
        else if (c === ')' && open.at(-1) === '(') open.pop();
        else if (c === ')' && substitution && !open.length) return;
      } else if (/\s/.test(c)) endWord();
      else word = (word ?? '') + c;
    }
    endCommand();
    if (substitution) unclosed();
  }

  list(false, false);
  return commands;
}

function gitPushes(words) {
  for (let i = 0; i < words.length; i++) {
    if (GIT_VALUE_OPTIONS.has(words[i])) i++;
    else if (!/^[-$]/.test(words[i])) return words[i] === 'push'; // `$(…)` or `$x` may be options or nothing: look further
  }
  return false;
}

export function isPush(command, depth = 0) {
  if (depth > 5) return true; // nested deeper than anyone writes by hand: treat as a push
  return simpleCommands(command).some((all) => {
    let i = 0;
    while (i < all.length && (KEYWORDS.has(all[i]) || /^\w+=/.test(all[i]))) i++;
    const words = all.slice(i);
    if (!words.length) return false;
    const name = base(words[0]);
    if (name === 'git') return gitPushes(words.slice(1));
    const inner = WRAPPERS.has(name) ? words.findIndex((w, k) => k > 0 && (base(w) === 'git' || SHELLS.has(base(w)))) : -1;
    if (inner > 0) return isPush(words.slice(inner).map(quote).join(' '), depth + 1);
    if (SHELLS.has(name)) return words.slice(1).some((w) => isPush(w, depth + 1)) || (name === 'eval' && isPush(words.slice(1).join(' '), depth + 1));
    return false;
  });
}
const quote = (w) => `'${w.replaceAll("'", `'\\''`)}'`;

// --- Which suites? ----------------------------------------------------------

const git = (root, ...args) =>
  execFileSync('git', ['-C', root, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 10_000, maxBuffer: 64 * 1024 * 1024 });

/** Files changed since the branch left main, committed or not. null = unknown, then every suite runs. */
export function changedFiles(root) {
  for (const ref of ['refs/remotes/origin/main', 'refs/heads/main']) {
    try {
      const fork = git(root, 'merge-base', 'HEAD', ref).trim();
      // HEAD already in local main: that ref cannot tell what the remote lacks.
      if (ref === 'refs/heads/main' && fork === git(root, 'rev-parse', 'HEAD').trim()) return null;
      const tracked = git(root, 'diff', '--name-only', '--no-renames', '--no-ext-diff', '-z', fork);
      const untracked = git(root, 'ls-files', '--others', '--exclude-standard', '-z');
      return (tracked + untracked).split('\0').filter(Boolean);
    } catch { /* no such ref, or not a repository */ }
  }
  return null;
}

export const suitesFor = (files) => SUITES.filter((s) => files === null || files.some((f) => s.when.test(f)));

// --- Run them ---------------------------------------------------------------

/** 'ok' or a fixed word for what went wrong. Suite output is never read. */
export function runSuite(root, suite, home, ms) {
  return new Promise((done) => {
    const child = spawn(process.execPath, suite.args, {
      cwd: join(root, suite.cwd),
      env: {
        PATH: [dirname(process.execPath), process.env.PATH].filter(Boolean).join(delimiter),
        HOME: home,
        CI: '1',
        DOTENV_CONFIG_PATH: join(home, 'none.env'), // server/src/platform/config.ts loads server/.env otherwise
        DATABASE_URL: 'postgres://none:none@127.0.0.1:1/none',
      },
      stdio: 'ignore',
      detached: true, // own process group, so a timeout also stops the test workers
    });
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      try { process.kill(-child.pid, 'SIGKILL'); } catch { child.kill('SIGKILL'); }
    }, ms);
    const finish = (result) => { clearTimeout(timer); done(result); };
    child.on('error', () => finish('could not start'));
    child.on('exit', (code) => finish(timedOut ? 'timed out' : code === 0 ? 'ok' : 'failed'));
  });
}

export async function redSuites(root, suites, { suiteMs = SUITE_MS, totalMs = TOTAL_MS } = {}) {
  const deadline = Date.now() + totalMs;
  const home = mkdtempSync(join(tmpdir(), 'push-test-gate-'));
  const red = [];
  try {
    for (const suite of suites) {
      const left = Math.min(suiteMs, deadline - Date.now());
      const result = left > 0 ? await runSuite(root, suite, home, left) : 'timed out';
      if (result !== 'ok') red.push(`${suite.name} (${result})`);
    }
  } finally {
    try { rmSync(home, { recursive: true, force: true }); } catch { /* a leftover temp folder is harmless */ }
  }
  return red;
}

// --- Hook -------------------------------------------------------------------

const deny = (reason) =>
  console.log(JSON.stringify({
    hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: `push-test-gate: push denied, ${reason}.` },
  }));

async function main() {
  try {
    const input = JSON.parse(readFileSync(0, 'utf8'));
    const command = input.tool_input?.command;
    if (input.tool_name !== 'Bash' || typeof command !== 'string' || !isPush(command)) return;
    const red = await redSuites(ROOT, suitesFor(changedFiles(ROOT)));
    if (red.length) deny(`unit tests are not green: ${red.join(', ')}. Run that package's unit tests, fix them, then push again`);
  } catch {
    deny('the gate itself failed, so the tests are not proven green');
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
