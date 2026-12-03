import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { normalizeForSearch, searchNotes } from "../../src/core/search";
import { type NotesRepo, type Person, openNotesRepo } from "../../src/core/notes-repo";

const USER: Person = { name: "Fer", email: "fer@example.com" };

let dir: string;
let repo: NotesRepo;

async function write(rel: string, content: string): Promise<void> {
  await mkdir(dirname(join(dir, rel)), { recursive: true });
  await writeFile(join(dir, rel), content, "utf8");
}

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "maca-search-"));
  repo = await openNotesRepo({ dir, user: USER, autosaveCommitSeconds: 3600, hasClaude: () => false });
});

afterEach(async () => {
  await repo.close();
  await rm(dir, { recursive: true, force: true });
});

describe("normalizeForSearch", () => {
  it("quita diacríticos y pasa a minúsculas", () => {
    expect(normalizeForSearch("Café Ñandú")).toBe("cafe nandu");
  });
});

describe("searchNotes", () => {
  it("encuentra sin distinguir mayúsculas ni acentos", async () => {
    await write("a.md", "Un Café cerca\n");
    await write("b.md", "Hoy CAFÉ otra vez\n");
    await write("c.md", "sin nada\n");

    const hits = await searchNotes(repo, "cafe");

    expect(hits.map((hit) => [hit.path, hit.line])).toEqual([
      ["a.md", 1],
      ["b.md", 1],
    ]);
  });

  it("no busca dentro de .meta/", async () => {
    await write("a.md", "nada aquí\n");
    await write(".meta/comments.json", '{"quote":"cafe"}\n');

    expect(await searchNotes(repo, "cafe")).toEqual([]);
  });

  it("ordena por ruta y línea, empezando en la línea 1", async () => {
    await write("b.md", "x cafe\ny\nz cafe\n");
    await write("a.md", "y\ncafe\n");

    const hits = await searchNotes(repo, "cafe");

    expect(hits.map((hit) => [hit.path, hit.line])).toEqual([
      ["a.md", 2],
      ["b.md", 1],
      ["b.md", 3],
    ]);
  });

  it("respeta limit, con 30 por defecto y tope de 100", async () => {
    const lines = Array.from({ length: 150 }, (_, i) => `cafe ${i}`).join("\n");
    await write("muchas.md", lines);

    expect(await searchNotes(repo, "cafe", { limit: 2 })).toHaveLength(2);
    expect(await searchNotes(repo, "cafe")).toHaveLength(30);
    expect(await searchNotes(repo, "cafe", { limit: 1000 })).toHaveLength(100);
  });

  it("devuelve la línea completa si mide hasta 200 caracteres", async () => {
    const line = `${"a".repeat(90)}cafe${"b".repeat(90)}`;
    await write("corta.md", `${line}\n`);

    const [hit] = await searchNotes(repo, "cafe");

    expect(hit?.snippet).toBe(line);
  });

  it("recorta una línea de 1000 caracteres a un snippet de máximo 202 que contiene la coincidencia", async () => {
    const line = `${"a".repeat(500)}CAFÉ${"b".repeat(495)}`;
    await write("larga.md", `${line}\n`);

    const [hit] = await searchNotes(repo, "cafe");

    expect(hit?.snippet.length).toBeLessThanOrEqual(202);
    expect(hit?.snippet).toContain("CAFÉ");
    expect(hit?.snippet.startsWith("…")).toBe(true);
    expect(hit?.snippet.endsWith("…")).toBe(true);
  });

  it("devuelve [] para consulta vacía, solo espacios o de más de 200 caracteres", async () => {
    await write("a.md", "cafe\n");

    expect(await searchNotes(repo, "")).toEqual([]);
    expect(await searchNotes(repo, "   ")).toEqual([]);
    expect(await searchNotes(repo, "c".repeat(201))).toEqual([]);
  });
});
