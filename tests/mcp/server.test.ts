import { spawnSync } from "node:child_process";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { describe, expect, it } from "vitest";
import { macaClient } from "../../src/mcp/client";
import { createMcpServer } from "../../src/mcp/server";

type Call = { url: string; init: RequestInit };

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

async function connect(fakeFetch: typeof fetch) {
  const server = createMcpServer(
    macaClient({ baseUrl: "http://maca.test", agent: "claude-externo", fetch: fakeFetch }),
  );
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test", version: "0" });
  await Promise.all([server.connect(a), client.connect(b)]);
  return client;
}

function recorder(respond: (url: URL, init: RequestInit) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const fakeFetch = (async (input: string | URL | Request, init: RequestInit = {}) => {
    calls.push({ url: String(input), init });
    return respond(new URL(String(input)), init);
  }) as typeof fetch;
  return { calls, fakeFetch };
}

function text(result: Awaited<ReturnType<Client["callTool"]>>): string {
  const content = result.content as { type: string; text: string }[];
  return content[0]!.text;
}

const NOTES = {
  notes: [
    { path: "ideas/viaje.md", updatedAt: "2026-12-01T00:00:00.000Z", mode: "write" },
    { path: "diario/hoy.md", updatedAt: "2026-12-02T00:00:00.000Z", mode: "comment" },
  ],
};

describe("servidor MCP (X7)", () => {
  it("expone las siete herramientas", async () => {
    const { fakeFetch } = recorder(() => json(200, {}));
    const client = await connect(fakeFetch);
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(
      ["buscar", "comentar", "crear_nota", "editar", "leer_nota", "listar_notas", "responder"].sort(),
    );
  });

  it("listar_notas devuelve las notas y filtra por carpeta", async () => {
    const { fakeFetch, calls } = recorder(() => json(200, NOTES));
    const client = await connect(fakeFetch);

    const all = await client.callTool({ name: "listar_notas", arguments: {} });
    expect(JSON.parse(text(all)).notes).toHaveLength(2);

    const filtered = await client.callTool({ name: "listar_notas", arguments: { carpeta: "ideas/" } });
    expect(JSON.parse(text(filtered)).notes.map((n: { path: string }) => n.path)).toEqual([
      "ideas/viaje.md",
    ]);

    expect(calls[0]!.url).toBe("http://maca.test/api/agent/notes");
  });

  it("manda X-Maca-Agent y nunca Origin", async () => {
    const { fakeFetch, calls } = recorder((url) =>
      url.pathname.endsWith("/note")
        ? json(200, { path: "a.md", content: "hola", mode: "write", comments: [] })
        : url.pathname.endsWith("/search")
          ? json(200, { hits: [] })
          : json(200, { sha: "abc", output: { id: "c_X" } }),
    );
    const client = await connect(fakeFetch);
    await client.callTool({ name: "leer_nota", arguments: { ruta: "a.md" } });
    await client.callTool({ name: "buscar", arguments: { consulta: "x" } });
    await client.callTool({
      name: "comentar",
      arguments: { ruta: "a.md", cita: "hola", tipo: "question", texto: "¿y?" },
    });
    expect(calls).toHaveLength(3);
    for (const c of calls) {
      const headers = new Headers(c.init.headers);
      expect(headers.get("x-maca-agent")).toBe("claude-externo");
      expect(headers.has("origin")).toBe(false);
    }
  });

  it("leer_nota devuelve texto, modo y comentarios", async () => {
    const body = {
      path: "a.md",
      content: "hola mundo",
      mode: "write",
      comments: [
        {
          id: "c_1",
          kind: "question",
          quote: "hola",
          status: "open",
          thread: [{ author: "ai", body: "¿por qué?" }],
        },
      ],
    };
    const { fakeFetch, calls } = recorder(() => json(200, body));
    const client = await connect(fakeFetch);
    const res = await client.callTool({ name: "leer_nota", arguments: { ruta: "dir/a b.md" } });
    expect(JSON.parse(text(res))).toEqual(body);
    expect(calls[0]!.url).toBe("http://maca.test/api/agent/note?path=dir%2Fa%20b.md");
  });

  it("buscar pasa consulta y limite", async () => {
    const hits = { hits: [{ path: "a.md", line: 3, snippet: "algo café" }] };
    const { fakeFetch, calls } = recorder(() => json(200, hits));
    const client = await connect(fakeFetch);
    const res = await client.callTool({ name: "buscar", arguments: { consulta: "cafe", limite: 5 } });
    expect(JSON.parse(text(res))).toEqual(hits);
    expect(calls[0]!.url).toBe("http://maca.test/api/agent/search?q=cafe&limit=5");
  });

  it("comentar envía la operación comment y devuelve sha y salida", async () => {
    const { fakeFetch, calls } = recorder(() => json(200, { sha: "abc123", output: { id: "c_9" } }));
    const client = await connect(fakeFetch);
    const res = await client.callTool({
      name: "comentar",
      arguments: { ruta: "a.md", cita: "hola", tipo: "challenge", texto: "dudo" },
    });
    expect(res.isError).toBeFalsy();
    expect(JSON.parse(text(res))).toEqual({ sha: "abc123", output: { id: "c_9" } });
    expect(calls[0]!.url).toBe("http://maca.test/api/agent/op?path=a.md");
    expect(calls[0]!.init.method).toBe("POST");
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({
      tool: "comment",
      input: { quote: "hola", kind: "challenge", body: "dudo" },
    });
  });

  it("responder envía reply_comment", async () => {
    const { fakeFetch, calls } = recorder(() => json(200, { sha: "s", output: null }));
    const client = await connect(fakeFetch);
    const id = "c_01ARZ3NDEKTSV4RRFFQ69G5FAV";
    await client.callTool({ name: "responder", arguments: { ruta: "a.md", id, texto: "ok" } });
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({
      tool: "reply_comment",
      input: { commentId: id, body: "ok" },
    });
  });

  it("crear_nota llama a POST /api/agent/notes", async () => {
    const { fakeFetch, calls } = recorder(() => json(201, { path: "n.md", sha: "s1" }));
    const client = await connect(fakeFetch);
    const res = await client.callTool({ name: "crear_nota", arguments: { ruta: "n.md", texto: "# N" } });
    expect(JSON.parse(text(res))).toEqual({ path: "n.md", sha: "s1" });
    expect(calls[0]!.url).toBe("http://maca.test/api/agent/notes");
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({ path: "n.md", content: "# N" });
  });

  it("un 409 note_exists llega como isError", async () => {
    const { fakeFetch } = recorder(() =>
      json(409, { error: { code: "note_exists", message: "La nota ya existe." } }),
    );
    const client = await connect(fakeFetch);
    const res = await client.callTool({ name: "crear_nota", arguments: { ruta: "n.md", texto: "x" } });
    expect(res.isError).toBe(true);
    expect(text(res)).toBe("note_exists: La nota ya existe.");
  });

  it("un 422 quote_not_found llega como isError con el mismo texto", async () => {
    const { fakeFetch } = recorder(() =>
      json(422, { error: { code: "quote_not_found", message: "La cita no aparece en la nota." } }),
    );
    const client = await connect(fakeFetch);
    const res = await client.callTool({
      name: "comentar",
      arguments: { ruta: "a.md", cita: "nada", tipo: "question", texto: "?" },
    });
    expect(res.isError).toBe(true);
    expect(text(res)).toBe("quote_not_found: La cita no aparece en la nota.");
  });

  it("con fetch que rechaza, toda herramienta dice que Maca no está corriendo", async () => {
    const fakeFetch = (async () => {
      throw new TypeError("fetch failed");
    }) as typeof fetch;
    const client = await connect(fakeFetch);
    const calls = [
      { name: "listar_notas", arguments: {} },
      { name: "leer_nota", arguments: { ruta: "a.md" } },
      { name: "buscar", arguments: { consulta: "x" } },
      { name: "comentar", arguments: { ruta: "a.md", cita: "x", tipo: "question", texto: "y" } },
      { name: "responder", arguments: { ruta: "a.md", id: "c_1", texto: "y" } },
      { name: "editar", arguments: { ruta: "a.md", operacion: "delete", texto_viejo: "x" } },
      { name: "crear_nota", arguments: { ruta: "a.md", texto: "x" } },
    ];
    for (const c of calls) {
      const res = await client.callTool(c);
      expect(res.isError, c.name).toBe(true);
      expect(text(res), c.name).toBe(
        "maca_offline: Maca no está corriendo en http://maca.test. Ábrela con `pnpm start`.",
      );
    }
  });

  it("una respuesta con forma inválida da invalid_response sin lanzar", async () => {
    const { fakeFetch } = recorder(() => json(200, { algo: "raro" }));
    const client = await connect(fakeFetch);
    const res = await client.callTool({ name: "listar_notas", arguments: {} });
    expect(res.isError).toBe(true);
    expect(text(res)).toMatch(/^invalid_response: /);
  });

  it("un error HTTP sin el formato de error da invalid_response", async () => {
    const { fakeFetch } = recorder(() => new Response("boom", { status: 500 }));
    const client = await connect(fakeFetch);
    const res = await client.callTool({ name: "buscar", arguments: { consulta: "x" } });
    expect(res.isError).toBe(true);
    expect(text(res)).toMatch(/^invalid_response: /);
  });

  describe("editar", () => {
    async function edit(args: Record<string, unknown>) {
      const { fakeFetch, calls } = recorder(() => json(200, { sha: "s", output: null }));
      const client = await connect(fakeFetch);
      const res = await client.callTool({ name: "editar", arguments: { ruta: "a.md", ...args } });
      return { res, body: calls[0] ? JSON.parse(String(calls[0].init.body)) : undefined };
    }

    it("replace", async () => {
      const { body } = await edit({ operacion: "replace", texto_viejo: "a", texto_nuevo: "b" });
      expect(body).toEqual({ tool: "replace", input: { old_text: "a", new_text: "b" } });
    });

    it("insert_after", async () => {
      const { body } = await edit({ operacion: "insert_after", ancla: "a", texto_nuevo: "b" });
      expect(body).toEqual({ tool: "insert_after", input: { anchor_text: "a", new_text: "b" } });
    });

    it("insert_before", async () => {
      const { body } = await edit({ operacion: "insert_before", ancla: "a", texto_nuevo: "b" });
      expect(body).toEqual({ tool: "insert_before", input: { anchor_text: "a", new_text: "b" } });
    });

    it("delete", async () => {
      const { body } = await edit({ operacion: "delete", texto_viejo: "a" });
      expect(body).toEqual({ tool: "delete", input: { old_text: "a" } });
    });

    it("falta un parámetro requerido: isError sin llamar a Maca", async () => {
      const { res, body } = await edit({ operacion: "replace", texto_viejo: "a" });
      expect(res.isError).toBe(true);
      expect(text(res)).toMatch(/^invalid_input: .*texto_nuevo/);
      expect(body).toBeUndefined();
    });

    it("tool_not_allowed en modo comentar llega como isError", async () => {
      const { fakeFetch } = recorder(() =>
        json(422, { error: { code: "tool_not_allowed", message: "La nota está en modo comentar." } }),
      );
      const client = await connect(fakeFetch);
      const res = await client.callTool({
        name: "editar",
        arguments: { ruta: "a.md", operacion: "delete", texto_viejo: "a" },
      });
      expect(res.isError).toBe(true);
      expect(text(res)).toMatch(/^tool_not_allowed: /);
    });
  });
});

describe("main.ts", () => {
  it("sale con código 1 si MACA_AGENT_NAME no es válido", () => {
    const r = spawnSync("npx", ["tsx", "src/mcp/main.ts"], {
      env: { ...process.env, MACA_AGENT_NAME: "Mal Nombre" },
      encoding: "utf8",
      timeout: 30_000,
    });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("MACA_AGENT_NAME");
    expect(r.stdout).toBe("");
  }, 40_000);
});
