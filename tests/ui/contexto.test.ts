import { describe, expect, it } from "vitest";
import {
  carpetaDe,
  esMemoria,
  PLANTILLA_CONTEXTO,
  rutaContexto,
} from "../../src/app/(ui)/contexto";
import { buildTree } from "../../src/app/(ui)/tree";

describe("contexto de carpeta", () => {
  it("la plantilla tiene las cuatro secciones", () => {
    expect(PLANTILLA_CONTEXTO.match(/^## .+$/gm)).toEqual(["## Objetivo", "## Público", "## Estilo", "## No tocar"]);
  });

  it("rutaContexto y carpetaDe son inversas para carpetas anidadas y la raíz", () => {
    expect(rutaContexto("clase/uno")).toBe("clase/uno/AGENTS.md");
    expect(rutaContexto("")).toBe("AGENTS.md");
    expect(carpetaDe("clase/uno/nota.md")).toBe("clase/uno");
    expect(carpetaDe("nota.md")).toBe("");
  });

  it("esMemoria reconoce solo el commit maca: memoria", () => {
    expect(esMemoria("maca: memoria")).toBe(true);
    expect(esMemoria("maca: memoria\n\nMemoria: algo")).toBe(true);
    expect(esMemoria("ai(edit): maca: memoria")).toBe(false);
  });
});

describe("buildTree con AGENTS.md", () => {
  it("pone AGENTS.md primero en su carpeta y lo marca como contexto", () => {
    const tree = buildTree(["clase/alfa.md", "clase/AGENTS.md", "clase/zeta.md", "AGENTS.md", "raiz.md"]);
    expect(tree.map((n) => n.path)).toEqual(["clase", "AGENTS.md", "raiz.md"]);
    const clase = tree[0];
    expect(clase?.kind === "folder" && clase.children.map((n) => n.path)).toEqual([
      "clase/AGENTS.md",
      "clase/alfa.md",
      "clase/zeta.md",
    ]);
    const agentes = tree[1];
    expect(agentes?.kind === "note" && agentes.contexto).toBe(true);
    expect(tree[2]?.kind === "note" && tree[2].contexto).toBe(false);
  });
});
