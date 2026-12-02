export type TreeNode =
  | { kind: "folder"; name: string; path: string; children: TreeNode[] }
  | { kind: "note"; name: string; path: string; contexto: boolean };

const byName = (a: TreeNode, b: TreeNode) => a.name.localeCompare(b.name, "es", { sensitivity: "base" });

export function buildTree(notePaths: readonly string[]): TreeNode[] {
  const root: TreeNode[] = [];
  for (const path of notePaths) {
    const parts = path.split("/");
    let level = root;
    let prefix = "";
    for (const part of parts.slice(0, -1)) {
      prefix = prefix === "" ? part : `${prefix}/${part}`;
      let folder = level.find((node) => node.kind === "folder" && node.name === part);
      if (!folder) {
        folder = { kind: "folder", name: part, path: prefix, children: [] };
        level.push(folder);
      }
      if (folder.kind === "folder") level = folder.children;
    }
    const file = parts[parts.length - 1] ?? path;
    level.push({ kind: "note", name: file.replace(/\.md$/, ""), path, contexto: file === "AGENTS.md" });
  }
  return sortTree(root);
}

function sortTree(nodes: TreeNode[]): TreeNode[] {
  const folders = nodes.filter((node) => node.kind === "folder").sort(byName);
  const notes = nodes
    .filter((node) => node.kind === "note")
    .sort((a, b) => Number(b.kind === "note" && b.contexto) - Number(a.kind === "note" && a.contexto) || byName(a, b));
  for (const folder of folders) {
    if (folder.kind === "folder") folder.children = sortTree(folder.children);
  }
  return [...folders, ...notes];
}

export function noteTitle(path: string): string {
  return (path.split("/").pop() ?? path).replace(/\.md$/, "");
}

export function toNotePath(input: string): string {
  const trimmed = input.trim().replace(/^\/+/, "");
  return trimmed.endsWith(".md") ? trimmed : `${trimmed}.md`;
}
