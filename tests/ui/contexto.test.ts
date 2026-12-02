import { describe, expect, it } from "vitest";
import type { TurnEvent } from "../../src/core/agent/events";
import {
  carpetaDe,
  contextoLeido,
  esMemoria,
  PLANTILLA_CONTEXTO,
  rutaContexto,
  textoContextoLeido,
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

  it("textoContextoLeido concuerda en singular y plural", () => {
    expect(textoContextoLeido(1)).toBe("Leyó 1 archivo de contexto");
    expect(textoContextoLeido(3)).toBe("Leyó 3 archivos de contexto");
  });

  it("contextoLeido junta las rutas y marca recortado si alguna fuente se recortó", () => {
    const evento: Extract<TurnEvent, { type: "context.loaded" }> = {
      type: "context.loaded",
      turnId: "t",
      totalBytes: 10,
      sources: [
        { kind: "folder", path: "a/AGENTS.md", truncated: false },
        { kind: "memory", path: "a/.maca/memoria.md", truncated: true },
      ],
    };
    expect(contextoLeido(evento)).toEqual({ rutas: ["a/AGENTS.md", "a/.maca/memoria.md"], recortado: true });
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
