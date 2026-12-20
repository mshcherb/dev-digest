import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, describe, it, expect, vi } from "vitest";
import { REPO_ROOT } from "../artifacts/paths.js";

/** S5 (plans/18-security-fixes.md) — the model under test runs read-only and without secrets. */

const captured: { options?: Record<string, any>; script?: (options: Record<string, any>) => AsyncGenerator<unknown> } = {};
vi.mock("@anthropic-ai/claude-agent-sdk", () => ({
  query: ({ options }: { options: Record<string, any> }) => {
    captured.options = options;
    if (captured.script) return captured.script(options);
    return (async function* () {
      yield { type: "result", subtype: "success", result: "ok", num_turns: 1, duration_ms: 1, usage: {} };
    })();
  },
}));

/** Call the PreToolUse hook the session registered, the way the CLI does before running a tool. */
async function preToolUse(options: Record<string, any>, tool_name: string, tool_input: unknown, tool_use_id: string) {
  const matcher = options.hooks?.PreToolUse?.[0];
  if (!matcher || !new RegExp(`^(${matcher.matcher})$`).test(tool_name)) return {};
  return matcher.hooks[0](
    { hook_event_name: "PreToolUse", tool_name, tool_input, tool_use_id, session_id: "s", transcript_path: "t", cwd: options.cwd },
    tool_use_id,
    { signal: new AbortController().signal },
  );
}

describe("runClaude sandbox options", () => {
  it("never uses bypassPermissions and always disallows mutating tools", async () => {
    const { runClaude } = await import("./run-claude.js");
    await runClaude("hi", { allowedTools: ["Read"] });
    expect(captured.options?.permissionMode).toBe("dontAsk");
    expect(captured.options?.disallowedTools).toEqual(
      expect.arrayContaining(["Bash", "Write", "Edit", "NotebookEdit"]),
    );
    expect(captured.options?.allowedTools).toEqual(["Read"]);
  });
});

describe("runClaude confineToCwd", () => {
  const cwd = mkdtempSync(join(tmpdir(), "eval-confine-test-"));
  const outside = join(REPO_ROOT, "reviewer-core", "insights.md");

  afterEach(() => {
    captured.script = undefined;
  });
  afterAll(() => rmSync(cwd, { recursive: true, force: true }));

  it("registers no hook unless asked", async () => {
    const { runClaude } = await import("./run-claude.js");
    await runClaude("hi", { allowedTools: ["Read"], cwd });
    // Expected: a normal run keeps its permission rules only, no PreToolUse hook.
    expect(captured.options?.hooks).toBeUndefined();
  });

  it("denies a Read outside cwd and allows one inside", async () => {
    const { runClaude } = await import("./run-claude.js");
    await runClaude("hi", { allowedTools: ["Read", "Grep", "Glob"], cwd, settingSources: [], confineToCwd: true });
    const opts = captured.options!;
    // Expected: an absolute path into the real checkout is denied by the hook.
    const out = await preToolUse(opts, "Read", { file_path: outside }, "t1");
    expect(out.hookSpecificOutput?.permissionDecision).toBe("deny");
    // Expected: a relative path inside the tmpdir passes through (no decision, the allow rule applies).
    expect(await preToolUse(opts, "Read", { file_path: "notes.md" }, "t2")).toEqual({});
    // Expected: an absolute path inside the tmpdir passes too.
    expect(await preToolUse(opts, "Read", { file_path: join(cwd, "a", "b.md") }, "t3")).toEqual({});
  });

  it("denies Grep and Glob that climb out through path or pattern", async () => {
    const { pathsOutside } = await import("./confine.js");
    // Expected: each of these leaves cwd, so each reports the offending path.
    expect(pathsOutside("Grep", { pattern: "pitfall", path: REPO_ROOT }, cwd)).toHaveLength(1);
    expect(pathsOutside("Glob", { pattern: `${REPO_ROOT}/**/insights.md` }, cwd)).toHaveLength(1);
    expect(pathsOutside("Glob", { pattern: "../**/insights.md" }, cwd)).toHaveLength(1);
    expect(pathsOutside("Grep", { pattern: "x", glob: "../../**" }, cwd)).toHaveLength(1);
    expect(pathsOutside("Read", { file_path: "~/.bashrc" }, cwd)).toHaveLength(1);
    // Expected: searches rooted in cwd stay allowed, and other tools are not checked here.
    expect(pathsOutside("Glob", { pattern: "**/insights.md" }, cwd)).toEqual([]);
    expect(pathsOutside("Grep", { pattern: "x", path: "." }, cwd)).toEqual([]);
    expect(pathsOutside("Skill", { skill: "x" }, cwd)).toEqual([]);
  });

  it("drops a denied or failed Read from filesRead and lists the denied path", async () => {
    captured.script = (options) =>
      (async function* () {
        yield {
          type: "assistant",
          message: {
            content: [
              { type: "tool_use", id: "t1", name: "Read", input: { file_path: outside } },
              { type: "tool_use", id: "t2", name: "Read", input: { file_path: "missing.md" } },
              { type: "tool_use", id: "t3", name: "Read", input: { file_path: "present.md" } },
            ],
          },
        };
        await preToolUse(options, "Read", { file_path: outside }, "t1");
        yield {
          type: "user",
          message: {
            content: [
              { type: "tool_result", tool_use_id: "t1", is_error: true, content: "denied" },
              { type: "tool_result", tool_use_id: "t2", is_error: true, content: "File does not exist." },
              { type: "tool_result", tool_use_id: "t3", content: "text" },
            ],
          },
        };
        yield { type: "result", subtype: "success", result: "ok", num_turns: 1, duration_ms: 1, usage: {} };
      })();
    const { runClaude } = await import("./run-claude.js");
    const result = await runClaude("hi", { allowedTools: ["Read"], cwd, settingSources: [], confineToCwd: true });
    // Expected: only the Read that succeeded inside cwd counts as a read.
    expect(result.filesRead).toEqual(["present.md"]);
    // Expected: the outside path shows up as denied, so the trace explains the missing read.
    expect(result.deniedPaths).toEqual([outside]);
  });
});

describe("scrubSecrets", () => {
  it("drops credentials but keeps the SDK's own auth and ordinary vars", async () => {
    const { scrubSecrets } = await import("./env.js");
    const env = scrubSecrets({
      PATH: "/bin",
      HOME: "/home/x",
      OPENROUTER_API_KEY: "sk-or",
      GITHUB_TOKEN: "ghp",
      OPENAI_API_KEY: "sk",
      DB_PASSWORD: "pw",
      CLAUDE_CODE_OAUTH_TOKEN: "oauth",
      ANTHROPIC_API_KEY: "ak",
    });
    expect(env).toEqual({
      PATH: "/bin",
      HOME: "/home/x",
      CLAUDE_CODE_OAUTH_TOKEN: "oauth",
      ANTHROPIC_API_KEY: "ak",
    });
  });
});
