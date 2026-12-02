import { describe, expect, it } from "vitest";
import {
  MEMORY_MAX_ENTRIES_PER_SECTION,
  applyMemoryOps,
  parseMemoryFile,
  type MemoryOp,
} from "../../src/core/memory-file";

const TITLE = "Memoria de ideas/maca";

const SAMPLE = [
  `# ${TITLE}`,
  "",
  "Texto libre que la persona escribió arriba.",
  "",
  "## Decisiones",
  "- Elegimos AGENTS.md como archivo de carpeta. <!-- m:01AAAAAAAAAAAAAAAAAAAAAAAA -->",
  "- Escrito a mano, sin id.",
  "",
  "## Decisión pendiente",
  "- ¿Usamos Laya o un clasificador simple? <!-- m:01CCCCCCCCCCCCCCCCCCCCCCCC -->",
  "",
  "## Notas sueltas de la persona",
  "- Esta sección no es conocida y debe quedar intacta.",
  "",
  "## Correcciones de la persona",
  "",
].join("\n");

function idOf(md: string, kind: "memory" | "persona", text: string): string {
  const entry = parseMemoryFile(md, kind).entries.find((e) => e.text === text);
  if (!entry?.id) throw new Error(`no hay entrada con texto: ${text}`);
  return entry.id;
}

describe("parseMemoryFile", () => {
  it("lee el título, las entradas con id y las viñetas escritas a mano", () => {
    const parsed = parseMemoryFile(SAMPLE, "memory");

    expect(parsed.title).toBe(TITLE);
    expect(parsed.entries).toEqual([
      {
        id: "01AAAAAAAAAAAAAAAAAAAAAAAA",
        section: "decisiones",
        text: "Elegimos AGENTS.md como archivo de carpeta.",
      },
      { id: null, section: "decisiones", text: "Escrito a mano, sin id." },
      {
        id: "01CCCCCCCCCCCCCCCCCCCCCCCC",
        section: "pendiente",
        text: "¿Usamos Laya o un clasificador simple?",
      },
    ]);
  });

  it("deja fuera de las entradas el texto que no está en una sección conocida", () => {
    const parsed = parseMemoryFile(SAMPLE, "memory");

    expect(parsed.extra).toContain("Texto libre que la persona escribió arriba.");
    expect(parsed.extra).toContain("## Notas sueltas de la persona");
    expect(parsed.extra).toContain("Esta sección no es conocida y debe quedar intacta.");
    expect(parsed.extra).not.toContain("Elegimos AGENTS.md");
  });

  it("usa las secciones de persona con sus encabezados", () => {
    const persona = [
      "# Persona",
      "## Cómo aprende",
      "- Con ejemplos cortos. <!-- m:01BBBBBBBBBBBBBBBBBBBBBBBB -->",
      "## Tono preferido",
      "- Directo.",
    ].join("\n");

    const parsed = parseMemoryFile(persona, "persona");

    expect(parsed.entries).toEqual([
      { id: "01BBBBBBBBBBBBBBBBBBBBBBBB", section: "aprende", text: "Con ejemplos cortos." },
      { id: null, section: "tono", text: "Directo." },
    ]);
  });
});

describe("applyMemoryOps: serialización", () => {
  it("aplicar cero operaciones devuelve el mismo texto byte a byte", () => {
    const result = applyMemoryOps(SAMPLE, "memory", [], TITLE);

    expect(result.md).toBe(SAMPLE);
    expect(result.applied).toBe(0);
    expect(result.rejected).toEqual([]);
  });

  it("conserva los finales de línea \\r\\n al añadir una entrada", () => {
    const crlf = SAMPLE.replace(/\n/g, "\r\n");

    const result = applyMemoryOps(
      crlf,
      "memory",
      [{ op: "add", section: "decisiones", text: "Nueva decisión." }],
      TITLE,
    );

    expect(result.applied).toBe(1);
    expect(result.md).toContain("- Nueva decisión. <!-- m:");
    expect(result.md.replace(/\r\n/g, "")).not.toContain("\n");
    expect(result.md.split("\r\n").length).toBe(crlf.split("\r\n").length + 1);
  });

  it("crea el archivo con título y secciones vacías si no existe", () => {
    const result = applyMemoryOps("", "memory", [], TITLE);
    const parsed = parseMemoryFile(result.md, "memory");

    expect(parsed.title).toBe(TITLE);
    expect(parsed.entries).toEqual([]);
    expect(result.md).toContain("## Decisiones");
    expect(result.md).toContain("## Decisión pendiente");
    expect(result.md).toContain("## Ya explicado");
    expect(result.md).toContain("## Correcciones de la persona");
    expect(applyMemoryOps(result.md, "memory", [], TITLE).md).toBe(result.md);
  });

  it("crea el archivo de persona con sus secciones", () => {
    const result = applyMemoryOps("", "persona", [], "Persona");

    expect(result.md).toContain("## Cómo aprende");
    expect(result.md).toContain("## Nivel por tema");
    expect(result.md).toContain("## Domina");
    expect(result.md).toContain("## Le cuesta");
    expect(result.md).toContain("## Tono preferido");
  });
});

describe("applyMemoryOps: add", () => {
  it("añade una viñeta con id nuevo en la sección indicada", () => {
    const result = applyMemoryOps(
      SAMPLE,
      "memory",
      [{ op: "add", section: "explicado", text: "Ya vimos el anclaje por prefijo." }],
      TITLE,
    );
    const parsed = parseMemoryFile(result.md, "memory");
    const added = parsed.entries.find((e) => e.text === "Ya vimos el anclaje por prefijo.");

    expect(result.applied).toBe(1);
    expect(result.rejected).toEqual([]);
    expect(added?.section).toBe("explicado");
    expect(added?.id).toMatch(/^[0-9A-Z]{26}$/);
  });

  it("rechaza una sección que no existe para ese archivo", () => {
    const result = applyMemoryOps(
      SAMPLE,
      "memory",
      [{ op: "add", section: "cuesta", text: "Algo." }],
      TITLE,
    );

    expect(result.applied).toBe(0);
    expect(result.rejected).toHaveLength(1);
    expect(result.rejected[0]?.reason).not.toBe("");
    expect(result.md).toBe(SAMPLE);
  });

  it("rechaza añadir a una sección llena y no cambia sus entradas", () => {
    const fill: MemoryOp[] = Array.from({ length: MEMORY_MAX_ENTRIES_PER_SECTION }, (_, i) => ({
      op: "add",
      section: "explicado",
      text: `Punto ${i + 1}.`,
    }));
    const full = applyMemoryOps(SAMPLE, "memory", fill, TITLE);
    expect(full.applied).toBe(MEMORY_MAX_ENTRIES_PER_SECTION);

    const overflow = applyMemoryOps(
      full.md,
      "memory",
      [{ op: "add", section: "explicado", text: "Una más." }],
      TITLE,
    );
    const explained = parseMemoryFile(overflow.md, "memory").entries.filter(
      (e) => e.section === "explicado",
    );

    expect(overflow.applied).toBe(0);
    expect(overflow.rejected[0]?.reason).not.toBe("");
    expect(overflow.md).toBe(full.md);
    expect(explained).toHaveLength(MEMORY_MAX_ENTRIES_PER_SECTION);
  });

  it("rechaza texto vacío o con saltos de línea", () => {
    const result = applyMemoryOps(
      SAMPLE,
      "memory",
      [
        { op: "add", section: "decisiones", text: "" },
        { op: "add", section: "decisiones", text: "dos\nlíneas" },
      ],
      TITLE,
    );

    expect(result.applied).toBe(0);
    expect(result.rejected).toHaveLength(2);
    expect(result.md).toBe(SAMPLE);
  });
});

describe("applyMemoryOps: update y delete", () => {
  it("actualiza el texto de una entrada conservando su id y el resto del archivo", () => {
    const id = idOf(SAMPLE, "memory", "Elegimos AGENTS.md como archivo de carpeta.");

    const result = applyMemoryOps(
      SAMPLE,
      "memory",
      [{ op: "update", id, text: "Elegimos AGENTS.md por carpeta." }],
      TITLE,
    );
    const parsed = parseMemoryFile(result.md, "memory");

    expect(result.applied).toBe(1);
    expect(parsed.entries.find((e) => e.id === id)?.text).toBe("Elegimos AGENTS.md por carpeta.");
    expect(result.md.replace(/^- Elegimos AGENTS.md por carpeta\..*$/m, "")).toBe(
      SAMPLE.replace(/^- Elegimos AGENTS.md como archivo de carpeta\..*$/m, ""),
    );
  });

  it("borra una entrada y deja el resto igual", () => {
    const id = idOf(SAMPLE, "memory", "¿Usamos Laya o un clasificador simple?");

    const result = applyMemoryOps(SAMPLE, "memory", [{ op: "delete", id }], TITLE);
    const parsed = parseMemoryFile(result.md, "memory");

    expect(result.applied).toBe(1);
    expect(parsed.entries.some((e) => e.id === id)).toBe(false);
    expect(result.md).toBe(
      SAMPLE.replace("- ¿Usamos Laya o un clasificador simple? <!-- m:01CCCCCCCCCCCCCCCCCCCCCCCC -->\n", ""),
    );
  });

  it("rechaza actualizar o borrar un id que no existe", () => {
    const result = applyMemoryOps(
      SAMPLE,
      "memory",
      [
        { op: "update", id: "NOEXISTE000000000000000000", text: "Nada." },
        { op: "delete", id: "NOEXISTE000000000000000000" },
      ],
      TITLE,
    );

    expect(result.applied).toBe(0);
    expect(result.rejected).toHaveLength(2);
    expect(result.md).toBe(SAMPLE);
  });

  it("no puede tocar una viñeta escrita a mano: no tiene id con el que apuntarle", () => {
    const result = applyMemoryOps(
      SAMPLE,
      "memory",
      [{ op: "delete", id: "" }, { op: "update", id: "", text: "Cambio." }],
      TITLE,
    );

    expect(result.applied).toBe(0);
    expect(result.md).toContain("- Escrito a mano, sin id.");
  });

  it("un id ya borrado no se puede volver a borrar en el mismo lote", () => {
    const id = idOf(SAMPLE, "memory", "¿Usamos Laya o un clasificador simple?");

    const result = applyMemoryOps(
      SAMPLE,
      "memory",
      [{ op: "delete", id }, { op: "delete", id }],
      TITLE,
    );

    expect(result.applied).toBe(1);
    expect(result.rejected).toHaveLength(1);
  });
});

describe("applyMemoryOps: lo que la persona escribió", () => {
  it("las viñetas a mano y el texto extra quedan intactos tras añadir, actualizar y borrar", () => {
    const id = idOf(SAMPLE, "memory", "Elegimos AGENTS.md como archivo de carpeta.");

    const result = applyMemoryOps(
      SAMPLE,
      "memory",
      [
        { op: "add", section: "decisiones", text: "Nueva." },
        { op: "update", id, text: "Cambiada." },
        { op: "delete", id: idOf(SAMPLE, "memory", "¿Usamos Laya o un clasificador simple?") },
      ],
      TITLE,
    );

    expect(result.applied).toBe(3);
    expect(result.md).toContain("- Escrito a mano, sin id.\n");
    expect(result.md).toContain("## Notas sueltas de la persona\n- Esta sección no es conocida y debe quedar intacta.\n");
    expect(parseMemoryFile(result.md, "memory").extra).toBe(parseMemoryFile(SAMPLE, "memory").extra);
  });
});
