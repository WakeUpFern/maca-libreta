import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as createNote } from "../../src/app/api/notes/route";
import { POST as postTurn } from "../../src/app/api/turn/route";
import { getContext, parseConfig, setContext } from "../../src/server/context";
import { CONFIG, readEvents, request } from "./helpers";

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "maca-ctx-"));
  vi.stubEnv("MACA_VAULT_DIR", dir);
  setContext(null);
});
afterEach(async () => {
  vi.unstubAllEnvs();
  const context = await getContext().catch(() => null);
  setContext(null);
  await context?.repo.close();
  await rm(dir, { recursive: true, force: true });
});

describe("contexto del servidor", () => {
  it("abre el vault de MACA_VAULT_DIR, crea config.json y valida con AppConfig", async () => {
    const context = await getContext();
    expect(context.repo.dir).toBe(dir);
    expect(context.config.version).toBe(1);
    expect(await getContext()).toBe(context);
  });

  it("un config.json inválido falla al arrancar con un mensaje claro", async () => {
    await mkdir(join(dir, ".notes-app"));
    await writeFile(join(dir, ".notes-app/config.json"), JSON.stringify({ version: 1, apiKey: "x" }));
    await expect(getContext()).rejects.toThrow(/config\.json es inválido/);
  });

  it("MACA_TEST_MODEL=mock responde turnos sin red con el modelo ai/test", async () => {
    vi.stubEnv("MACA_TEST_MODEL", "mock");
    await createNote(request("POST", "/api/notes", { path: "a.md", content: "Primera frase. Segunda frase.\n" }));
    const events = await readEvents(await postTurn(request("POST", "/api/turn", { action: "think", path: "a.md" })));
    expect(events[0]).toMatchObject({ type: "turn.start", model: { provider: "ai", model: "test" } });
    expect(events.at(-1)).toMatchObject({ type: "turn.end", status: "ok" });
  });
});

describe("parseConfig", () => {
  it("ignora la llave buddy de un config.json viejo, pero no otras llaves extra", () => {
    const old = { ...CONFIG, buddy: { enabled: true, cooldownMinutes: 3 } };
    const config = parseConfig(JSON.stringify(old), "config.json");
    expect(config).not.toHaveProperty("buddy");
    expect(() => parseConfig(JSON.stringify({ ...CONFIG, otra: 1 }), "config.json")).toThrow();
  });
});
