import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { PUT as putSettings } from "../../src/app/api/note/settings/route";
import { POST as createNote } from "../../src/app/api/notes/route";
import { POST as postTurn } from "../../src/app/api/turn/route";
import { createMockEngine, firstSentence, MOCK_MODEL_REF } from "../../src/server/mock-model";
import type { TurnEvent } from "../../src/core/agent/turn";
import { engineOf, notePath, openVault, readEvents, request, scripted, type Vault } from "./helpers";

const run = promisify(execFile);
const NOTE = "ideas/n.md";
const TEXT = "# Gatos\n\nEl gato negro duerme aquí. La casa es grande.\nEl perro come pan.\n";
let vault: Vault;

async function git(...args: string[]): Promise<string> {
  return (await run("git", args, { cwd: vault.dir })).stdout;
}

async function seed(mode: "comment" | "write" = "comment"): Promise<void> {
  await createNote(request("POST", "/api/notes", { path: NOTE, content: TEXT }));
  if (mode === "write") await putSettings(request("PUT", `/api/note/settings?path=${notePath(NOTE)}`, { mode }));
}

const types = (events: TurnEvent[]) => events.map((event) => event.type);

afterEach(() => vault.cleanup());

describe("POST /api/turn con modelo guionizado", () => {
  beforeEach(async () => {
    vault = await openVault({
      makeEngine: () =>
        engineOf(scripted([
          [{ tool: "comment", input: { quote: "La casa es grande.", kind: "question", body: "¿grande?" } }],
        ])),
    });
  });

  it("modo comentar: stream SSE válido de turn.start a turn.end con commit, y el .md no cambia", async () => {
    await seed();
    const response = await postTurn(request("POST", "/api/turn", { action: "review", path: NOTE }));
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/event-stream");
    const events = await readEvents(response);
    expect(events[0]?.type).toBe("turn.start");
    expect(types(events)).toContain("comment.created");
    expect(types(events)).toContain("commit");
    expect(types(events).indexOf("commit")).toBeLessThan(types(events).indexOf("turn.end"));
    expect(events.at(-1)).toMatchObject({ type: "turn.end", status: "ok" });
    expect(await readFile(join(vault.dir, NOTE), "utf8")).toBe(TEXT);
    expect((await git("log", "-1", "--format=%ae")).trim()).toBe("ai@local");
  });

  it("chat en modo comentar responde 409 mode_mismatch antes de abrir el stream", async () => {
    await seed();
    const response = await postTurn(request("POST", "/api/turn", { action: "chat", path: NOTE, message: "hola" }));
    expect(response.status).toBe(409);
    expect(response.headers.get("content-type")).toContain("application/json");
    expect(((await response.json()) as { error: { code: string } }).error.code).toBe("mode_mismatch");
  });

  it("nota inexistente es 404 y una petición inválida es 400", async () => {
    expect((await postTurn(request("POST", "/api/turn", { action: "review", path: "no.md" }))).status).toBe(404);
    expect((await postTurn(request("POST", "/api/turn", { action: "volar", path: NOTE }))).status).toBe(400);
  });
});

describe("turnos simultáneos", () => {
  it("el segundo turno responde 409 turn_in_progress mientras el primero corre", async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    vault = await openVault({ makeEngine: () => engineOf(scripted([[]], () => gate)) });
    await seed();

    const first = await postTurn(request("POST", "/api/turn", { action: "review", path: NOTE }));
    expect(first.status).toBe(200);
    const second = await postTurn(request("POST", "/api/turn", { action: "review", path: NOTE }));
    expect(second.status).toBe(409);
    expect(((await second.json()) as { error: { code: string } }).error.code).toBe("turn_in_progress");

    release();
    const events = await readEvents(first);
    expect(events.at(-1)).toMatchObject({ type: "turn.end", status: "noop" });
  });
});

describe("modo de prueba MACA_TEST_MODEL=mock", () => {
  beforeEach(async () => {
    vault = await openVault();
    const factory = createMockEngine(vault.repo);
    Object.assign(vault.context, { makeEngine: factory, forcedModel: MOCK_MODEL_REF });
  });

  it("firstSentence ignora el título y devuelve una cita única", () => {
    expect(firstSentence(TEXT)).toBe("El gato negro duerme aquí.");
  });

  it("comenta la primera oración y dibuja un SVG pequeño", async () => {
    await seed();
    const review = await readEvents(await postTurn(request("POST", "/api/turn", { action: "review", path: NOTE })));
    const created = review.find((event) => event.type === "comment.created");
    expect(created?.type === "comment.created" && created.comment.anchor.exact).toBe("El gato negro duerme aquí.");
    expect(review[0]).toMatchObject({ type: "turn.start", model: MOCK_MODEL_REF });

    const draw = await readEvents(
      await postTurn(
        request("POST", "/api/turn", {
          action: "draw",
          path: NOTE,
          selection: { text: "La casa es grande.", range: { from: 0, to: 1 } },
        }),
      ),
    );
    expect(types(draw)).toEqual(expect.arrayContaining(["drawing.start", "drawing.element", "drawing.end", "commit"]));
    expect(draw.at(-1)).toMatchObject({ type: "turn.end", status: "ok" });
  });

  it("chat en modo escribir edita la nota con un commit de IA", async () => {
    await seed("write");
    const events = await readEvents(
      await postTurn(request("POST", "/api/turn", { action: "chat", path: NOTE, message: "mejora" })),
    );
    expect(events.at(-1)).toMatchObject({ type: "turn.end", status: "ok" });
    expect(await readFile(join(vault.dir, NOTE), "utf8")).toContain("El gato negro duerme aquí. (revisado");
  });
});
