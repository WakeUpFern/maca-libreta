import { mkdtemp, rm, symlink, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  InvalidPathError,
  isNotePath,
  metaDirOf,
  normalizeNotePath,
  resolveInVault,
} from "../../src/core/paths";

describe("normalizeNotePath", () => {
  it.each([
    ["../x.md", "traversal con .."],
    ["/x.md", "ruta absoluta"],
    ["a//b.md", "segmento vacío"],
    [".oculta/x.md", "segmento que empieza con punto"],
    ["a/.x.md", "nombre que empieza con punto"],
    ["x.txt", "no termina en .md"],
    ["a.md.meta/x.md", "dentro de una carpeta .meta"],
    ["a/./b.md", "segmento ."],
    ["a/b.md/", "segmento final vacío"],
    ["", "vacía"],
  ])("rechaza %s (%s)", (input) => {
    expect(() => normalizeNotePath(input)).toThrow(InvalidPathError);
  });

  it("rechaza una ruta de 256 bytes y acepta una de 255", () => {
    const max = `${"x".repeat(252)}.md`;
    const tooLong = `${"x".repeat(253)}.md`;
    expect(Buffer.byteLength(max, "utf8")).toBe(255);
    expect(Buffer.byteLength(tooLong, "utf8")).toBe(256);
    expect(normalizeNotePath(max)).toBe(max);
    expect(() => normalizeNotePath(tooLong)).toThrow(InvalidPathError);
  });

  it("normaliza a NFC y valida los bytes ya normalizados", () => {
    const nfd = "notas/Ideas café.md";
    const nfc = "notas/Ideas café.md";
    expect(normalizeNotePath(nfd)).toBe(nfc);
  });

  it("mide el límite en bytes tras NFC, no antes", () => {
    // 84 "é" en NFD ocupan 3 bytes cada una (255 con ".md"), pero en NFC son 2 (171).
    const nfd = `${"é".repeat(84)}.md`;
    expect(Buffer.byteLength(nfd, "utf8")).toBe(255);
    expect(normalizeNotePath(nfd)).toBe(`${"é".repeat(84)}.md`);
  });

  it("acepta una ruta de carpetas anidadas", () => {
    expect(normalizeNotePath("ideas/app-de-notas.md")).toBe("ideas/app-de-notas.md");
  });
});

describe("isNotePath", () => {
  it("acepta notas y rechaza .notes-app, carpetas .meta y otros archivos", () => {
    expect(isNotePath("ideas/app.md")).toBe(true);
    expect(isNotePath(".notes-app/config.json")).toBe(false);
    expect(isNotePath("ideas/app.md.meta/comments.json")).toBe(false);
    expect(isNotePath("ideas/app.md.meta/drawings/d_01.svg")).toBe(false);
    expect(isNotePath("x.txt")).toBe(false);
  });
});

describe("metaDirOf", () => {
  it("agrega .meta a la ruta de la nota", () => {
    expect(metaDirOf("a/b.md")).toBe("a/b.md.meta");
  });
});

describe("resolveInVault", () => {
  let vault: string;
  let outside: string;

  beforeEach(async () => {
    vault = await mkdtemp(join(tmpdir(), "maca-vault-"));
    outside = await mkdtemp(join(tmpdir(), "maca-outside-"));
  });

  afterEach(async () => {
    await rm(vault, { recursive: true, force: true });
    await rm(outside, { recursive: true, force: true });
  });

  it("devuelve una ruta absoluta dentro del vault, aunque la carpeta no exista", async () => {
    const resolved = await resolveInVault(vault, "ideas/nueva/app.md");
    expect(resolved).toBe(join(vault, "ideas", "nueva", "app.md"));
  });

  it("rechaza una ruta de nota inválida antes de tocar el disco", async () => {
    await expect(resolveInVault(vault, "../fuera.md")).rejects.toBeInstanceOf(InvalidPathError);
  });

  it("rechaza un directorio dentro del vault que es symlink hacia fuera", async () => {
    await symlink(outside, join(vault, "enlace"));
    const error = await resolveInVault(vault, "enlace/x.md").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(InvalidPathError);
    expect((error as InvalidPathError).code).toBe("invalid_path");
  });

  it("rechaza un archivo dentro del vault que es symlink hacia fuera", async () => {
    const secret = join(outside, "secreto.md");
    await writeFile(secret, "x");
    await symlink(secret, join(vault, "nota.md"));
    await expect(resolveInVault(vault, "nota.md")).rejects.toBeInstanceOf(InvalidPathError);
  });

  it("rechaza un symlink colgante dentro del vault", async () => {
    await symlink(join(outside, "no-existe.md"), join(vault, "colgante.md"));
    await expect(resolveInVault(vault, "colgante.md")).rejects.toBeInstanceOf(InvalidPathError);
  });

  it("acepta un symlink de directorio que apunta a otro lugar del mismo vault", async () => {
    await mkdir(join(vault, "real"));
    await symlink(join(vault, "real"), join(vault, "alias"));
    await expect(resolveInVault(vault, "alias/x.md")).resolves.toBe(join(vault, "alias", "x.md"));
  });
});
