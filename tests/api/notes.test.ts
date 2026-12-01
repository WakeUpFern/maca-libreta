import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DELETE, GET as getNote, PUT as putNote } from "../../src/app/api/note/route";
import { POST as renameNote } from "../../src/app/api/note/rename/route";
import { PUT as putSettings } from "../../src/app/api/note/settings/route";
import { GET as listNotes, POST as createNote } from "../../src/app/api/notes/route";
import { NoteView } from "../../src/core/schemas";
import { notePath, openVault, request, type Vault } from "./helpers";

const run = promisify(execFile);
let vault: Vault;

beforeEach(async () => {
  vault = await openVault();
});
afterEach(() => vault.cleanup());

async function git(...args: string[]): Promise<string> {
  return (await run("git", args, { cwd: vault.dir })).stdout;
}

describe("notas por API", () => {
  it("AC1: POST /api/notes crea la nota con 201, archivo y commit del usuario", async () => {
    const response = await createNote(request("POST", "/api/notes", { path: "ideas/uno.md", content: "# Uno\n" }));
    expect(response.status).toBe(201);
    const view = NoteView.parse(await response.json());
    expect(view.path).toBe("ideas/uno.md");
    expect(await readFile(join(vault.dir, "ideas/uno.md"), "utf8")).toBe("# Uno\n");
    expect((await git("log", "-1", "--format=%an <%ae>|%s")).trim()).toBe("Fer <fer@example.com>|docs: crea ideas/uno.md");
  });

  it("POST /api/notes sobre una nota existente responde 409 already_exists", async () => {
    await createNote(request("POST", "/api/notes", { path: "a.md" }));
    const response = await createNote(request("POST", "/api/notes", { path: "a.md" }));
    expect(response.status).toBe(409);
    expect(((await response.json()) as { error: { code: string } }).error.code).toBe("already_exists");
  });

  it("rutas inválidas responden 400 con la forma de error", async () => {
    const response = await createNote(request("POST", "/api/notes", { path: "../fuera.md" }));
    expect(response.status).toBe(400);
    const body = (await response.json()) as { error: { code: string; message: string } };
    expect(body.error.code).toBe("invalid_request");
    const missing = await getNote(request("GET", "/api/note"));
    expect(missing.status).toBe(400);
  });

  it("JSON inválido responde 400 invalid_json", async () => {
    const response = await createNote(new Request("http://localhost/api/notes", { method: "POST", body: "{no" }));
    expect(response.status).toBe(400);
    expect(((await response.json()) as { error: { code: string } }).error.code).toBe("invalid_json");
  });

  it("GET /api/notes lista y GET /api/note devuelve la vista; nota inexistente es 404", async () => {
    await createNote(request("POST", "/api/notes", { path: "a.md", content: "hola" }));
    const list = (await (await listNotes(request("GET", "/api/notes"))).json()) as { notes: { path: string }[] };
    expect(list.notes.map((note) => note.path)).toEqual(["a.md"]);
    const view = NoteView.parse(await (await getNote(request("GET", `/api/note?path=${notePath("a.md")}`))).json());
    expect(view.content).toBe("hola");
    const missing = await getNote(request("GET", `/api/note?path=${notePath("nada.md")}`));
    expect(missing.status).toBe(404);
  });

  it("PUT /api/note con baseHash viejo responde 409 hash_mismatch y no escribe", async () => {
    const created = NoteView.parse(
      await (await createNote(request("POST", "/api/notes", { path: "a.md", content: "uno" }))).json(),
    );
    const ok = await putNote(request("PUT", `/api/note?path=${notePath("a.md")}`, { content: "dos", baseHash: created.hash }));
    expect(ok.status).toBe(200);
    const stale = await putNote(request("PUT", `/api/note?path=${notePath("a.md")}`, { content: "tres", baseHash: created.hash }));
    expect(stale.status).toBe(409);
    expect(((await stale.json()) as { error: { code: string } }).error.code).toBe("hash_mismatch");
    expect(await readFile(join(vault.dir, "a.md"), "utf8")).toBe("dos");
  });

  it("renombra y borra con commit del usuario", async () => {
    await createNote(request("POST", "/api/notes", { path: "a.md", content: "x" }));
    const renamed = await renameNote(request("POST", `/api/note/rename?path=${notePath("a.md")}`, { newPath: "b/c.md" }));
    expect(renamed.status).toBe(200);
    expect(NoteView.parse(await renamed.json()).path).toBe("b/c.md");
    const removed = await DELETE(request("DELETE", `/api/note?path=${notePath("b/c.md")}`));
    expect(removed.status).toBe(204);
    expect((await git("log", "-1", "--format=%s")).trim()).toBe("docs: borra b/c.md");
  });

  it("PUT /api/note/settings fusiona parcialmente y commitea solo settings.json", async () => {
    await createNote(request("POST", "/api/notes", { path: "a.md", content: "x" }));
    const response = await putSettings(request("PUT", `/api/note/settings?path=${notePath("a.md")}`, { mode: "write" }));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ version: 1, mode: "write", instructions: "" });
    expect((await git("show", "--name-only", "--format=", "HEAD")).trim()).toBe("a.md.meta/settings.json");
    const invalid = await putSettings(request("PUT", `/api/note/settings?path=${notePath("a.md")}`, { mode: "otro" }));
    expect(invalid.status).toBe(400);
  });
});
