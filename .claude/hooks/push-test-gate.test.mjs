// node --test .claude/hooks/push-test-gate.test.mjs
// No real push and no real suite: the hook is copied into a temporary repository whose "vitest" is a stub.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { isPush, redSuites, SUITES, suitesFor } from './push-test-gate.mjs';

const HOOK = join(dirname(fileURLToPath(import.meta.url)), 'push-test-gate.mjs');
const temp = [];
after(() => temp.forEach((d) => rmSync(d, { recursive: true, force: true })));

describe('isPush', () => {
  for (const c of [
    'git push', 'git push origin HEAD', 'git push --dry-run 2>&1 | tail -3', '/usr/bin/git push',
    'git -C ../repo push', 'git -C "/a b" -c user.name=x push', 'git --git-dir=/a/.git push', 'git --no-pager push',
    'cd x && git push', 'cd x;git push', 'git status\ngit push', '(cd x; git push)', 'git commit -m "a" && git push',
    'env A=b git push', 'env -u FOO git -C x push', 'GIT_TRACE=1 git push', 'command git push', 'timeout 60 git push', 'sudo -u me git push',
    'if git push; then echo ok; fi', '! git push', "bash -c 'cd x && git push'", 'env A=1 bash -lc "git push"', 'eval "git push"', 'eval git push',
    'echo "$(git push)"', 'x=$(git push)', 'x=`git push`', 'git "push"', 'git \\\n  push',
    'git push>/dev/null', 'git push 2>&1', '>/tmp/log git push', '2>/dev/null git push', 'git push &>/tmp/log', 'time -p git push',
    "# don't force\ngit push origin HEAD", "git commit -F - <<'EOF'\ndon't\nEOF\ngit push", 'cat <<-EOF\n\tit\'s\n\tEOF\ngit push',
    'bash <<EOF\ncd x\ngit push\nEOF', 'bash <<< "git push"', 'cat <(git push)',
    'out="$(cd "$DIR" && git push 2>&1)"; echo "$out"', 'echo "$(cd $(pwd) && git push)"', 'x="$(a "$(b "c")" && git push)"', 'echo "`git push`"',
    'echo "$(cat <<\'EOF\'\ndon\'t\nEOF\n)" && git push', "echo 'open\ngit push", 'echo "open\ngit push',
  ]) test(`push: ${JSON.stringify(c)}`, () => assert.equal(isPush(c), true));

  for (const c of [
    '', 'git status', 'git stash push', 'git -C push status', 'git log --grep push', 'echo "git push"', "echo 'run git push'",
    'git commit -m "explain git push"', 'grep -rn "git push" docs', 'npm run push', 'git config alias.p push', 'env FOO=bar node x.mjs',
    '# git push', "ls # don't git push\nls", "cat <<'EOF'\nrun git push, now\nEOF", 'echo a > push',
    'git commit -m "$(cat <<\'EOF\'\nfeat: gate git push (tests)\n\nRuns before every git push.\nEOF\n)"', 'echo "$(git log "$x") push"', "echo 'open",
  ]) test(`not a push: ${JSON.stringify(c)}`, () => assert.equal(isPush(c), false));
});

describe('isPush: substitutions', () => {
  const groups = {
    'an unquoted substitution is one word of the command around it': [
      'git -C $(git rev-parse --show-toplevel) push', 'git -C `git rev-parse --show-toplevel` push', 'git -c user.name=$(whoami) push',
      'git -C $(dirname $(pwd))/x push', 'git $(echo --no-pager) push', 'git -C ${DIR:-$(pwd)} push', 'bash -c "git -C $(pwd) push"',
      'sudo git -C $(pwd) push', 'git -C $((1 << 2)) push', 'git -C "$(cat <<EOF\n/a\nEOF\n)" push', 'git -C $(a\nb) push',
    ],
    'a push inside a substitution': [
      'echo $(git push)', 'echo $(cd x && git push)', 'echo `cd x; git push`', 'echo `echo \\`git push\\``', 'echo ${x:-$(git push)}', 'echo "${x:-$(git push)}"',
    ],
    'a ")" that does not end the substitution': [
      'echo "$(a # 1) first\ngit push)"', 'echo $(a # it\'s 1) first\ngit push)', 'echo "$(cat <<EOF\n1) first\nEOF\ngit push)"',
      'echo "$(cat <<\'EOF\'\n1) "don\'t\nEOF\ncd x && git push)"', 'echo "$(case $x in a) ls;; esac; git push)"', 'echo "$(case $x in (a) ls;; b|c) ls;; esac; git push)"',
      'echo "$(case $x in a) git push;; esac)"', 'echo "$(case $x in a|esac) ls;; esac; git push)"', 'echo "$(case $x\nin a) ls;; esac; git push)"',
      'echo "$(for f in a; do case $f in a) ls;; esac; done; git push)"', 'echo "$(echo ${x%)}; git push)"', "echo \"$(echo $'\\')'; git push)\"",
      'echo "$(case $x in a) ls;; esac)" && git push', 'echo "$((1 << 2))" && git push',
    ],
    'an end that cannot be found (not valid bash)': [
      'echo $(a; "git" push', 'echo `a; echo git push', 'echo "$(case $x in a) ls; echo git push)"', 'echo ${x git push', 'echo "$(cat <<EOF\necho git push)"',
    ],
  };
  for (const [name, commands] of Object.entries(groups))
    for (const c of commands) test(`${name}: ${JSON.stringify(c)}`, () => assert.equal(isPush(c), true));

  for (const c of [
    'git -C $(pwd) status', 'git -C `pwd` log --grep push', 'git commit -m "$(date): explain git push"', 'echo $(date) "git push"', 'echo ${x:-git push}',
    'echo "$(case $x in a) ls;; esac) git push"', 'echo "$(a # 1) first\n) git push"', 'echo "$((1 << 2)) git push"', "echo $'don\\'t git push'",
    'git commit -m "$(cat <<\'EOF\'\nfix: 1) the git push gate, just in case (a)\n\nDon\'t end at $(x) or `y`: a later push was hidden.\nEOF\n)" && git status',
  ]) test(`not a push: ${JSON.stringify(c)}`, () => assert.equal(isPush(c), false));
});

describe('isPush: a backslash at the end of a line continues it', () => {
  for (const c of [
    'bash -c "git \\\n  push"', 'bash -c "git pu\\\nsh"', 'bash -c "git \\\\\n push"', "bash -c 'git \\\n push'", 'echo "$(git \\\n push)"', 'echo "`git \\\n push`"',
    'bash <<EOF\ngit \\\n push\nEOF', "bash <<'EOF'\ngit \\\n push\nEOF", 'bash <<-EOF\n\tgit \\\n\tpush\n\tEOF', 'bash <<EOF\ngit \\\n -C x \\\n push\nEOF',
    'bash <<EOF\ngit \\\\\n push\nEOF', 'cat <<EOF\na \\\nEOF\n"\nEOF\ngit push; echo "', "cat <<'EOF'\na \\\nEOF\ngit push", "bash <<'EOF'\n# a \\\ngit push\nEOF",
    '# a \\\ngit push', 'bash <<EOF\ngit \\\n push',
  ]) test(`push: ${JSON.stringify(c)}`, () => assert.equal(isPush(c), true));
  for (const c of [
    'git commit -m "explain git \\\npush"', 'bash -c "git \\\n status" push', "cat <<'EOF'\nrun git \\\npush now\nEOF", 'bash <<EOF\ngit \\\\\\\\\n push\nEOF',
  ]) test(`not a push: ${JSON.stringify(c)}`, () => assert.equal(isPush(c), false));
});

describe('isPush: a command of about 200 KB takes linear time', () => {
  const fill = (unit) => unit.repeat(Math.ceil(200_000 / unit.length));
  for (const [c, expected] of [
    [`echo "${fill('$(a) ')}"`, false], [`echo ${fill('$(a) ')}`, false], [`echo ${fill('`a` ')}`, false], [`echo "$(${fill('a;')})"`, false],
    [`echo \`${fill('a;')}\``, false], [`echo '${fill('git ')}`, false], [`cat ${fill('<<E $(a) ')}\n${fill('b\n')}`, false],
    [`git commit -F - <<'EOF'\n${fill("don't git it\n")}EOF`, false], [`echo ${fill('"${x:-\'git\'}" ')}`, false], [`echo "$(${fill('case x in a) b;; esac;')})"`, false],
    [`cat <<EOF\n${fill('a \\\n')}`, false], [`cat <<EOF\n${fill('\\')}a\n`, false], [`echo "${fill('a \\\n')}"`, false],
    [fill('$('), true], [fill('"$('), true], [fill('${'), true], [`${fill('$(a) ')}; git push`, true],
  ]) test(`${JSON.stringify(c.slice(0, 30))}…`, () => {
    const start = performance.now();
    assert.equal(isPush(c), expected);
    assert.ok(performance.now() - start < 2000);
  });
});

describe('suitesFor', () => {
  const names = (files) => suitesFor(files).map((s) => s.name);
  test('a documentation change runs nothing', () => assert.deepEqual(names(['docs/a.md', 'README.md', 'server.md']), []));
  test('a package change runs its own suite', () => assert.deepEqual(names(['client/src/a.tsx']), ['client-unit']));
  test('the engine also runs the server, as in CI', () => assert.deepEqual(names(['reviewer-core/src/a.ts']), ['server-unit', 'reviewer-core-unit']));
  test('contracts also run the engine', () => assert.deepEqual(names(['server/src/vendor/shared/a.ts']), ['server-unit', 'reviewer-core-unit']));
  test('an unknown change set runs everything', () => assert.equal(names(null).length, SUITES.length));
});

/** A repository with the hook and stub vitest entries; `stubs` maps a package to the stub's source. */
function repo(stubs, { main = 'main' } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'push-test-gate-test-'));
  temp.push(root);
  const write = (path, text) => { mkdirSync(dirname(join(root, path)), { recursive: true }); writeFileSync(join(root, path), text); };
  const git = (...args) => execFileSync('git', ['-C', root, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { stdio: 'ignore' });
  mkdirSync(join(root, '.claude/hooks'), { recursive: true });
  copyFileSync(HOOK, join(root, '.claude/hooks/push-test-gate.mjs'));
  write('.gitignore', 'node_modules\nran-*\n');
  git('init', '-q', '-b', main);
  git('add', '.');
  git('commit', '-qm', 'base');
  git('checkout', '-qb', 'feature');
  git('commit', '-qm', 'work', '--allow-empty');
  for (const [pkg, source] of Object.entries(stubs)) {
    write(`${pkg}/src/a.ts`, '');
    if (source !== null) write(`${pkg}/node_modules/vitest/vitest.mjs`, source);
  }
  return root;
}
const call = (root, command, env = {}) =>
  spawnSync(process.execPath, [join(root, '.claude/hooks/push-test-gate.mjs')], {
    input: JSON.stringify({ hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command } }), encoding: 'utf8', env: { ...process.env, ...env },
  });
const reasonOf = (r) => {
  const out = JSON.parse(r.stdout).hookSpecificOutput;
  assert.equal(out.permissionDecision, 'deny');
  return out.permissionDecisionReason;
};

describe('hook', () => {
  test('green suites: no decision, so the normal permission prompt still applies', () => {
    const r = call(repo({ client: '' }), 'git push');
    assert.deepEqual([r.status, r.stdout, r.stderr], [0, '', '']);
  });
  test('a red suite denies and is named; a green one is not', () => {
    const reason = reasonOf(call(repo({ client: '', 'mcp-server': 'process.exit(1)' }), 'cd /x && git push'));
    assert.match(reason, /mcp-server-unit \(failed\)/);
    assert.doesNotMatch(reason, /client-unit/);
  });
  test('another command does not start a suite', () => {
    const root = repo({ client: "import { writeFileSync } from 'node:fs'; writeFileSync('ran-it', '')" });
    assert.equal(call(root, 'git status').stdout, '');
    assert.equal(existsSync(join(root, 'client/ran-it')), false);
    call(root, 'git push');
    assert.equal(existsSync(join(root, 'client/ran-it')), true);
  });
  test('a package without installed dependencies denies', () => {
    assert.match(reasonOf(call(repo({ client: null }), 'git push')), /client-unit \(failed\)/);
  });
  test('without a main branch every suite must prove itself', () => {
    assert.match(reasonOf(call(repo({ client: '' }, { main: 'trunk' }), 'git push')), /server-unit/);
  });
  test('on main without a remote the change set is unknown, so every suite must prove itself', () => {
    const root = repo({ client: '' });
    execFileSync('git', ['-C', root, 'checkout', '-q', 'main'], { stdio: 'ignore' });
    assert.match(reasonOf(call(root, 'git push')), /server-unit/);
  });
  test('broken input denies', () => {
    const r = spawnSync(process.execPath, [HOOK], { input: '{"tool_name":"Bash", git push', encoding: 'utf8' });
    assert.match(reasonOf(r), /gate itself failed/);
  });
  test('the command, the suite output and the environment never reach the answer', () => {
    const root = repo({ client: "console.log('OUTPUT-MARK', process.env.MY_TOKEN); console.error('OUTPUT-MARK'); process.exit(1)" });
    const r = call(root, 'git push https://user:COMMAND-MARK@host/x', { MY_TOKEN: 'ENV-MARK' });
    assert.match(r.stdout, /client-unit/);
    assert.doesNotMatch(r.stdout + r.stderr, /OUTPUT-MARK|COMMAND-MARK|ENV-MARK/);
  });
  test('a suite sees no inherited variables, an empty HOME and an unreachable database', () => {
    const root = repo({ client: "import { readdirSync, writeFileSync } from 'node:fs'; writeFileSync('ran-env', JSON.stringify([process.env, readdirSync(process.env.HOME)]))" });
    call(root, 'git push', { MY_TOKEN: 'x', DATABASE_URL: 'postgres://real', NODE_OPTIONS: '' });
    const [env, home] = JSON.parse(readFileSync(join(root, 'client/ran-env'), 'utf8'));
    assert.deepEqual(Object.keys(env).filter((k) => !k.startsWith('__')).sort(), ['CI', 'DATABASE_URL', 'DOTENV_CONFIG_PATH', 'HOME', 'PATH']);
    assert.match(env.DATABASE_URL, /127\.0\.0\.1:1\//);
    assert.deepEqual(home, []);
  });
  test('a hanging suite is stopped and reported', async () => {
    const root = repo({ client: 'setInterval(() => {}, 1000)' });
    assert.deepEqual(await redSuites(root, suitesFor(['client/a']), { suiteMs: 300 }), ['client-unit (timed out)']);
    assert.deepEqual(await redSuites(root, suitesFor(['client/a']), { totalMs: 0 }), ['client-unit (timed out)']);
  });
});
