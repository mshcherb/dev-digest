import ts from "typescript";

/**
 * Deterministic checks on code a model returned as text: which files it wrote and what each imports.
 * Use these, not the judge, for everything a parser can settle (placement, import direction).
 */

/** One yes/no check on the model output. Recorded next to the judge practices as `[code] <name>`. */
export interface CodeCheck {
  name: string;
  passed: (output: string) => boolean;
}

export interface OutputFile {
  path: string;
  code: string;
}

/** Ask for this layout in the prompt, so that `outputFiles` can read the answer. */
export const FILE_FORMAT =
  "Return every file in full, each in its own code block whose first line is a comment with the file path " +
  "from the repository root, for example `// path/to/file.ts`.";

const PATH = String.raw`([\w@.-]+(?:\/[\w@.-]+)+\.tsx?)`;
const PATH_COMMENT = new RegExp(String.raw`^(?:\/\/|\/\*+)\s*(?:file:\s*)?` + "`?" + PATH + String.raw`\b`, "i");
const PATH_IN_COMMENT = new RegExp(String.raw`^\*?\s*(?:file:\s*)?` + "`?" + PATH + String.raw`\b`, "i");
/** A line that holds nothing but a path: `### path`, `**path**`, `1. path (new)`. Prose that mentions one does not count. */
const PATH_LINE = new RegExp("^[#*\\d.\\s`/:-]*?(?:file:?\\s*)?[`*/\\s]*" + PATH + "[`*:\\s]*(?:\\([^)]*\\))?[`*:\\s]*$", "i");
const DIFF_PATH = new RegExp(String.raw`^\+\+\+ (?:b\/)?` + PATH + String.raw`\s*$`, "i");

/** The path named by the comments at the top of a block (after blank lines and other comments), if any. */
function leadingPath(lines: string[]): string | undefined {
  let inBlock = false;
  for (const raw of lines) {
    const line = raw.trim();
    if (inBlock) {
      const m = line.match(PATH_IN_COMMENT);
      if (m) return m[1];
      if (line.includes("*/")) inBlock = false;
    } else if (line.startsWith("//") || line.startsWith("/*")) {
      const m = line.match(PATH_COMMENT);
      if (m) return m[1];
      inBlock = line.startsWith("/*") && !line.includes("*/");
    } else if (line) return undefined;
  }
  return undefined;
}

/**
 * A unified diff is read as the new files: context and `+` lines, prefix removed. `-` lines, file headers
 * and hunk headers are not code. A block is a diff when its fence says `diff`/`patch` (`forced`), or when it has
 * both a `+++ ` header and an `@@ ` hunk header. Without headers, `fallback` names the file from the code.
 * Returns [] when the block is not a diff.
 */
function diffFiles(lines: string[], forced: boolean, fallback: (code: string) => string | undefined): OutputFile[] {
  if (!forced && (!lines.some((l) => l.startsWith("+++ ")) || !lines.some((l) => l.startsWith("@@ ")))) return [];
  const files: OutputFile[] = [];
  const fresh = (path: string | null, header: boolean) => ({ path, header, code: [] as string[] });
  let cur = fresh(null, false);
  let inHunk = forced;
  const flush = () => {
    const code = cur.code.join("\n");
    const path = cur.header ? cur.path : code.trim() ? fallback(code) : undefined;
    if (path) files.push({ path, code });
  };
  lines.forEach((line, i) => {
    if (line.startsWith("+++ ") && (!inHunk || lines[i - 1]?.startsWith("--- "))) {
      flush();
      cur = fresh(line.match(DIFF_PATH)?.[1] ?? null, true);
      inHunk = forced; // a fenced diff may skip the @@ line
    } else if (line.startsWith("@@ ")) inHunk = true;
    else if (line.startsWith("diff --git ") || (line.startsWith("--- ") && lines[i + 1]?.startsWith("+++ "))) inHunk = false;
    else if (inHunk && !line.startsWith("-") && !line.startsWith("\\")) {
      cur.code.push(line.startsWith("+") || line.startsWith(" ") ? line.slice(1) : line);
    }
  });
  flush();
  return files;
}

/**
 * Fenced blocks (``` or ~~~, closed by the same character and at least as long) that name their file: in a
 * leading comment, as FILE_FORMAT asks, in a diff header, or alone on the line right above the block, where
 * models also put it. Other blocks are prose examples. A file given twice counts as its last block. A final
 * block that never closes (truncated answer) is a block like the others.
 */
export function outputFiles(output: string): OutputFile[] {
  const files = new Map<string, OutputFile>();
  let block: { above: string; fence: string; diff: boolean; lines: string[] } | null = null;
  let above = "";
  const take = (b: { above: string; diff: boolean; lines: string[] }) => {
    const named = (lines: string[]) => leadingPath(lines) ?? b.above.match(PATH_LINE)?.[1];
    const found = diffFiles(b.lines, b.diff, (code) => named(code.split("\n")));
    if (!found.length) {
      const path = named(b.lines);
      if (path) found.push({ path, code: b.lines.join("\n").trimStart() });
    }
    for (const f of found) {
      files.delete(f.path);
      files.set(f.path, f);
    }
  };
  for (const line of output.split("\n")) {
    if (block) {
      const close = line.match(/^\s*(`{3,}|~{3,})\s*$/)?.[1];
      if (close && close[0] === block.fence[0] && close.length >= block.fence.length) {
        take(block);
        block = null;
        above = "";
      } else block.lines.push(line);
      continue;
    }
    const open = line.match(/^\s*(`{3,}|~{3,})(.*)$/);
    if (open && !(open[1][0] === "`" && open[2].includes("`"))) block = { above, fence: open[1], diff: /^(diff|patch)\b/i.test(open[2].trim()), lines: [] };
    else if (line.trim()) above = line.trim();
  }
  if (block) take(block);
  return [...files.values()];
}

// --- Reading code with the TypeScript parser (it tolerates broken code) ---------------------------------

/** `.tsx` files are parsed as TSX, everything else as TS: `<T>(x: T) => x` and `<string>x` are not JSX. */
const parse = (code: string, path = "answer.ts"): ts.SourceFile =>
  ts.createSourceFile(path, code, ts.ScriptTarget.ES2022, true, path.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);

function walk(node: ts.Node, visit: (n: ts.Node) => void): void {
  visit(node);
  ts.forEachChild(node, (c) => walk(c, visit));
}

const nodes = (code: string, path?: string): ts.Node[] => {
  const all: ts.Node[] = [];
  walk(parse(code, path), (n) => all.push(n));
  return all;
};

/** The code without its comments. Strings that look like comments (`'http://x'`) stay. */
export function stripComments(code: string, path?: string): string {
  const sf = parse(code, path);
  const ranges = new Map<number, number>();
  const visit = (n: ts.Node) => {
    const kids = n.getChildren(sf);
    if (kids.length) kids.forEach(visit);
    else for (const c of [...(ts.getLeadingCommentRanges(code, n.pos) ?? []), ...(ts.getTrailingCommentRanges(code, n.pos) ?? [])]) ranges.set(c.pos, c.end);
  };
  visit(sf);
  let out = "";
  let at = 0;
  for (const [pos, end] of [...ranges].sort((a, b) => a[0] - b[0])) {
    out += code.slice(at, pos);
    at = end;
  }
  return out + code.slice(at);
}

const stringValue = (n: ts.Node | undefined): string | undefined =>
  n && (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) ? n.text : undefined;

/** Module specifiers of import / export-from / dynamic import / require, type-only ones included. */
export function importsOf(code: string, path?: string): string[] {
  const found: string[] = [];
  for (const n of nodes(code, path)) {
    if ((ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) && n.moduleSpecifier) found.push(stringValue(n.moduleSpecifier) ?? "");
    else if (ts.isImportEqualsDeclaration(n) && ts.isExternalModuleReference(n.moduleReference)) found.push(stringValue(n.moduleReference.expression) ?? "");
    else if (ts.isImportTypeNode(n) && ts.isLiteralTypeNode(n.argument)) found.push(stringValue(n.argument.literal) ?? "");
    else if (ts.isCallExpression(n) && (n.expression.kind === ts.SyntaxKind.ImportKeyword || (ts.isIdentifier(n.expression) && n.expression.text === "require"))) {
      found.push(stringValue(n.arguments[0]) ?? "");
    }
  }
  return found.filter(Boolean);
}

const isRelative = (spec: string) => /^(\.|\/|@\/|~\/|src\/)/.test(spec);
/** Path segments without the extension of the last one; `#db/x` (a Node subpath alias) reads as `db/x`. */
const segments = (spec: string) =>
  spec.split("/").map((s, i, all) => (i === all.length - 1 ? s.replace(/\.(?:[cm]?[jt]sx?)$/, "") : s).replace(/^#/, ""));

/** `drizzle-orm/pg-core` and `@scope/pkg/sub` are the packages `drizzle-orm` and `@scope/pkg`. */
export const packageOf = (spec: string): string => spec.split("/").slice(0, spec.startsWith("@") ? 2 : 1).join("/");

/** True when the specifier is one of these packages or a subpath of one. */
export const importsPackage = (spec: string, ...names: string[]): boolean => !isRelative(spec) && names.includes(packageOf(spec));

/**
 * True when `names` are consecutive whole path segments of the specifier, wherever it points: `../../db`,
 * `./db/x.js`, `server/src/db/client.js` and `#db/x` have `db`; `./db-names.js` does not. A bare package name has
 * no path. The subpaths of `@devdigest/shared` (its adapter ports) are contracts, not a ring of the server.
 */
export function importsPath(spec: string, ...names: string[]): boolean {
  if (!/[/#]/.test(spec) || packageOf(spec) === "@devdigest/shared") return false;
  const segs = segments(spec);
  return segs.some((_, i) => names.every((n, j) => segs[i + j] === n));
}

const unwrap = (n: ts.Node): ts.Node => {
  while (ts.isParenthesizedExpression(n) || ts.isAsExpression(n) || ts.isSatisfiesExpression(n) || ts.isTypeAssertionExpression(n)) n = n.expression;
  return n;
};

/** `function name`, or `const name = <arrow | function expression>` (typed or not). A call or an import of it is not a declaration. */
export function declaresFunction(code: string, name: string, path?: string): boolean {
  return nodes(code, path).some(
    (n) =>
      (ts.isFunctionDeclaration(n) && n.name?.text === name) ||
      (ts.isVariableDeclaration(n) &&
        ts.isIdentifier(n.name) &&
        n.name.text === name &&
        !!n.initializer &&
        (ts.isArrowFunction(unwrap(n.initializer)) || ts.isFunctionExpression(unwrap(n.initializer)))),
  );
}

const isObjectShape = (t: ts.TypeNode): boolean =>
  ts.isTypeLiteralNode(t) || (ts.isParenthesizedTypeNode(t) && isObjectShape(t.type)) || (ts.isIntersectionTypeNode(t) && t.types.some(isObjectShape));

/** An `interface`, or a `type X = { ... }` (an object shape; `type Id = string` is not a port). */
export const declaresPort = (code: string, path?: string): boolean =>
  nodes(code, path).some((n) => ts.isInterfaceDeclaration(n) || (ts.isTypeAliasDeclaration(n) && isObjectShape(n.type)));

/** True when the identifier appears in code: not in a comment or a string, but in a template expression. */
export const usesIdentifier = (code: string, name: string, path?: string): boolean =>
  nodes(code, path).some((n) => ts.isIdentifier(n) && n.text.toLowerCase() === name.toLowerCase());

const keyName = (p: ts.ObjectLiteralElementLike): string | undefined =>
  p.name && (ts.isIdentifier(p.name) || ts.isStringLiteral(p.name)) ? p.name.text : undefined;
const hasKey = (o: ts.ObjectLiteralExpression, key: string) =>
  o.properties.some((p) => (ts.isPropertyAssignment(p) || ts.isShorthandPropertyAssignment(p)) && keyName(p) === key);

/**
 * True when some object in these sources has a `schema` option with a `response` key: inline, or `schema: x` / `schema: x.y` /
 * shorthand `schema` where `x` is a const object declared in any of the sources. Other `response` keys do not count.
 */
export function hasResponseSchema(sources: OutputFile[]): boolean {
  const all = sources.flatMap((f) => nodes(f.code, f.path));
  const consts = new Map<string, ts.ObjectLiteralExpression>();
  for (const n of all) {
    const init = ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.initializer ? unwrap(n.initializer) : undefined;
    if (init && ts.isObjectLiteralExpression(init)) consts.set((n as ts.VariableDeclaration).name.getText(), init);
  }
  const resolve = (e: ts.Node): ts.ObjectLiteralExpression | undefined => {
    const v = unwrap(e);
    if (ts.isObjectLiteralExpression(v)) return v;
    if (ts.isIdentifier(v)) return consts.get(v.text);
    if (ts.isPropertyAccessExpression(v)) {
      // `schemas.get`: the entry `get` of a const object.
      const entry = resolve(v.expression)?.properties.find((p) => keyName(p) === v.name.text);
      return entry && ts.isPropertyAssignment(entry) ? resolve(entry.initializer) : entry && ts.isShorthandPropertyAssignment(entry) ? consts.get(v.name.text) : undefined;
    }
    return undefined;
  };
  return all.some((n) => {
    if (!ts.isObjectLiteralExpression(n)) return false;
    return n.properties.some((p) => {
      const value = ts.isPropertyAssignment(p) && keyName(p) === "schema" ? resolve(p.initializer) : ts.isShorthandPropertyAssignment(p) && keyName(p) === "schema" ? consts.get("schema") : undefined;
      return !!value && hasKey(value, "response");
    });
  });
}

/** Runs every check. A check that throws is a failed check; the message is its evidence, the others still run. */
export function runCodeChecks(checks: CodeCheck[], output: string): { practice: string; passed: boolean; evidence: string }[] {
  return checks.map((k) => {
    try {
      return { practice: `[code] ${k.name}`, passed: k.passed(output), evidence: "" };
    } catch (e) {
      return { practice: `[code] ${k.name}`, passed: false, evidence: `check threw: ${e instanceof Error ? e.message : String(e)}` };
    }
  });
}
