import { z } from "zod";
import { newUlid } from "./meta-file";

export const MemorySection = z.enum(["decisiones", "pendiente", "explicado", "correcciones"]);
export const PersonaSection = z.enum(["aprende", "nivel", "domina", "cuesta", "tono"]);
export type MemoryEntry = { id: string | null; section: string; text: string }; // id null = viñeta escrita a mano
export const MemoryOp = z.discriminatedUnion("op", [
  z.object({ op: z.literal("add"), section: z.string(), text: z.string().min(1).max(300) }),
  z.object({ op: z.literal("update"), id: z.string(), text: z.string().min(1).max(300) }),
  z.object({ op: z.literal("delete"), id: z.string() }),
]);
export type MemoryOp = z.infer<typeof MemoryOp>;
export type MemoryKind = "memory" | "persona";

export const MEMORY_MAX_ENTRIES_PER_SECTION = 20;

const SECTIONS: Record<MemoryKind, readonly { key: string; heading: string }[]> = {
  memory: [
    { key: "decisiones", heading: "Decisiones" },
    { key: "pendiente", heading: "Decisión pendiente" },
    { key: "explicado", heading: "Ya explicado" },
    { key: "correcciones", heading: "Correcciones de la persona" },
  ],
  persona: [
    { key: "aprende", heading: "Cómo aprende" },
    { key: "nivel", heading: "Nivel por tema" },
    { key: "domina", heading: "Domina" },
    { key: "cuesta", heading: "Le cuesta" },
    { key: "tono", heading: "Tono preferido" },
  ],
};

// Una línea del archivo con su final original (\n, \r\n, o vacío si es la última sin salto).
type Line = { text: string; eol: string };

type SectionSpan = { key: string; start: number; end: number };

type ScannedEntry = { index: number; section: string; id: string | null; text: string };

type Scan = { titleIndex: number; sections: SectionSpan[]; entries: ScannedEntry[] };

const BULLET = /^- (.+)$/;
const ID_COMMENT = /^(.+?) <!-- m:([0-9A-Za-z]{1,64}) -->$/;

function splitLines(md: string): Line[] {
  if (md === "") return [];
  return md.split(/(?<=\n)/).map((piece) => {
    const eol = piece.endsWith("\r\n") ? "\r\n" : piece.endsWith("\n") ? "\n" : "";
    return { text: piece.slice(0, piece.length - eol.length), eol };
  });
}

function serialize(lines: Line[]): string {
  return lines.map((line) => line.text + line.eol).join("");
}

function dominantEol(lines: Line[]): string {
  const crlf = lines.filter((line) => line.eol === "\r\n").length;
  const lf = lines.filter((line) => line.eol === "\n").length;
  return crlf > lf ? "\r\n" : "\n";
}

function headingOf(text: string): string | null {
  const match = /^## (.*)$/.exec(text);
  return match?.[1]?.trim() ?? null;
}

function scan(lines: Line[], kind: MemoryKind): Scan {
  const headings = lines.flatMap((line, index) => {
    const heading = headingOf(line.text);
    return heading === null ? [] : [{ index, heading }];
  });

  const sections: SectionSpan[] = [];
  for (const { index, heading } of headings) {
    const known = SECTIONS[kind].find((candidate) => candidate.heading === heading);
    if (!known || sections.some((span) => span.key === known.key)) continue;
    const next = headings.find((candidate) => candidate.index > index);
    sections.push({ key: known.key, start: index, end: next?.index ?? lines.length });
  }

  const entries: ScannedEntry[] = [];
  for (const span of sections) {
    for (let index = span.start + 1; index < span.end; index++) {
      const bullet = BULLET.exec(lines[index]?.text ?? "");
      if (!bullet?.[1]) continue;
      const withId = ID_COMMENT.exec(bullet[1]);
      if (withId?.[1] && withId[2]) {
        entries.push({ index, section: span.key, id: withId[2], text: withId[1] });
      } else {
        entries.push({ index, section: span.key, id: null, text: bullet[1] });
      }
    }
  }

  const titleIndex = lines.findIndex((line) => /^# /.test(line.text));
  return { titleIndex, sections, entries };
}

function templateLines(kind: MemoryKind, title: string): Line[] {
  const parts = [`# ${title}`, ""];
  for (const section of SECTIONS[kind]) parts.push(`## ${section.heading}`, "");
  return splitLines(parts.join("\n"));
}

function entryText(text: string, id: string): string {
  return `- ${text} <!-- m:${id} -->`;
}

function insertLine(lines: Line[], index: number, text: string): void {
  const eol = dominantEol(lines);
  const previous = lines[index - 1];
  if (previous && previous.eol === "") previous.eol = eol;
  lines.splice(index, 0, { text, eol });
}

function textProblem(text: string): string | null {
  if (text.trim() === "") return "el texto está vacío";
  if (/[\r\n]/.test(text)) return "el texto no puede tener saltos de línea";
  if (text.includes("<!--") || text.includes("-->")) return "el texto no puede contener marcas HTML";
  return null;
}

type StepResult = { ok: true; lines: Line[] } | { ok: false; reason: string };

function copyLines(lines: Line[]): Line[] {
  return lines.map((line) => ({ ...line }));
}

function applyAdd(lines: Line[], kind: MemoryKind, sectionKey: string, text: string): StepResult {
  const known = SECTIONS[kind].find((candidate) => candidate.key === sectionKey);
  if (!known) return { ok: false, reason: `sección desconocida: ${sectionKey}` };
  const problem = textProblem(text);
  if (problem) return { ok: false, reason: problem };

  const work = copyLines(lines);
  if (!scan(work, kind).sections.some((span) => span.key === known.key)) {
    const last = work[work.length - 1];
    if (last && last.text !== "") insertLine(work, work.length, "");
    insertLine(work, work.length, `## ${known.heading}`);
  }

  const current = scan(work, kind);
  const span = current.sections.find((candidate) => candidate.key === known.key);
  if (!span) return { ok: false, reason: `no se pudo crear la sección: ${known.heading}` };

  const inSection = current.entries.filter((entry) => entry.section === known.key);
  if (inSection.length >= MEMORY_MAX_ENTRIES_PER_SECTION) {
    return { ok: false, reason: `sección llena: máximo ${MEMORY_MAX_ENTRIES_PER_SECTION} entradas` };
  }

  const usedIds = new Set(current.entries.map((entry) => entry.id));
  let id = newUlid();
  while (usedIds.has(id)) id = newUlid();

  const lastBullet = inSection.at(-1);
  const at = lastBullet ? lastBullet.index + 1 : span.start + 1;
  insertLine(work, at, entryText(text.trim(), id));
  return { ok: true, lines: work };
}

function applyUpdate(lines: Line[], kind: MemoryKind, id: string, text: string): StepResult {
  const target = scan(lines, kind).entries.find((entry) => entry.id === id);
  if (!target) return { ok: false, reason: `id inexistente: ${id}` };
  const problem = textProblem(text);
  if (problem) return { ok: false, reason: problem };

  const work = copyLines(lines);
  const line = work[target.index];
  if (!line) return { ok: false, reason: `id inexistente: ${id}` };
  line.text = entryText(text.trim(), id);
  return { ok: true, lines: work };
}

function applyDelete(lines: Line[], kind: MemoryKind, id: string): StepResult {
  const target = scan(lines, kind).entries.find((entry) => entry.id === id);
  if (!target) return { ok: false, reason: `id inexistente: ${id}` };

  const work = copyLines(lines);
  work.splice(target.index, 1);
  return { ok: true, lines: work };
}

function applyOne(lines: Line[], kind: MemoryKind, op: MemoryOp): StepResult {
  switch (op.op) {
    case "add":
      return applyAdd(lines, kind, op.section, op.text);
    case "update":
      return applyUpdate(lines, kind, op.id, op.text);
    case "delete":
      return applyDelete(lines, kind, op.id);
  }
}

export function parseMemoryFile(
  md: string,
  kind: MemoryKind,
): { title: string; entries: MemoryEntry[]; extra: string } {
  const lines = splitLines(md);
  const { titleIndex, sections, entries } = scan(lines, kind);

  const inside = new Set<number>();
  if (titleIndex >= 0) inside.add(titleIndex);
  for (const span of sections) {
    for (let index = span.start; index < span.end; index++) inside.add(index);
  }
  const extra = lines
    .filter((_, index) => !inside.has(index))
    .map((line) => line.text + line.eol)
    .join("");

  const title = titleIndex >= 0 ? (lines[titleIndex]?.text.slice(2) ?? "") : "";
  return {
    title,
    entries: entries.map(({ id, section, text }) => ({ id, section, text })),
    extra,
  };
}

export function applyMemoryOps(
  md: string,
  kind: MemoryKind,
  ops: MemoryOp[],
  title: string,
): { md: string; applied: number; rejected: { op: MemoryOp; reason: string }[] } {
  let lines = md.trim() === "" ? templateLines(kind, title) : splitLines(md);
  let applied = 0;
  const rejected: { op: MemoryOp; reason: string }[] = [];

  for (const op of ops) {
    const parsed = MemoryOp.safeParse(op);
    if (!parsed.success) {
      rejected.push({ op, reason: parsed.error.issues[0]?.message ?? "operación inválida" });
      continue;
    }
    const result = applyOne(lines, kind, parsed.data);
    if (result.ok) {
      lines = result.lines;
      applied++;
    } else {
      rejected.push({ op, reason: result.reason });
    }
  }

  return { md: serialize(lines), applied, rejected };
}
