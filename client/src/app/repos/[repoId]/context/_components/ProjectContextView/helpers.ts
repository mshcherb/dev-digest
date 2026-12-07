/* Pure rules of the Project Context page. */

export interface TreeNode {
  kind: "dir" | "file";
  /** Last segment of the path. */
  name: string;
  /** Full repository-relative path (for a folder, without a trailing slash). */
  path: string;
  children: TreeNode[];
}

/** Plain code-point comparison: the same order as the server (`B.md` < `a.md` < `docs/Z.md`). */
export function comparePaths(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** A folder sorts as `name/`, so reading the tree top to bottom gives the server's path order. */
const sortKey = (n: TreeNode) => (n.kind === "dir" ? `${n.name}/` : n.name);

function sortNodes(nodes: TreeNode[]): void {
  nodes.sort((a, b) => comparePaths(sortKey(a), sortKey(b)));
  for (const n of nodes) sortNodes(n.children);
}

/** Folders and files for a list of document paths. */
export function buildTree(paths: readonly string[]): TreeNode[] {
  const root: TreeNode[] = [];
  for (const path of paths) {
    const segments = path.split("/");
    let level = root;
    segments.forEach((name, i) => {
      const isFile = i === segments.length - 1;
      const nodePath = segments.slice(0, i + 1).join("/");
      let node = level.find((n) => n.name === name && n.kind === (isFile ? "file" : "dir"));
      if (!node) {
        node = { kind: isFile ? "file" : "dir", name, path: nodePath, children: [] };
        level.push(node);
      }
      level = node.children;
    });
  }
  sortNodes(root);
  return root;
}

export type ListErrorKey = "repo_not_cloned" | "repo_clone_unreadable" | "generic";

/** Which message explains a failed load or rescan. */
export function errorKey(error: unknown): ListErrorKey {
  const code = (error as { code?: string } | null)?.code;
  return code === "repo_not_cloned" || code === "repo_clone_unreadable" ? code : "generic";
}
