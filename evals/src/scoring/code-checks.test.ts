import { describe, expect, test } from "vitest";
import { importsOf, outputFiles, stripComments } from "./code-checks.js";

describe("outputFiles", () => {
  test("reads the path from the first comment line and skips blocks without one", () => {
    const out = [
      "Move it:",
      "```ts",
      "// server/src/a/domain/x.ts",
      "export const x = 1;",
      "```",
      "```ts",
      "const example = true;",
      "```",
      "```typescript",
      "/* server/src/a/index.ts */",
      "export {};",
      "```",
    ].join("\n");
    // Only the two blocks that name a file count as files.
    expect(outputFiles(out).map((f) => f.path)).toEqual(["server/src/a/domain/x.ts", "server/src/a/index.ts"]);
  });

  test.each([
    "### `server/src/a/domain/x.ts`",
    "## `// server/src/a/domain/x.ts`",
    "**server/src/a/domain/x.ts** (new)",
    "1. server/src/a/domain/x.ts:",
  ])("reads the path from the line above the block: %s", (line) => {
    const out = [line, "", "```ts", "import type { A } from './a.js';", "```"].join("\n");
    // Models put the path in a heading as often as in the code; the file is the same.
    expect(outputFiles(out).map((f) => f.path)).toEqual(["server/src/a/domain/x.ts"]);
  });

  test("does not take a path from a sentence above a block", () => {
    const out = "Call it from server/src/a/routes.ts like this:\n```ts\nrun();\n```";
    // An example next to a mention of a file is not that file's new content.
    expect(outputFiles(out)).toEqual([]);
  });
});

describe("importsOf", () => {
  test("finds every import form, type-only and multi-line included", () => {
    const code = [
      "import type { A } from '@devdigest/shared';",
      "import {",
      "  b,",
      "} from './b.js';",
      "import 'side-effect';",
      "export { c } from \"../c.js\";",
      "const d = await import('node:fs');",
    ].join("\n");
    // A type-only import is still a dependency for the layer rules.
    expect(importsOf(code)).toEqual(["@devdigest/shared", "./b.js", "side-effect", "../c.js", "node:fs"]);
  });

  test("ignores imports that only appear in comments", () => {
    const code = "// was: import { A } from 'zod';\n/* import x from 'y'; */\nconst url = 'https://a.b';";
    // Mentioning the old import in a comment must not fail a layering check.
    expect(importsOf(code)).toEqual([]);
  });
});

describe("stripComments", () => {
  test("removes comments but keeps comment-like text in strings", () => {
    // 'http://x' is a string; only the two real comments go.
    expect(stripComments("const u = 'http://x'; // c\n/* d */ const v = 1;").replace(/\s+/g, " ").trim()).toBe("const u = 'http://x'; const v = 1;");
  });
});
