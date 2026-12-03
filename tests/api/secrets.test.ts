import { execFile } from "node:child_process";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as getConfig, PUT as putConfig } from "../../src/app/api/config/route";
import { POST as createNote } from "../../src/app/api/notes/route";
import { GET as getProviders } from "../../src/app/api/providers/route";
import { POST as postTurn } from "../../src/app/api/turn/route";
import { resolveModel } from "../../src/core/providers";
import { AppConfig } from "../../src/core/schemas";
import { engineOf, failing, openVault, readEvents, request, scripted, type Vault } from "./helpers";

const run = promisify(execFile);
const SENTINEL = "sk-test-SENTINEL";
const NOTE = "n.md";
const CONFIG = AppConfig.parse({
  version: 1,
  user: { name: "Fer", email: "fer@example.com" },
  defaultModel: { provider: "nim", model: "m" },
  providers: [{ id: "nim", kind: "openai-compatible", baseURL: "https://nim.invalid/v1", apiKeyEnv: "X_API_KEY" }],
});

let vault: Vault;
let failNext = false;

async function allFiles(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true });
  return entries.filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath, entry.name));
}

beforeEach(async () => {
  vi.stubEnv("X_API_KEY", SENTINEL);
  vault = await openVault({
    config: CONFIG,
    makeEngine: (ref) => {
      resolveModel(ref, CONFIG.providers);
      return engineOf(
        failNext
          ? failing(`401 Unauthorized: Bearer ${SENTINEL} rechazada por el proveedor`)
          : scripted([[{ tool: "comment", input: { quote: "Hola mundo.", kind: "question", body: "¿qué mundo?" } }]]),
      );
    },
  });
  await createNote(request("POST", "/api/notes", { path: NOTE, content: "# T\n\nHola mundo.\n" }));
});
afterEach(async () => {
  vi.unstubAllEnvs();
  failNext = false;
  await vault.cleanup();
});

describe("AC11: las keys nunca salen del entorno", () => {
  it("ningún byte del vault, del stderr ni de las respuestas contiene la key", async () => {
    const stderr: string[] = [];
    const spy = vi.spyOn(process.stderr, "write").mockImplementation((chunk: string | Uint8Array) => {
      stderr.push(String(chunk));
      return true;
    });
    const bodies: string[] = [];
    try {
      const turn = { action: "review", path: NOTE };
      const good = await postTurn(request("POST", "/api/turn", turn));
      bodies.push(JSON.stringify(await readEvents(good)));

      failNext = true;
      const bad = await postTurn(request("POST", "/api/turn", turn));
      const badEvents = await readEvents(bad);
      bodies.push(JSON.stringify(badEvents));
      expect(badEvents.find((event) => event.type === "error")).toMatchObject({ code: "model_error" });
      expect(badEvents.at(-1)).toMatchObject({ type: "turn.end", status: "error" });

      bodies.push(await (await getProviders(request("GET", "/api/providers"))).text());
      bodies.push(await (await getConfig(request("GET", "/api/config"))).text());
    } finally {
      spy.mockRestore();
    }

    expect(stderr.join("")).toContain("model_error");
    expect(stderr.join("")).not.toContain(SENTINEL);
    for (const body of bodies) expect(body).not.toContain(SENTINEL);

    const worktree = await run("git", ["grep", "-a", "-c", SENTINEL, "--no-index", "--", "."], { cwd: vault.dir }).then(
      () => true,
      () => false,
    );
    expect(worktree).toBe(false);

    const revisions = (await run("git", ["rev-list", "--all"], { cwd: vault.dir })).stdout.split("\n").filter(Boolean);
    const inHistory = await run("git", ["grep", "-a", "-c", SENTINEL, ...revisions], { cwd: vault.dir }).then(
      () => true,
      () => false,
    );
    expect(inHistory).toBe(false);

    const objects = await run("git", ["cat-file", "--batch-all-objects", "--batch"], {
      cwd: vault.dir,
      encoding: "buffer",
      maxBuffer: 256 * 1024 * 1024,
    });
    expect(objects.stdout.includes(SENTINEL)).toBe(false);

    for (const file of await allFiles(vault.dir)) {
      expect((await readFile(file)).includes(SENTINEL), file).toBe(false);
    }
  });

  it("PUT /api/config rechaza una apiKey con 400 y no cambia la config", async () => {
    const response = await putConfig(request("PUT", "/api/config", { ...CONFIG, apiKey: SENTINEL }));
    expect(response.status).toBe(400);
    const body = (await response.json()) as { error: { code: string; message: string } };
    expect(body.error.code).toBe("invalid_request");
    expect(JSON.stringify(body)).not.toContain(SENTINEL);
    expect(await (await getConfig(request("GET", "/api/config"))).json()).toEqual(CONFIG);
  });

  it("PUT /api/config válido se guarda y se commitea; GET /api/providers no devuelve keys", async () => {
    const next = { ...CONFIG, maxAgentSteps: 5 };
    const saved = await putConfig(request("PUT", "/api/config", next));
    expect(saved.status).toBe(200);
    expect(await (await getConfig(request("GET", "/api/config"))).json()).toEqual(next);
    const { stdout } = await run("git", ["log", "-1", "--format=%s"], { cwd: vault.dir });
    expect(stdout.trim()).toBe("docs: actualiza config");
    const providers = (await (await getProviders(request("GET", "/api/providers"))).json()) as { providers: unknown[] };
    expect(providers.providers).toEqual([{ id: "nim", configured: true }]);
  });

  it("GET /api/providers expone models de un proveedor en la nube y los omite si la lista está vacía", async () => {
    const lista = ["moonshotai/kimi-k3.1-pro", "nvidia/nemotron-3.5-lightning-30b-a3b"];
    const provider = { ...CONFIG.providers[0], models: lista };
    const saved = await putConfig(request("PUT", "/api/config", { ...CONFIG, providers: [provider] }));
    expect(saved.status).toBe(200);
    const providers = (await (await getProviders(request("GET", "/api/providers"))).json()) as { providers: unknown[] };
    expect(providers.providers).toEqual([{ id: "nim", configured: true, models: lista }]);
  });
});
