import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GET, PUT } from "../../src/app/api/memory/route";
import { AppConfig } from "../../src/core/schemas";
import { CONFIG, openVault, request, type Vault } from "./helpers";

let vault: Vault;
beforeEach(async () => {
  vault = await openVault();
});
afterEach(() => vault.cleanup());

async function read(folder: string) {
  const response = await GET(request("GET", `/api/memory?folder=${encodeURIComponent(folder)}`));
  return { status: response.status, body: (await response.json()) as { memory: string | null; persona: string | null } };
}

describe("/api/memory", () => {
  it("GET devuelve null cuando no hay memoria ni perfil", async () => {
    expect(await read("clase")).toEqual({ status: 200, body: { memory: null, persona: null } });
  });

  it("PUT guarda la memoria de la carpeta y el perfil y GET los devuelve tal cual", async () => {
    const memory = "# Memoria\n\n## Decisiones\n- usar tablas <!-- m:01 -->\n";
    const persona = "# Perfil\n\n## Tono preferido\n- directo\n";
    expect((await PUT(request("PUT", "/api/memory", { kind: "memory", folder: "clase/uno", content: memory }))).status).toBe(200);
    expect((await PUT(request("PUT", "/api/memory", { kind: "persona", content: persona }))).status).toBe(200);
    expect((await read("clase/uno")).body).toEqual({ memory, persona });
    expect((await read("otra")).body).toEqual({ memory: null, persona });
    expect(await readFile(join(vault.dir, "clase/uno/.maca/memoria.md"), "utf8")).toBe(memory);
  });

  it("PUT con la carpeta raíz escribe .maca/memoria.md", async () => {
    await PUT(request("PUT", "/api/memory", { kind: "memory", folder: "", content: "raíz\n" }));
    expect(await readFile(join(vault.dir, ".maca/memoria.md"), "utf8")).toBe("raíz\n");
  });

  it("PUT rechaza con 400 cualquier otra ruta o campo", async () => {
    for (const body of [
      { path: "AGENTS.md", content: "x" },
      { kind: "memory", folder: "a", path: "../x", content: "x" },
      { kind: "config", content: "x" },
      { kind: "memory", folder: "../fuera", content: "x" },
      { kind: "memory", folder: ".oculta", content: "x" },
      { kind: "memory", folder: "/abs", content: "x" },
    ]) {
      expect((await PUT(request("PUT", "/api/memory", body))).status, JSON.stringify(body)).toBe(400);
    }
    expect((await GET(request("GET", "/api/memory?folder=..%2Fx"))).status).toBe(400);
  });

  it("el perfil no se commitea si la persona está fuera de git", async () => {
    vault.context.config = AppConfig.parse({ ...CONFIG, memory: { personaInGit: false } });
    const response = await PUT(request("PUT", "/api/memory", { kind: "persona", content: "# P\n" }));
    expect(await response.json()).toEqual({ sha: null });
    expect((await read("")).body.persona).toBe("# P\n");
  });
});
