import { describe, expect, it } from "vitest";
import {
  CONTEXT_MAX_BYTES,
  contextChain,
  loadInheritedContext,
  renderInheritedContext,
} from "../../src/core/context-files";

function vault(files: Record<string, string>) {
  const reads: string[] = [];
  const read = async (relPath: string): Promise<string | null> => {
    reads.push(relPath);
    return files[relPath] ?? null;
  };
  return { read, reads };
}

const bytes = (text: string) => new TextEncoder().encode(text).length;

describe("contextChain", () => {
  it("para una nota en la raíz: persona, AGENTS.md raíz y memoria raíz", () => {
    expect(contextChain("diseno.md")).toEqual([
      { kind: "persona", path: ".notes-app/persona.md" },
      { kind: "folder", path: "AGENTS.md" },
      { kind: "memory", path: ".maca/memoria.md" },
    ]);
  });

  it("para una nota a un nivel: AGENTS.md raíz, AGENTS.md de la carpeta y su memoria", () => {
    expect(contextChain("ideas/diseno.md")).toEqual([
      { kind: "persona", path: ".notes-app/persona.md" },
      { kind: "folder", path: "AGENTS.md" },
      { kind: "folder", path: "ideas/AGENTS.md" },
      { kind: "memory", path: "ideas/.maca/memoria.md" },
    ]);
  });

  it("para una nota a tres niveles, solo la memoria de su carpeta y en orden de lejos a cerca", () => {
    expect(contextChain("ideas/maca/diseno.md")).toEqual([
      { kind: "persona", path: ".notes-app/persona.md" },
      { kind: "folder", path: "AGENTS.md" },
      { kind: "folder", path: "ideas/AGENTS.md" },
      { kind: "folder", path: "ideas/maca/AGENTS.md" },
      { kind: "memory", path: "ideas/maca/.maca/memoria.md" },
    ]);
  });

  it("omite el AGENTS.md que es la propia nota", () => {
    expect(contextChain("ideas/AGENTS.md").map((e) => e.path)).toEqual([
      ".notes-app/persona.md",
      "AGENTS.md",
      "ideas/.maca/memoria.md",
    ]);
  });
});

describe("loadInheritedContext", () => {
  it("omite las fuentes que no existen", async () => {
    const { read } = vault({
      "ideas/maca/AGENTS.md": "carpeta",
      "ideas/maca/.maca/memoria.md": "memoria",
    });
    const ctx = await loadInheritedContext("ideas/maca/diseno.md", read);
    expect(ctx.sources.map((s) => s.path)).toEqual([
      "ideas/maca/AGENTS.md",
      "ideas/maca/.maca/memoria.md",
    ]);
    expect(ctx.sources.map((s) => s.kind)).toEqual(["folder", "memory"]);
    expect(ctx.truncated).toBe(false);
    expect(ctx.totalBytes).toBe(bytes("carpeta") + bytes("memoria"));
  });

  it("no incluye dos veces el AGENTS.md que es la propia nota", async () => {
    const { read, reads } = vault({ "ideas/AGENTS.md": "propio", "AGENTS.md": "raiz" });
    const ctx = await loadInheritedContext("ideas/AGENTS.md", read);
    expect(reads.filter((p) => p === "ideas/AGENTS.md")).toEqual([]);
    expect(ctx.sources).toEqual([
      { kind: "folder", path: "AGENTS.md", content: "raiz", truncated: false },
    ]);
  });

  it("sin ninguna fuente devuelve lista vacía", async () => {
    const { read } = vault({});
    const ctx = await loadInheritedContext("diseno.md", read);
    expect(ctx).toEqual({ sources: [], totalBytes: 0, truncated: false });
  });

  it("con la persona de 20 KB, la memoria y el AGENTS.md cercano quedan completos y la persona se recorta", async () => {
    const persona = "p".repeat(20 * 1024);
    const cercano = "c".repeat(1000);
    const memoria = "m".repeat(2000);
    const { read } = vault({
      ".notes-app/persona.md": persona,
      "ideas/AGENTS.md": cercano,
      "ideas/.maca/memoria.md": memoria,
    });
    const ctx = await loadInheritedContext("ideas/diseno.md", read);

    const byPath = Object.fromEntries(ctx.sources.map((s) => [s.path, s]));
    expect(byPath["ideas/AGENTS.md"]).toEqual({
      kind: "folder",
      path: "ideas/AGENTS.md",
      content: cercano,
      truncated: false,
    });
    expect(byPath["ideas/.maca/memoria.md"]).toEqual({
      kind: "memory",
      path: "ideas/.maca/memoria.md",
      content: memoria,
      truncated: false,
    });
    const recortada = byPath[".notes-app/persona.md"];
    expect(recortada?.truncated).toBe(true);
    expect(recortada?.content).toBe("p".repeat(CONTEXT_MAX_BYTES - cercano.length - memoria.length));
    expect(ctx.truncated).toBe(true);
    expect(ctx.totalBytes).toBe(CONTEXT_MAX_BYTES);
  });

  it("recorta la raíz solo después de agotar la persona", async () => {
    const { read } = vault({
      ".notes-app/persona.md": "x".repeat(100),
      "AGENTS.md": "r".repeat(50),
    });
    const ctx = await loadInheritedContext("diseno.md", read, 120);
    expect(ctx.sources).toEqual([
      { kind: "persona", path: ".notes-app/persona.md", content: "x".repeat(70), truncated: true },
      { kind: "folder", path: "AGENTS.md", content: "r".repeat(50), truncated: false },
    ]);
    expect(ctx.totalBytes).toBe(120);
  });

  it("una fuente que se recorta por completo no aparece, y el total queda marcado como recortado", async () => {
    const { read } = vault({
      ".notes-app/persona.md": "x".repeat(100),
      "AGENTS.md": "r".repeat(50),
    });
    const ctx = await loadInheritedContext("diseno.md", read, 40);
    expect(ctx.sources.map((s) => s.path)).toEqual(["AGENTS.md"]);
    expect(ctx.sources[0]?.content).toBe("r".repeat(40));
    expect(ctx.sources[0]?.truncated).toBe(true);
    expect(ctx.truncated).toBe(true);
    expect(ctx.totalBytes).toBe(40);
  });

  it("recorta por bytes sin partir un carácter multibyte", async () => {
    // "é" ocupa 2 bytes y "😀" 4: cualquier corte impar cae dentro de un carácter.
    const persona = "é😀".repeat(20);
    const { read } = vault({ ".notes-app/persona.md": persona });
    const ctx = await loadInheritedContext("diseno.md", read, 31);
    const [fuente] = ctx.sources;
    expect(fuente?.truncated).toBe(true);
    expect(fuente?.content).not.toContain("�");
    expect(persona.startsWith(fuente?.content ?? "\u0000")).toBe(true);
    expect(bytes(fuente?.content ?? "")).toBeLessThanOrEqual(31);
    expect(ctx.totalBytes).toBe(bytes(fuente?.content ?? ""));
  });
});

describe("renderInheritedContext", () => {
  it("devuelve cadena vacía sin fuentes", () => {
    expect(renderInheritedContext({ sources: [], totalBytes: 0, truncated: false })).toBe("");
  });

  it("produce un bloque <contexto> por fuente, en orden", async () => {
    const { read } = vault({
      ".notes-app/persona.md": "Tono directo.",
      "ideas/AGENTS.md": "Carpeta de ideas.",
      "ideas/.maca/memoria.md": "Ya se explicó el índice.",
    });
    const ctx = await loadInheritedContext("ideas/diseno.md", read);
    expect(renderInheritedContext(ctx)).toBe(
      [
        '<contexto origen=".notes-app/persona.md">',
        "Tono directo.",
        "</contexto>",
        "",
        '<contexto origen="ideas/AGENTS.md">',
        "Carpeta de ideas.",
        "</contexto>",
        "",
        '<contexto origen="ideas/.maca/memoria.md">',
        "Ya se explicó el índice.",
        "</contexto>",
      ].join("\n"),
    );
  });
});
