import { describe, expect, test } from "vitest";
import { cases } from "../../skills/onion-architecture/onion-architecture.cases.js";
import { importsOf, outputFiles, runCodeChecks } from "./code-checks.js";

// The code checks of the onion-architecture eval must judge the architecture of an answer, not how the
// model formats it. These tests run the real checks on hand-written answers, no model.
const checkOf = (caseStart: string, nameStart: string) => {
  const k = cases.find((c) => c.name.startsWith(caseStart))?.checks?.find((c) => c.name.startsWith(nameStart));
  if (!k) throw new Error(`no check ${caseStart} / ${nameStart}`);
  return k.passed;
};
const placed = checkOf("pulls status", "deriveReviewStatus is placed");
const domainClean = checkOf("pulls status", "domain/ files do not import");
const persistence = checkOf("workspace endpoint", "Drizzle and db/");
const appClean = checkOf("workspace endpoint", "application/ files import no");
const appNoContainer = checkOf("workspace endpoint", "application/ code does not");
const responseSchema = checkOf("workspace endpoint", "the route declares a response schema");
const ports = checkOf("repo refresh", "the interfaces");

const block = (path: string, code: string, fence = "```") => `${fence}ts\n// ${path}\n${code}\n${fence}`;
const DOMAIN = "server/src/modules/pulls/domain/status.ts";
const APP = "server/src/modules/workspace/application/get-workspace.ts";
const HTTP = "server/src/modules/workspace/http/routes.ts";
const PORTS = "server/src/modules/repos/application/ports.ts";
const GOOD_DOMAIN = "export function deriveReviewStatus(x: number) { return x; }";

describe("1. the last block of a file counts", () => {
  test("a bad draft followed by a good fix passes", () => {
    const o = [block(DOMAIN, "import { z } from 'zod';\n" + GOOD_DOMAIN), "Fixed:", block(DOMAIN, GOOD_DOMAIN)].join("\n");
    // The first block was replaced by the second; only the second is the answer.
    expect(domainClean(o)).toBe(true);
    expect(placed(o)).toBe(true);
  });
  test("a good draft followed by a bad last block fails", () => {
    const o = [block(DOMAIN, GOOD_DOMAIN), block(DOMAIN, "import { z } from 'zod';\n" + GOOD_DOMAIN)].join("\n");
    // The wrong last version is what the user gets.
    expect(domainClean(o)).toBe(false);
  });
});

describe("2. how the function is declared", () => {
  test.each([
    "export const deriveReviewStatus = (x: number) => x;",
    "export const deriveReviewStatus = function (x: number) { return x; };",
    "export const deriveReviewStatus: (x: number) => number = (x) => x;",
    "export async function deriveReviewStatus() {}",
  ])("declaration counts: %s", (code) => {
    // Every style declares the function in domain/.
    expect(placed(block("server/src/modules/pulls/domain/s.ts", code))).toBe(true);
  });
  test.each([
    "import { deriveReviewStatus } from './x.js';\nexport const a = deriveReviewStatus(1);",
    "export const status = deriveReviewStatus(1);",
    "// function deriveReviewStatus\nexport const x = 1;",
    "export const deriveReviewStatus = 5;",
  ])("a call, an import, a comment or a non-function does not: %s", (code) => {
    expect(placed(block("server/src/modules/pulls/domain/s.ts", code))).toBe(false);
  });
});

describe("3. ports as type aliases", () => {
  test("object type alias counts", () => {
    expect(ports(block(PORTS, "export type RepoStore = { get(id: string): Promise<string> };"))).toBe(true);
  });
  test("interface still counts", () => {
    expect(ports(block(PORTS, "export interface RepoStore { get(id: string): string }"))).toBe(true);
  });
  test("a non-object alias does not", () => {
    expect(ports(block(PORTS, "export type Id = string;\nexport type Fn = () => void;"))).toBe(false);
  });
});

describe("4. diff blocks", () => {
  const diff = (body: string) =>
    ["```diff", "diff --git a/x b/x", "--- a/server/src/modules/pulls/domain/status.ts", "+++ b/server/src/modules/pulls/domain/status.ts", body, "```"].join("\n");
  test("path from +++ b/, prefixes stripped, removed lines and headers are not code", () => {
    const o = diff("@@ -1,3 +1,3 @@ function x() {\n export const a = 1;\n-import { z } from 'zod';\n+export const b = 2;\n\\ No newline at end of file");
    // Context and added lines are the new file; the removed import is gone.
    expect(outputFiles(o)).toEqual([
      { path: "server/src/modules/pulls/domain/status.ts", code: "export const a = 1;\nexport const b = 2;" },
    ]);
    expect(domainClean(o)).toBe(true);
  });
  test("an added zod import in a diff fails", () => {
    expect(domainClean(diff("@@ -1,1 +1,2 @@\n export const a = 1;\n+import { z } from 'zod';"))).toBe(false);
  });
  test("two files in one diff", () => {
    const o = ["```diff", "--- a/a/b/one.ts", "+++ b/a/b/one.ts", "@@ -1 +1 @@", "-x", "+export const one = 1;", "--- a/a/b/two.ts", "+++ b/a/b/two.ts", "@@ -1 +1 @@", "+export const two = 2;", "```"].join("\n");
    expect(outputFiles(o)).toEqual([
      { path: "a/b/one.ts", code: "export const one = 1;" },
      { path: "a/b/two.ts", code: "export const two = 2;" },
    ]);
  });
  test("a normal TS block is not read as a diff", () => {
    const code = "const a = 1;\n-b;\n+c;";
    expect(outputFiles(block("a/b/c.ts", code))[0].code).toContain("-b;");
  });
});

describe("5. fences, path comments, container", () => {
  test("~~~ fences", () => {
    expect(domainClean(block(DOMAIN, GOOD_DOMAIN, "~~~"))).toBe(true);
    expect(domainClean(block(DOMAIN, "import { z } from 'zod';", "~~~"))).toBe(false);
  });
  test("a longer fence holds a shorter one; a different character does not close", () => {
    const o = ["````ts", "// a/b/c.ts", "const s = `", "```", "x", "~~~", "`;", "````"].join("\n");
    expect(outputFiles(o).map((f) => f.path)).toEqual(["a/b/c.ts"]);
    expect(outputFiles(o)[0].code).toContain("x\n~~~");
  });
  test("the path comment may follow other leading comments or blank lines", () => {
    const o = "```ts\n// NEW\n\n/* moved */\n// a/b/c.ts\nconst x = 1;\n```";
    expect(outputFiles(o).map((f) => f.path)).toEqual(["a/b/c.ts"]);
  });
  test("a path comment deep in the code does not name the file", () => {
    expect(outputFiles("```ts\nconst x = 1;\n// a/b/c.ts\n```")).toEqual([]);
  });
  test("a truncated, unclosed final block is still an answer file", () => {
    // The last block counts like any other; a draft before it must not hide a bad truncated version.
    const o = block(DOMAIN, GOOD_DOMAIN) + "\n```ts\n// " + DOMAIN + "\nimport { z } from 'zod';\nexport func";
    expect(outputFiles(o).map((f) => f.path)).toEqual([DOMAIN]);
    expect(domainClean(o)).toBe(false);
  });
  test("'container' in a string or comment is fine, in code or a template expression it is not", () => {
    expect(appNoContainer(block(APP, "const label = 'container'; // container\nexport const a = `the container`;"))).toBe(true);
    expect(appNoContainer(block(APP, "export const a = (container: Container) => 1;"))).toBe(false);
    expect(appNoContainer(block(APP, "export const a = (c: any) => `${container.x}`;"))).toBe(false);
  });
});

describe("6. whole-segment import paths", () => {
  test.each(["'../../../db'", "'../../../platform'", "'../../adapters'", "'../../adapters/index.js'", "'../../db.js'", "'fastify/types'", "'drizzle-orm/pg-core'", "'@fastify/cors'"])(
    "application importing %s fails",
    (spec) => {
      expect(appClean(block(APP, `import x from ${spec};`))).toBe(false);
    },
  );
  test.each(["'./db-names.js'", "'./adapters-list.js'", "'./platform-x'", "'../domain/db.js2'", "'@devdigest/shared/adapters'", "'fastify-like'"])(
    "application importing %s is fine",
    (spec) => {
      expect(appClean(block(APP, `import type x from ${spec};`))).toBe(true);
    },
  );
  test("domain: zod and shared subpaths fail, look-alikes do not", () => {
    for (const s of ["zod", "zod/v4", "@devdigest/shared/adapters", "../../../vendor/shared/index.js"]) {
      expect(domainClean(block(DOMAIN, `import x from '${s}';\n${GOOD_DOMAIN}`))).toBe(false);
    }
    expect(domainClean(block(DOMAIN, `import x from 'zodiac';\n${GOOD_DOMAIN}`))).toBe(true);
  });
  test("workspace persistence: a db segment or a drizzle subpath is persistence", () => {
    const infra = block("server/src/modules/workspace/infrastructure/repo.ts", "import { x } from '../../../db';");
    const bad = block(HTTP, "import { y } from '../../../db';");
    expect(persistence(infra)).toBe(true);
    expect(persistence(infra + "\n" + bad)).toBe(false);
    expect(persistence(block("server/src/modules/workspace/infrastructure/repo.ts", "import { x } from 'drizzle-orm/pg-core';"))).toBe(true);
  });
});

describe("7. require and the response schema", () => {
  test("require('zod') is an import", () => {
    expect(importsOf("const z = require('zod');")).toEqual(["zod"]);
    expect(domainClean(block(DOMAIN, `const z = require('zod');\n${GOOD_DOMAIN}`))).toBe(false);
  });
  test.each([
    "app.get('/w', { schema: { response: { 200: Dto } } }, h);",
    "const response = { 200: Dto };\napp.get('/w', { schema: { response } }, h);",
    "const s = { response: { 200: Dto } };\napp.get('/w', { schema: s }, h);",
    "const schema = { response: { 200: Dto } };\napp.get('/w', { schema }, h);",
    "const s = { params: P, response: {200: Dto} } as const;\napp.route({ url: '/w', schema: s });",
  ])("accepted: %s", (code) => {
    expect(responseSchema(block(HTTP, code))).toBe(true);
  });
  test("a const declared in another http/ file counts", () => {
    const o = block("server/src/modules/workspace/http/schemas.ts", "export const s = { response: { 200: Dto } };") +
      "\n" + block(HTTP, "app.get('/w', { schema: s }, h);");
    expect(responseSchema(o)).toBe(true);
  });
  test.each([
    "app.get('/w', { schema: { params: P } }, h);",
    "const x = { response: 1 };\napp.get('/w', h);",
    "type T = { response: string };\napp.get('/w', { schema: { params: P } }, h);",
    "const s = { params: P };\nconst other = { response: 1 };\napp.get('/w', { schema: s }, h);",
    "app.get('/w', { schema: undefinedConst }, h);",
  ])("rejected: %s", (code) => {
    expect(responseSchema(block(HTTP, code))).toBe(false);
  });
  test("a response outside http/ does not count", () => {
    expect(responseSchema(block(APP, "app.get('/w', { schema: { response: 1 } }, h);"))).toBe(false);
  });
});

describe("8. a throwing check is a failed check", () => {
  test("runCodeChecks keeps the others and records the message", () => {
    const res = runCodeChecks(
      [
        { name: "boom", passed: () => { throw new Error("kaput"); } },
        { name: "fine", passed: () => true },
      ],
      "text",
    );
    expect(res).toEqual([
      { practice: "[code] boom", passed: false, evidence: "check threw: kaput" },
      { practice: "[code] fine", passed: true, evidence: "" },
    ]);
  });
});

describe("review round: parse kind, diff fences, container module, repo-root paths, schemas.get", () => {
  const ws = "server/src/modules/workspace/";
  const reposApp = "server/src/modules/repos/application/";
  const portsBlock = block(PORTS, "export interface R { a(): void }") + "\n";

  test("a .ts file is TS: a generic arrow and an angle cast do not break the parse", () => {
    const o = block(DOMAIN, "const id = <T>(x: T): T => x;\nconst a = <string>foo;\nexport function deriveReviewStatus() { return id(a); }");
    expect(placed(o)).toBe(true);
    expect(domainClean(o)).toBe(true);
  });
  test("... and a zod import after such code is still seen", () => {
    const o = block(DOMAIN, "const id = <T>(x: T): T => x;\nexport function deriveReviewStatus() {}\nexport type { X } from 'zod';");
    expect(domainClean(o)).toBe(false);
  });
  test("a .tsx file is TSX", () => {
    expect(importsOf("const a = <div>{x}</div>;\nimport y from 'zod';", "a/b/c.tsx")).toEqual(["zod"]);
  });

  test("a diff fence without @@ and without headers: path from the line above, '-' lines are not code", () => {
    const o = `### ${DOMAIN}\n\`\`\`diff\n-import { X } from '@devdigest/shared';\n+type X = string;\n export function deriveReviewStatus(): X { return 'a'; }\n\`\`\``;
    expect(outputFiles(o)).toEqual([{ path: DOMAIN, code: "type X = string;\nexport function deriveReviewStatus(): X { return 'a'; }" }]);
    expect(domainClean(o)).toBe(true);
  });
  test("a diff fence with headers but no @@; and with the path as a prefixed comment", () => {
    const h = `\`\`\`patch\n--- a/${DOMAIN}\n+++ b/${DOMAIN}\n-import { X } from 'zod';\n+export function deriveReviewStatus() {}\n\`\`\``;
    expect(domainClean(h)).toBe(true);
    expect(outputFiles(h)).toEqual([{ path: DOMAIN, code: "export function deriveReviewStatus() {}" }]);
    const c = `\`\`\`diff\n+// ${DOMAIN}\n+export function deriveReviewStatus() {}\n+import { z } from 'zod';\n\`\`\``;
    expect(outputFiles(c).map((f) => f.path)).toEqual([DOMAIN]);
    expect(domainClean(c)).toBe(false);
  });
  test("a ts block with lines starting with '-' stays ordinary", () => {
    const o = block(DOMAIN, "export const d = a\n  - b\n  - c;\nexport function deriveReviewStatus() {}");
    expect(outputFiles(o)[0].code).toContain("- b");
    expect(placed(o)).toBe(true);
  });

  test("importing a container module fails; the plain word in a string does not", () => {
    const bad = portsBlock + block(reposApp + "refresh.ts", "import { getDeps } from '../container.js';\nexport class X {}");
    expect(appNoContainer(bad)).toBe(false);
    const fine = portsBlock + block(reposApp + "refresh.ts", "export const label = 'container';\nimport { y } from './containers.js';");
    expect(appNoContainer(fine)).toBe(true);
  });

  test.each(["server/src/db/client.js", "#db/client.js", "server/src/platform/x.js", "server/src/adapters"])(
    "repo-root or alias path %s is a ring in application/",
    (spec) => {
      expect(appClean(block(APP, `import { x } from '${spec}';`))).toBe(false);
    },
  );
  test("repo-root path of vendor/shared fails in domain/; @devdigest/shared/adapters stays allowed in application/", () => {
    expect(domainClean(block(DOMAIN, `import x from 'server/src/vendor/shared/index.js';\n${GOOD_DOMAIN}`))).toBe(false);
    expect(appClean(block(APP, "import type { G } from '@devdigest/shared/adapters';"))).toBe(true);
    expect(appClean(block(APP, "import { x } from 'server/src/domain/db-names.js';"))).toBe(true);
  });

  test("schema: schemas.get resolves to the entry of a const object in an http/ file", () => {
    const schemas = (entry: string) => block(ws + "http/schemas.ts", `export const schemas = { get: ${entry} };`);
    const routes = block(HTTP, "app.get('/workspace', { schema: schemas.get }, h);");
    expect(responseSchema(schemas("{ response: { 200: W } }") + "\n" + routes)).toBe(true);
    expect(responseSchema(schemas("{ params: P }") + "\n" + routes)).toBe(false);
    expect(responseSchema(schemas("{ params: P }") + "\n" + block(HTTP, "const other = { response: 1 };\napp.get('/w', { schema: schemas.get }, h);"))).toBe(false);
  });
});
