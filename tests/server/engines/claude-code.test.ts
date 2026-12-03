import { execFile } from "node:child_process";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { EngineError, type EngineTurn } from "../../../src/core/agent/engine";
import { type TurnEvent, TurnEventSchema, type TurnInput, runTurn } from "../../../src/core/agent/turn";
import { type NotesRepo, openNotesRepo, sha256 } from "../../../src/core/notes-repo";
import { AppConfig, type ModelRef, ProviderConfig } from "../../../src/core/schemas";
import { claudeCodeEngine } from "../../../src/server/engines/claude-code";
import { type FakeTurn, fakeQuery, msg, type Script } from "./fake-claude-code";

const run = promisify(execFile);
const USER = { name: "Fer", email: "fer@example.com" };
const MODEL_REF: ModelRef = { provider: "claude", model: "claude-sonnet-5-5" };
const CONFIG = AppConfig.parse({
  version: 1,
  user: USER,
  defaultModel: MODEL_REF,
  providers: [{ id: "claude", kind: "claude-code" }],
  memory: { enabled: false },
});
const NOTE = "ideas/n.md";
const OTHER = "ideas/otra.md";
const TEXT = "# Gatos\n\nEl gato negro duerme aquí.\nLa casa es grande.\n";
const IDLE_MINUTES = 15;

function claudeProvider(extra: Record<string, unknown> = {}) {
  const provider = ProviderConfig.parse({ id: "claude", kind: "claude-code", sessionIdleMinutes: IDLE_MINUTES, ...extra });
  if (provider.kind !== "claude-code") throw new Error("se esperaba claude-code");
  return provider;
}

let dir: string;
let scratch: string;
let repo: NotesRepo;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "maca-cc-vault-"));
  scratch = await mkdtemp(join(tmpdir(), "maca-cc-tmp-"));
  repo = await openNotesRepo({ dir, user: USER, autosaveCommitSeconds: 3600 });
  await repo.createNote(NOTE, TEXT);
  await repo.createNote(OTHER, TEXT);
});

afterEach(async () => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  await repo.close().catch(() => undefined);
  await rm(dir, { recursive: true, force: true });
  await rm(scratch, { recursive: true, force: true });
});

async function git(...args: string[]): Promise<string> {
  return (await run("git", args, { cwd: dir })).stdout;
}

async function head(): Promise<string> {
  return (await git("rev-parse", "HEAD")).trim();
}

async function setMode(path: string, mode: "comment" | "write"): Promise<void> {
  await repo.commitFiles([{ path: `${path}.meta/settings.json`, content: JSON.stringify({ version: 1, mode }) }], USER, "docs: settings");
}

function setup(scripts: Script[] = [], options: { provider?: Record<string, unknown>; now?: () => number } = {}) {
  const fake = fakeQuery(scripts);
  const engine = claudeCodeEngine(claudeProvider(options.provider), MODEL_REF.model, {
    query: fake.query,
    tmpDir: scratch,
    ...(options.now ? { now: options.now } : {}),
  });
  return { ...fake, engine };
}

async function turn(
  engine: ReturnType<typeof setup>["engine"],
  input: TurnInput = { action: "review", path: NOTE },
  extra: { signal?: AbortSignal; onEvent?: (event: TurnEvent) => void } = {},
) {
  const events: TurnEvent[] = [];
  const result = await runTurn({
    repo,
    input,
    engine,
    modelRef: MODEL_REF,
    config: CONFIG,
    signal: extra.signal,
    emit: (event) => {
      events.push(TurnEventSchema.parse(event));
      extra.onEvent?.(event);
    },
  });
  return { result, events };
}

/** Turno directo al motor, sin repo: para las reglas del pool. */
function bareTurn(notePath: string, system = "sistema"): EngineTurn {
  return { turnId: "t_1", notePath, mode: "comment", system, prompt: "hola", tools: [], maxSteps: 5, emit: () => undefined };
}

describe("E2: aislamiento", () => {
  it("el query recibe las opciones que cierran herramientas nativas, conectores y configuración, con cwd vacío fuera del vault", async () => {
    const { engine, sessions } = setup();

    const { result } = await turn(engine);

    expect(result.status).toBe("noop");
    expect(sessions).toHaveLength(1);
    const options = sessions[0]?.options;
    expect(options).toMatchObject({
      model: "claude-sonnet-5-5",
      effort: "medium",
      tools: [],
      strictMcpConfig: true,
      settingSources: [],
      permissionMode: "dontAsk",
      allowedTools: ["mcp__maca__*"],
      includePartialMessages: true,
    });
    expect(Object.keys(options?.mcpServers ?? {})).toEqual(["maca"]);
    expect(options?.canUseTool).toBeUndefined();
    const cwd = options?.cwd ?? "";
    expect(relative(scratch, cwd).startsWith("..")).toBe(false);
    expect(cwd.startsWith(join(scratch, "maca-claude"))).toBe(true);
    expect(relative(dir, cwd).startsWith("..")).toBe(true);
    expect(await readdir(cwd)).toEqual([]);
  });

  it.each([["Read"], ["mcp__claude_ai_Claude_Docs__create"]])(
    "un init con %s cierra la sesión y el turno termina engine_unavailable sin llamar herramientas",
    async (foreign) => {
      const calls: string[] = [];
      const { engine, sessions } = setup([
        async function* (t: FakeTurn) {
          yield msg.init(["mcp__maca__comment", foreign]);
          calls.push((await t.callTool("comment", { quote: "El gato negro", kind: "question", body: "¿Y?" })).text);
          yield msg.success();
        },
      ]);
      const headBefore = await head();

      const { result, events } = await turn(engine);

      expect(result.status).toBe("error");
      expect(events.filter((e) => e.type === "error")).toEqual([expect.objectContaining({ code: "engine_unavailable" })]);
      expect(events.some((e) => e.type === "tool.call")).toBe(false);
      expect(calls).toEqual([]);
      expect(sessions[0]?.closed).toBe(true);
      expect(await head()).toBe(headBefore);
    },
  );
});

describe("E3: una sesión por nota", () => {
  it("dos turnos en la misma nota usan un solo query; otra nota abre otro", async () => {
    const { engine, sessions } = setup();

    await turn(engine);
    await turn(engine);
    expect(sessions).toHaveLength(1);
    expect(sessions[0]?.prompts).toHaveLength(2);

    await turn(engine, { action: "review", path: OTHER });
    expect(sessions).toHaveLength(2);
    expect(sessions[0]?.closed).toBe(false);
  });

  it("cambiar el modo de la nota cierra la sesión y abre una nueva con el nuevo system", async () => {
    const { engine, sessions } = setup();

    await turn(engine);
    await setMode(NOTE, "write");
    await turn(engine);

    expect(sessions).toHaveLength(2);
    expect(sessions[0]?.closed).toBe(true);
    expect(sessions[1]?.closed).toBe(false);
    expect(sessions[1]?.options.systemPrompt).not.toBe(sessions[0]?.options.systemPrompt);
  });
});

describe("E4: inactividad y límite de sesiones", () => {
  it("tras sessionIdleMinutes sin turnos el temporizador cierra la sesión", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    let clock = 1_000;
    const { engine, sessions } = setup([], { now: () => clock });

    await engine.runTurn(bareTurn(NOTE));
    clock += IDLE_MINUTES * 60_000 - 1;
    vi.advanceTimersByTime(IDLE_MINUTES * 60_000 - 1);
    expect(sessions[0]?.closed).toBe(false);

    clock += 1;
    vi.advanceTimersByTime(1);
    expect(sessions[0]?.closed).toBe(true);
  });

  it("una sesión vencida se cierra al empezar el siguiente turno aunque el temporizador no haya corrido", async () => {
    let clock = 1_000;
    const { engine, sessions } = setup([], { now: () => clock });

    await engine.runTurn(bareTurn(NOTE));
    clock += IDLE_MINUTES * 60_000;
    await engine.runTurn(bareTurn(OTHER));

    expect(sessions[0]?.closed).toBe(true);
    expect(sessions[1]?.closed).toBe(false);
  });

  it("con maxSessions 2 y tres notas se cierra la menos usada", async () => {
    let clock = 1_000;
    const { engine, sessions } = setup([], { provider: { maxSessions: 2 }, now: () => clock });

    await engine.runTurn(bareTurn("a.md"));
    clock++;
    await engine.runTurn(bareTurn("b.md"));
    clock++;
    await engine.runTurn(bareTurn("a.md"));
    clock++;
    await engine.runTurn(bareTurn("c.md"));

    expect(sessions.map((s) => s.closed)).toEqual([false, true, false]);
    await engine.close();
    expect(sessions.every((s) => s.closed)).toBe(true);
  });
});

describe("E5: abortar", () => {
  it("abortar a mitad de turno llama interrupt, termina aborted sin escribir y la sesión sigue viva", async () => {
    const { engine, sessions } = setup([
      async function* (t) {
        yield msg.init();
        await t.callTool("comment", { quote: "El gato negro", kind: "question", body: "¿Por qué?" });
        yield msg.text("pensando");
        await t.interrupted;
        yield msg.interrupted();
      },
    ]);
    const controller = new AbortController();
    const headBefore = await head();
    const before = sha256(await readFile(join(dir, NOTE), "utf8"));

    const { result, events } = await turn(engine, undefined, {
      signal: controller.signal,
      onEvent: (event) => {
        if (event.type === "text.delta") controller.abort();
      },
    });

    expect(result.status).toBe("aborted");
    expect(events.some((e) => e.type === "error")).toBe(false);
    expect(sessions[0]?.interrupts).toBe(1);
    expect(await head()).toBe(headBefore);
    expect(sha256(await readFile(join(dir, NOTE), "utf8"))).toBe(before);
    expect(await git("status", "--porcelain")).toBe("");

    await turn(engine);
    expect(sessions).toHaveLength(1);
    expect(sessions[0]?.prompts).toHaveLength(2);
    expect(sessions[0]?.closed).toBe(false);
  });

  it("pasar maxSteps responde step_limit, interrumpe y el turno termina ok con lo aplicado", async () => {
    const replies: { isError: boolean; text: string }[] = [];
    const { engine, sessions } = setup([
      async function* (t) {
        yield msg.init();
        for (const quote of ["El gato negro", "La casa es grande", "Gatos"]) {
          replies.push(await t.callTool("comment", { quote, kind: "question", body: "¿Y?" }));
        }
        await t.interrupted;
        yield msg.interrupted();
      },
    ]);

    const events: TurnEvent[] = [];
    const result = await runTurn({
      repo,
      input: { action: "review", path: NOTE },
      engine,
      modelRef: MODEL_REF,
      config: { ...CONFIG, maxAgentSteps: 2 },
      emit: (event) => events.push(event),
    });

    expect(result.status).toBe("ok");
    expect(replies.map((r) => r.isError)).toEqual([false, false, true]);
    expect(replies[2]?.text).toMatch(/límite de pasos/);
    expect(sessions[0]?.interrupts).toBe(1);
    expect((await git("log", "-1", "--format=%s")).trim()).toBe("ai(comment): 2 comentarios");
  });
});

describe("E6: errores", () => {
  function apiFailure(error: "authentication_failed" | "rate_limit" | "model_not_found", text: string): Script {
    return async function* () {
      yield msg.init();
      yield msg.assistant("msg_err", error);
      yield msg.apiFailure(text);
      throw new Error(`Claude Code returned an error result: ${text}`);
    };
  }
  const binaryMissing: Script = async function* () {
    yield* [];
    throw new ReferenceError("Claude Code native binary not found at /no/existe/claude.");
  };

  it.each([
    ["authentication_failed", apiFailure("authentication_failed", "Not logged in · Please run /login"), "engine_unavailable"],
    ["ReferenceError de binario ausente", binaryMissing, "engine_unavailable"],
    ["rate_limit", apiFailure("rate_limit", "You've hit your limit"), "rate_limited"],
    ["model_not_found", apiFailure("model_not_found", "There's an issue with the selected model"), "model_unsupported"],
  ])("%s → %s, un solo turn.end error y la sesión cerrada", async (_name, script, code) => {
    const { engine, sessions } = setup([script]);

    const { result, events } = await turn(engine);

    expect(result.status).toBe("error");
    expect(events.filter((e) => e.type === "error").map((e) => e.type === "error" && e.code)).toEqual([code]);
    expect(events.filter((e) => e.type === "turn.end")).toEqual([expect.objectContaining({ status: "error" })]);
    expect(sessions[0]?.closed).toBe(true);

    await turn(engine);
    expect(sessions).toHaveLength(2);
  });

  it("un result con is_error sin assistant.error → provider_error", async () => {
    const { engine } = setup([
      async function* () {
        yield msg.init();
        yield msg.apiFailure("algo raro");
      },
    ]);

    const { events } = await turn(engine);

    expect(events.filter((e) => e.type === "error").map((e) => e.type === "error" && e.code)).toEqual(["provider_error"]);
  });
});

describe("E7: eventos", () => {
  it("texto en streaming y un comment producen la secuencia de §6 y un commit", async () => {
    const { engine } = setup([
      async function* (t) {
        yield msg.init();
        yield msg.text("Leo la nota.");
        yield msg.text("hola desde un subagente", "toolu_sub");
        yield msg.assistant("msg_1");
        const reply = await t.callTool("comment", { quote: "El gato negro", kind: "question", body: "¿Por qué negro?" });
        if (reply.isError) throw new Error(reply.text);
        yield msg.assistant("msg_2");
        yield msg.success({ input_tokens: 21, output_tokens: 8 });
      },
    ]);

    const { result, events } = await turn(engine);

    expect(result.status).toBe("ok");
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
    expect(events.find((e) => e.type === "text.delta")).toMatchObject({ text: "Leo la nota." });
    expect(events.find((e) => e.type === "usage")).toMatchObject({ inputTokens: 21, outputTokens: 8, totalTokens: 29 });
    expect(events.at(-1)).toMatchObject({ type: "turn.end", status: "ok", requests: 2 });
    expect((await git("log", "-1", "--format=%an")).trim()).toBe("claude/claude-sonnet-5-5");
  });
});

describe("E9: credenciales", () => {
  it("con ANTHROPIC_API_KEY en el entorno, ni los logs ni los eventos ni el repo la contienen", async () => {
    const sentinel = "sk-test-SENTINEL";
    vi.stubEnv("ANTHROPIC_API_KEY", sentinel);
    const logged: string[] = [];
    vi.spyOn(process.stderr, "write").mockImplementation((chunk) => {
      logged.push(String(chunk));
      return true;
    });
    const { engine, sessions } = setup([
      async function* (t) {
        yield msg.init();
        await t.callTool("comment", { quote: "El gato negro", kind: "question", body: "¿Y?" });
        yield msg.assistant("msg_1");
        yield msg.success();
      },
      async function* () {
        yield msg.init();
        yield msg.assistant("msg_err", "authentication_failed");
        yield msg.apiFailure(`Invalid API key ${sentinel}`);
        throw new Error(`Claude Code returned an error result: Invalid API key ${sentinel}`);
      },
    ]);

    const ok = await turn(engine);
    const failed = await turn(engine);

    expect(ok.result.status).toBe("ok");
    expect(failed.result.status).toBe("error");
    expect(sessions[0]?.options.env?.ANTHROPIC_API_KEY).toBe(sentinel);
    expect(logged.join("")).toContain("claude-code falló");
    expect(logged.join("")).not.toContain("SENTINEL");
    expect(JSON.stringify([ok.events, failed.events])).not.toContain("SENTINEL");
    const grep = await run("grep", ["-r", "-l", "SENTINEL", dir]).catch((error: { code?: number }) => ({ stdout: "", code: error.code }));
    expect(grep.stdout).toBe("");
  });
});

describe("complete", () => {
  const Answer = z.object({ items: z.array(z.string()) });
  function answering(...texts: string[]): Script[] {
    return texts.map(
      (text) =>
        async function* () {
          yield msg.init([]);
          yield msg.answer(text);
        },
    );
  }

  it("valida la respuesta con el esquema, sin sesión ni herramientas", async () => {
    const { engine, sessions } = setup(answering('```json\n{"items":["a","b"]}\n```'));

    const output = await engine.complete({ system: "consolida", prompt: "dame items", schema: Answer });

    expect(output).toEqual({ items: ["a", "b"] });
    expect(sessions).toHaveLength(1);
    expect(sessions[0]?.options).toMatchObject({ tools: [], mcpServers: {}, strictMcpConfig: true, settingSources: [], systemPrompt: "consolida" });
    expect(sessions[0]?.prompts[0]).toContain("dame items");
    expect(sessions[0]?.closed).toBe(true);
  });

  it("reintenta una vez citando el error y luego acepta", async () => {
    const { engine, sessions } = setup(answering('{"items":"no"}', '{"items":["ok"]}'));

    const output = await engine.complete({ system: "s", prompt: "p", schema: Answer });

    expect(output).toEqual({ items: ["ok"] });
    expect(sessions).toHaveLength(2);
    expect(sessions[1]?.prompts[0]).toMatch(/no sirvió/);
  });

  it("dos respuestas inválidas → provider_error", async () => {
    const { engine } = setup(answering("no es json", '{"otra":1}'));

    const failure = await engine.complete({ system: "s", prompt: "p", schema: Answer }).catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(EngineError);
    expect(failure).toMatchObject({ code: "provider_error" });
  });
});
