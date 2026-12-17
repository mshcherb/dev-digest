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
/** A line that holds nothing but a path: `### path`, `**path**`, `1. path (new)`. Prose that mentions one does not count. */
const PATH_LINE = new RegExp("^[#*\\d.\\s`/:-]*?(?:file:?\\s*)?[`*/\\s]*" + PATH + "[`*:\\s]*(?:\\([^)]*\\))?[`*:\\s]*$", "i");

/**
 * Fenced blocks that name their file: in a comment on the first line, as FILE_FORMAT asks, or alone on the line
 * right above the block, where models also put it. Other blocks are prose examples.
 */
export function outputFiles(output: string): OutputFile[] {
  const files: OutputFile[] = [];
  let block: { above: string; code: string[] } | null = null;
  let above = "";
  for (const line of output.split("\n")) {
    if (/^\s*```/.test(line)) {
      if (!block) block = { above, code: [] };
      else {
        const code = block.code.join("\n").trimStart();
        const path = code.match(PATH_COMMENT)?.[1] ?? block.above.match(PATH_LINE)?.[1];
        if (path) files.push({ path, code });
        block = null;
        above = "";
      }
    } else if (block) block.code.push(line);
    else if (line.trim()) above = line.trim();
  }
  return files;
}

export const stripComments = (code: string): string =>
  code.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:'"])\/\/[^\n]*/g, "$1");

/** Module specifiers of import / export-from / dynamic import, type-only ones included. */
export function importsOf(code: string): string[] {
  return [...stripComments(code).matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*)["']([^"']+)["']/g)].map((m) => m[1]);
}
