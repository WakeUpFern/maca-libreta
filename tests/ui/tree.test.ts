import { describe, expect, it } from "vitest";
import { buildTree, noteTitle, toNotePath } from "../../src/app/(ui)/tree";

describe("buildTree", () => {
  it("agrupa notas en carpetas implícitas, carpetas primero y en orden alfabético", () => {
    const tree = buildTree(["zeta.md", "ideas/pendientes.md", "ideas/2026/plan.md", "alfa.md"]);
    expect(tree.map((node) => `${node.kind}:${node.name}`)).toEqual(["folder:ideas", "note:alfa", "note:zeta"]);
    const ideas = tree[0];
    expect(ideas?.kind === "folder" && ideas.children.map((node) => `${node.kind}:${node.path}`)).toEqual([
      "folder:ideas/2026",
      "note:ideas/pendientes.md",
    ]);
  });

  it("devuelve un árbol vacío sin notas", () => {
    expect(buildTree([])).toEqual([]);
  });
});

describe("noteTitle y toNotePath", () => {
  it("usa el nombre de archivo sin extensión como título", () => {
    expect(noteTitle("ideas/pendientes.md")).toBe("pendientes");
  });

  it("agrega .md solo cuando falta y recorta espacios y barras iniciales", () => {
    expect(toNotePath("  ideas/plan ")).toBe("ideas/plan.md");
    expect(toNotePath("/plan.md")).toBe("plan.md");
  });
});
