import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { type Engine, EngineError, type EngineTurn } from "../../../src/core/agent/engine";
import { type TurnEvent, TurnEventSchema, runTurn } from "../../../src/core/agent/turn";
import { type NotesRepo, openNotesRepo } from "../../../src/core/notes-repo";
import { AppConfig, CommentsFile, type ModelRef } from "../../../src/core/schemas";

const run = promisify(execFile);
const USER = { name: "Fer", email: "fer@example.com" };
const MODEL_REF: ModelRef = { provider: "claude", model: "claude-sonnet-5-5" };
const NOTE = "ideas/n.md";
const TEXT = "# Gatos\n\nEl gato negro duerme aquí.\n";
const USAGE = { inputTokens: 3, outputTokens: 4, totalTokens: 7 };

const config = (memory: boolean) =>
  AppConfig.parse({
    version: 1,
    user: USER,
    defaultModel: MODEL_REF,
    providers: [{ id: "claude", kind: "claude-code" }],
    memory: { enabled: memory },
  });

type Completion = { system: string; prompt: string; parsed: unknown };

/** Motor falso: corre `script` como si fuera el modelo y responde `complete` con `answer`, validado por el esquema. */
function fakeEngine(script: (turn: EngineTurn) => Promise<void> | void, answer: unknown = { memory: [], persona: [] }) {
  const turns: EngineTurn[] = [];
  const completions: Completion[] = [];
  const engine: Engine = {
    kind: "claude-code",
    async runTurn(turn) {
      turns.push(turn);
      await script(turn);
      return { status: "ok", usage: USAGE, requests: 1 };
    },
    async complete({ system, prompt, schema }) {
      const parsed = schema.parse(answer);
      completions.push({ system, prompt, parsed });
      return parsed;
    },
    async close() {},
  };
  return { engine, turns, completions };
}

function callTool(turn: EngineTurn, name: string, input: unknown): unknown {
  const handler = turn.tools.find((entry) => entry.name === name);
  if (!handler) throw new Error(`herramienta ausente: ${name}`);
  return handler.run(input, `call-${name}`);
}

let dir: string;
let repo: NotesRepo;

async function git(...args: string[]): Promise<string> {
  return (await run("git", args, { cwd: dir })).stdout;
}

async function turn(engine: Engine, memory = false) {
  const events: TurnEvent[] = [];
  const result = await runTurn({
    repo,
    input: { action: "review", path: NOTE },
    engine,
    modelRef: MODEL_REF,
    config: config(memory),
    emit: (event) => events.push(TurnEventSchema.parse(event)),
  });
  return { result, events };
}

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "maca-engine-"));
  repo = await openNotesRepo({ dir, user: USER, autosaveCommitSeconds: 3600 });
  await repo.createNote(NOTE, TEXT);
});

afterEach(async () => {
  await repo.close().catch(() => undefined);
  await rm(dir, { recursive: true, force: true });
});

describe("runTurn con un Engine", () => {
  it("un turno que llama a comment termina en un commit con el comentario", async () => {
    const fake = fakeEngine((t) => {
      t.emit({ type: "text.delta", turnId: t.turnId, text: "Miro la nota." });
      callTool(t, "comment", { quote: "El gato negro", kind: "question", body: "¿Por qué negro?" });
    });

    const { result, events } = await turn(fake.engine);

    expect(result.status).toBe("ok");
    expect(fake.turns).toHaveLength(1);
    expect(fake.turns[0]).toMatchObject({ notePath: NOTE, mode: "comment", maxSteps: config(false).maxAgentSteps });
    expect(fake.turns[0]?.tools.map((t) => t.name)).toEqual(["read_note", "comment", "reply_comment", "draw"]);
    expect(events.map((e) => e.type)).toEqual([
      "turn.start",
      "text.delta",
      "tool.call",
      "comment.created",
      "tool.result",
      "usage",
      "commit",
      "turn.end",
    ]);
    expect(events.find((e) => e.type === "usage")).toMatchObject(USAGE);
    expect(events.at(-1)).toMatchObject({ type: "turn.end", status: "ok", requests: 1 });

    const saved = CommentsFile.parse(JSON.parse(await readFile(join(dir, `${NOTE}.meta/comments.json`), "utf8")));
    expect(saved.comments.map((c) => [c.anchor.exact, c.author])).toEqual([["El gato negro", "claude/claude-sonnet-5-5"]]);
    expect((await git("log", "-1", "--format=%s")).trim()).toBe("ai(comment): 1 comentario");
    expect(await readFile(join(dir, NOTE), "utf8")).toBe(TEXT);
  });

  it("un EngineError engine_unavailable termina en turn.end error con ese código y sin escribir a disco", async () => {
    const headBefore = (await git("rev-parse", "HEAD")).trim();
    const fake = fakeEngine((t) => {
      callTool(t, "comment", { quote: "El gato negro", kind: "question", body: "¿Por qué negro?" });
      throw new EngineError("engine_unavailable", "Claude Code no está disponible.");
    });

    const { result, events } = await turn(fake.engine);

    expect(result).toEqual({ status: "error", sha: null });
    expect(events.filter((e) => e.type === "error")).toEqual([
      expect.objectContaining({ code: "engine_unavailable", message: "Claude Code no está disponible." }),
    ]);
    expect(events.at(-1)).toMatchObject({ type: "turn.end", status: "error" });
    expect((await git("rev-parse", "HEAD")).trim()).toBe(headBefore);
    expect(await git("status", "--porcelain")).toBe("");
    expect(await readFile(join(dir, NOTE), "utf8")).toBe(TEXT);
  });

  it("la consolidación de memoria usa engine.complete con el esquema y aplica lo que devuelve", async () => {
    const fake = fakeEngine(
      (t) => {
        callTool(t, "comment", { quote: "El gato negro", kind: "question", body: "¿Por qué negro?" });
      },
      { memory: [{ op: "add", section: "decisiones", text: "Los gatos son negros." }], persona: [] },
    );

    const { result, events } = await turn(fake.engine, true);

    expect(result.status).toBe("ok");
    expect(fake.completions).toHaveLength(1);
    expect(fake.completions[0]?.prompt).toContain(`<nota ruta="${NOTE}">`);
    expect(fake.completions[0]?.prompt).toContain("¿Por qué negro?");
    expect(events.at(-1)).toMatchObject({ type: "memory.updated", applied: 1 });
    expect(await readFile(join(dir, "ideas/.maca/memoria.md"), "utf8")).toContain("Los gatos son negros.");
    expect((await git("log", "-1", "--format=%s")).trim()).toBe("maca: memoria");
  });

  it("memoryEngine reemplaza al motor del turno solo para la consolidación", async () => {
    const main = fakeEngine((t) => {
      callTool(t, "comment", { quote: "El gato negro", kind: "question", body: "¿Por qué negro?" });
    });
    const memory = fakeEngine(() => {
      throw new Error("el motor de memoria no corre turnos");
    });

    const result = await runTurn({
      repo,
      input: { action: "review", path: NOTE },
      engine: main.engine,
      memoryEngine: memory.engine,
      modelRef: MODEL_REF,
      config: config(true),
      emit: () => undefined,
    });

    expect(result.status).toBe("ok");
    expect(main.completions).toHaveLength(0);
    expect(memory.turns).toHaveLength(0);
    expect(memory.completions).toHaveLength(1);
  });
});
