import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GET as getAgentNote } from "../../src/app/api/agent/note/route";
import { GET as listAgentNotes, POST as createAgentNote } from "../../src/app/api/agent/notes/route";
import { POST as postOp } from "../../src/app/api/agent/op/route";
import { GET as search } from "../../src/app/api/agent/search/route";
import { POST as resolve } from "../../src/app/api/comment/resolve/route";
import { PUT as putSettings } from "../../src/app/api/note/settings/route";
import { POST as createNote } from "../../src/app/api/notes/route";
import { notePath, openVault, request, type Vault } from "./helpers";

const run = promisify(execFile);
let vault: Vault;

beforeEach(async () => {
  vault = await openVault();
});
afterEach(() => vault.cleanup());

const git = async (...args: string[]) => (await run("git", args, { cwd: vault.dir })).stdout;

function agentRequest(
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = { "x-maca-agent": "claude-externo" },
): Request {
  return new Request(`http://localhost${path}`, {
    method,
    headers: { "content-type": "application/json", ...headers },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

const OP_URL = `/api/agent/op?path=${notePath("a.md")}`;

async function seed(): Promise<void> {
  await createNote(request("POST", "/api/notes", { path: "a.md", content: "Hola mundo único\n" }));
}

const comment = (quote: string) =>
  postOp(agentRequest("POST", OP_URL, { tool: "comment", input: { quote, kind: "question", body: "¿Seguro?" } }));

describe("API del agente", () => {
  it("X5: sin header, con header inválido o con Origin responde 403", async () => {
    const none = await listAgentNotes(agentRequest("GET", "/api/agent/notes", undefined, {}));
    expect(none.status).toBe(403);
    expect((await none.json()).error.code).toBe("agent_required");

    const bad = await listAgentNotes(agentRequest("GET", "/api/agent/notes", undefined, { "x-maca-agent": "Mal Nombre" }));
    expect(bad.status).toBe(403);

    const origin = await listAgentNotes(
      agentRequest("GET", "/api/agent/notes", undefined, { "x-maca-agent": "bot", origin: "http://evil.example" }),
    );
    expect(origin.status).toBe(403);
    expect((await origin.json()).error.code).toBe("origin_forbidden");

    const postNoHeader = await postOp(agentRequest("POST", OP_URL, {}, { origin: "http://evil.example" }));
    expect(postNoHeader.status).toBe(403);
  });

  it("X1: replace en modo comentar da 422 tool_not_allowed y el .md queda igual", async () => {
    await seed();
    const before = await readFile(join(vault.dir, "a.md"), "utf8");
    const head = await git("rev-parse", "HEAD");
    const response = await postOp(
      agentRequest("POST", OP_URL, { tool: "replace", input: { old_text: "Hola mundo único", new_text: "x" } }),
    );
    expect(response.status).toBe(422);
    const body = await response.json();
    expect(body.error.code).toBe("tool_not_allowed");
    expect(body.error.message.startsWith("tool_not_allowed:")).toBe(false);
    expect(await readFile(join(vault.dir, "a.md"), "utf8")).toBe(before);
    expect(await git("rev-parse", "HEAD")).toBe(head);
  });

  it("X2: comment da 200 con sha y el autor del commit es el del header", async () => {
    await seed();
    const response = await comment("Hola mundo único");
    expect(response.status).toBe(200);
    expect(typeof (await response.json()).sha).toBe("string");
    expect((await git("log", "-1", "--format=%an")).trim()).toBe("claude-externo");
  });

  it("op rechaza herramientas fuera de ExternalOp", async () => {
    await seed();
    const response = await postOp(agentRequest("POST", OP_URL, { tool: "read_note", input: {} }));
    expect(response.status).toBe(400);
  });

  it("op en una nota inexistente da 404 note_not_found", async () => {
    const response = await postOp(
      agentRequest("POST", `/api/agent/op?path=${notePath("nada.md")}`, {
        tool: "comment",
        input: { quote: "x", kind: "question", body: "y" },
      }),
    );
    expect(response.status).toBe(404);
    expect((await response.json()).error.code).toBe("note_not_found");
  });

  it("op con ruta inválida da 400 invalid_path", async () => {
    const response = await postOp(
      agentRequest("POST", `/api/agent/op?path=${notePath("../x.md")}`, {
        tool: "comment",
        input: { quote: "x", kind: "question", body: "y" },
      }),
    );
    expect(response.status).toBe(400);
    expect((await response.json()).error.code).toBe("invalid_path");
  });

  it("X3: replace en modo escribir edita la nota", async () => {
    await seed();
    await putSettings(request("PUT", `/api/note/settings?path=${notePath("a.md")}`, { mode: "write" }));
    const response = await postOp(
      agentRequest("POST", OP_URL, { tool: "replace", input: { old_text: "Hola mundo único", new_text: "Adiós" } }),
    );
    expect(response.status).toBe(200);
    expect(await readFile(join(vault.dir, "a.md"), "utf8")).toBe("Adiós\n");
  });

  it("GET note solo trae comentarios open y orphaned", async () => {
    await seed();
    await comment("Hola");
    await comment("mundo");
    const url = `/api/agent/note?path=${notePath("a.md")}`;
    const first = await (await getAgentNote(agentRequest("GET", url))).json();
    expect(first.mode).toBe("comment");
    expect(first.comments).toHaveLength(2);
    expect(first.comments[0]).toMatchObject({ kind: "question", quote: "Hola", status: "open" });
    expect(first.comments[0].thread[0]).toEqual({ author: "claude-externo", body: "¿Seguro?" });

    await resolve(request("POST", `/api/comment/resolve?path=${notePath("a.md")}&id=${first.comments[0].id}`));
    const after = await (await getAgentNote(agentRequest("GET", url))).json();
    expect(after.comments.map((c: { quote: string }) => c.quote)).toEqual(["mundo"]);
  });

  it("POST notes: 201, 409 si existe y 400 invalid_path", async () => {
    const created = await createAgentNote(agentRequest("POST", "/api/agent/notes", { path: "n.md", content: "# N\n" }));
    expect(created.status).toBe(201);
    expect((await created.json()).path).toBe("n.md");
    expect((await git("log", "-1", "--format=%an")).trim()).toBe("claude-externo");

    const again = await createAgentNote(agentRequest("POST", "/api/agent/notes", { path: "n.md", content: "" }));
    expect(again.status).toBe(409);
    expect((await again.json()).error.code).toBe("note_exists");

    const invalid = await createAgentNote(agentRequest("POST", "/api/agent/notes", { path: "../x.md", content: "" }));
    expect(invalid.status).toBe(400);
    expect((await invalid.json()).error.code).toBe("invalid_path");
  });

  it("GET notes incluye el modo", async () => {
    await seed();
    const body = await (await listAgentNotes(agentRequest("GET", "/api/agent/notes"))).json();
    expect(body.notes).toEqual([expect.objectContaining({ path: "a.md", mode: "comment" })]);
  });

  it("search: q vacío da hits vacíos y q con texto encuentra sin acentos ni mayúsculas", async () => {
    await seed();
    const empty = await search(agentRequest("GET", "/api/agent/search?q="));
    expect(await empty.json()).toEqual({ hits: [] });
    const found = await (await search(agentRequest("GET", "/api/agent/search?q=UNICO"))).json();
    expect(found.hits).toHaveLength(1);
    expect(found.hits[0].path).toBe("a.md");
  });
});
