/**
 * Keeps a session's read tools inside its cwd. A contrast control runs in an empty tmpdir, but the
 * model can still Read/Grep/Glob an absolute path into the real checkout and so "know" what
 * CLAUDE.md would have told it; this denies those calls.
 *
 * Implemented as a PreToolUse hook, not `canUseTool`: tools in `allowedTools` are approved by the
 * allow rule and never reach `canUseTool`, while a hook "deny" runs first and wins over the rule,
 * also under `permissionMode: "dontAsk"`.
 */

import { realpathSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, relative, resolve } from "node:path";
import type { HookCallbackMatcher, PreToolUseHookInput } from "@anthropic-ai/claude-agent-sdk";

/** Tools whose path arguments are checked. Anything else is left to the permission rules. */
export const CONFINED_TOOLS = ["Read", "Grep", "Glob"] as const;

const GLOB_CHARS = /[*?[\]{}]/;

function real(p: string): string {
  try {
    return realpathSync(p);
  } catch {
    return p;
  }
}

function expandHome(p: string): string {
  return p === "~" || p.startsWith("~/") ? homedir() + p.slice(1) : p;
}

/** The fixed directory part of a glob: `/a/b/**\/x.md` → `/a/b`, `**\/x.md` → `` (the base itself). */
function globBase(pattern: string): string {
  const parts = expandHome(pattern).split("/");
  const fixed: string[] = [];
  for (const part of parts) {
    if (GLOB_CHARS.test(part)) break;
    fixed.push(part);
  }
  // A pattern with no glob characters names a file: keep it whole.
  return fixed.length === parts.length ? parts.join("/") : fixed.join("/") || (pattern.startsWith("/") ? "/" : "");
}

function inside(root: string, p: string): boolean {
  const target = resolve(root, expandHome(p));
  const rel = relative(root, real(target));
  const relRaw = relative(root, target);
  const ok = (r: string) => r === "" || (!r.startsWith("..") && !isAbsolute(r));
  return ok(rel) && ok(relRaw);
}

/**
 * The paths of a Read/Grep/Glob call that resolve outside `cwd` (empty when the call stays inside).
 * Relative paths are taken against `cwd`; `~` is the home directory; symlinks are followed.
 */
export function pathsOutside(tool: string, input: unknown, cwd: string): string[] {
  if (!(CONFINED_TOOLS as readonly string[]).includes(tool)) return [];
  const root = real(resolve(cwd));
  const args = (input ?? {}) as Record<string, unknown>;
  const str = (k: string) => (typeof args[k] === "string" && args[k] !== "" ? (args[k] as string) : undefined);

  const candidates: string[] = [];
  if (tool === "Read") {
    const fp = str("file_path") ?? str("path");
    if (fp) candidates.push(fp);
  } else {
    const base = str("path");
    if (base) candidates.push(base);
    const searchRoot = base ? resolve(root, expandHome(base)) : root;
    // Glob's pattern and Grep's glob filter can climb out on their own (`/abs/**`, `../**`).
    for (const k of tool === "Glob" ? ["pattern"] : ["glob"]) {
      const g = str(k);
      if (g) candidates.push(resolve(searchRoot, globBase(g)));
    }
  }
  return candidates.filter((p) => !inside(root, p));
}

/**
 * A PreToolUse hook matcher that denies Read/Grep/Glob outside `cwd`. `onDeny` gets the tool_use id
 * so the caller can drop the denied call from its trace (a denied Read must not count as a read).
 */
export function confineHook(cwd: string, onDeny: (toolUseId: string, paths: string[]) => void): HookCallbackMatcher {
  return {
    matcher: CONFINED_TOOLS.join("|"),
    hooks: [
      async (input) => {
        const pre = input as PreToolUseHookInput;
        if (pre.hook_event_name !== "PreToolUse") return {};
        const outside = pathsOutside(pre.tool_name, pre.tool_input, cwd);
        if (outside.length === 0) return {};
        onDeny(pre.tool_use_id, outside);
        return {
          hookSpecificOutput: {
            hookEventName: "PreToolUse",
            permissionDecision: "deny",
            permissionDecisionReason: `Only files inside the working directory ${cwd} may be read.`,
          },
        };
      },
    ],
  };
}
