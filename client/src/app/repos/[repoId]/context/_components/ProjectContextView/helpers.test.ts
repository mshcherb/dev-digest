import { describe, it, expect } from "vitest";
import { buildTree, comparePaths, errorKey, type TreeNode } from "./helpers";

const flat = (nodes: TreeNode[]): string[] =>
  nodes.flatMap((n) => (n.kind === "file" ? [n.path] : flat(n.children)));

describe("buildTree", () => {
  it("AC-34: buildTree orders B.md, a.md, docs/Z.md, docs/a.md by code point", () => {
    const tree = buildTree(["docs/a.md", "a.md", "docs/Z.md", "B.md"]);
    expect(flat(tree)).toEqual(["B.md", "a.md", "docs/Z.md", "docs/a.md"]);
    expect(comparePaths("B.md", "a.md")).toBe(-1);
  });

  it("groups files under their folders", () => {
    const tree = buildTree(["server/docs/b.MD", "specs/a.md", "specs/x/c.md"]);
    expect(tree.map((n) => n.name)).toEqual(["server", "specs"]);
    expect(tree[1]!.children.map((n) => [n.kind, n.name])).toEqual([
      ["file", "a.md"],
      ["dir", "x"],
    ]);
  });

  it("keeps a file and a folder with the same prefix in server path order", () => {
    expect(flat(buildTree(["docs/x.md", "docs.md"]))).toEqual(["docs.md", "docs/x.md"]);
  });
});

describe("errorKey", () => {
  it("maps known codes and falls back", () => {
    expect(errorKey({ code: "repo_not_cloned" })).toBe("repo_not_cloned");
    expect(errorKey({ code: "repo_clone_unreadable" })).toBe("repo_clone_unreadable");
    expect(errorKey(new Error("x"))).toBe("generic");
  });
});
