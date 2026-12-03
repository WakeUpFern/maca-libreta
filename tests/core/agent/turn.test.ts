import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { APICallError, RetryError } from "ai";
import { MockLanguageModelV4, convertArrayToReadableStream } from "ai/test";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Engine } from "../../../src/core/agent/engine";
import { aiSdkEngine } from "../../../src/core/agent/engines/ai-sdk";
import { toolHandlers } from "../../../src/core/agent/tools";
import { type TurnEvent, TurnEventSchema, type TurnInput, runTurn } from "../../../src/core/agent/turn";
import { createAnchor } from "../../../src/core/anchoring";
import { newCommentId, serializeCommentsFile } from "../../../src/core/comments-store";
import { modelKey } from "../../../src/core/generation";
import type { RateWaitSink } from "../../../src/core/rate-limit";
import { AI_EMAIL, type NotesRepo, openNotesRepo, sha256 } from "../../../src/core/notes-repo";
import { AppConfig, CommentsFile, DrawingsFile, type ModelRef, ProviderConfig } from "../../../src/core/schemas";
import { claudeCodeEngine } from "../../../src/server/engines/claude-code";
import { type FakeTurn, fakeQuery, msg } from "../../server/engines/fake-claude-code";

const run = promisify(execFile);
const USER = { name: "Fer", email: "fer@example.com" };
const MODEL_REF: ModelRef = { provider: "mock", model: "m" };
const CONFIG = AppConfig.parse({
  version: 1,
  user: USER,
  defaultModel: MODEL_REF,
  providers: [{ id: "mock", kind: "ollama" }],
  memory: { enabled: false },
});
const NOTE = "ideas/n.md";
const META = `${NOTE}.meta`;
const TEXT = "# Gatos\n\nEl gato negro duerme aquí.\nLa casa es grande.\nEl perro come pan.\n";

type Call = { tool: string; input: Record<string, unknown> } | { text: string };
type StreamPart = Awaited<ReturnType<MockLanguageModelV4["doStream"]>>["stream"] extends ReadableStream<infer P> ? P : never;

const USAGE = {
  inputTokens: { total: 5, noCache: 5, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 7, text: 7, reasoning: undefined },
};

/** Modelo simulado: cada llamada del SDK consume un paso del guion; al acabarse, responde texto y para. */
function scripted(steps: Call[][], onStep?: (index: number) => void | Promise<void>): MockLanguageModelV4 {
  let index = 0;
  return new MockLanguageModelV4({
    doStream: async () => {
      const current = index++;
      await onStep?.(current);
      const calls = steps[current] ?? [{ text: "listo" }];
      const chunks = calls.flatMap((call, i): StreamPart[] =>
        "text" in call
          ? [
              { type: "text-start", id: `t${i}` },
              { type: "text-delta", id: `t${i}`, delta: call.text },
              { type: "text-end", id: `t${i}` },
            ]
          : [{ type: "tool-call", toolCallId: `call-${current}-${i}`, toolName: call.tool, input: JSON.stringify(call.input) }],
      );
      const usesTools = calls.some((call) => "tool" in call);
      return {
        stream: convertArrayToReadableStream<StreamPart>([
          ...chunks,
          { type: "finish", finishReason: { unified: usesTools ? "tool-calls" : "stop", raw: undefined }, usage: USAGE },
        ]),
      };
    },
  });
}

/** El motor del AI SDK con el proveedor y los parámetros de generación de `config`, como lo arma el servidor. */
function engineFor(model: MockLanguageModelV4, config: AppConfig, ref: ModelRef, waits?: RateWaitSink) {
  const provider = config.providers.find((entry) => entry.id === ref.provider);
  return aiSdkEngine({ model, provider, generation: config.generation[modelKey(ref)], waits });
}

let dir: string;
let repo: NotesRepo;
let engineTmp: string;

const CLAUDE_CODE = ProviderConfig.parse({ id: "claude", kind: "claude-code" });

/** Motor Claude Code con un `query` falso que llama a las herramientas por MCP, un paso del guion por turno. */
function claudeCodeScripted(steps: Call[][], replies: { isError: boolean; text: string }[] = []): Engine {
  if (CLAUDE_CODE.kind !== "claude-code") throw new Error("se esperaba claude-code");
  const scripts = steps.map(
    (calls) =>
      async function* (t: FakeTurn) {
        yield msg.init();
        for (const call of calls) {
          if ("text" in call) yield msg.text(call.text);
          else replies.push(await t.callTool(call.tool, call.input));
        }
        yield msg.assistant("msg_1");
        yield msg.success();
      },
  );
  return claudeCodeEngine(CLAUDE_CODE, MODEL_REF.model, { query: fakeQuery(scripts).query, tmpDir: engineTmp });
}

/** La prueba del invariante corre con cada motor (§12.7.6 E1). */
const ENGINES: [string, (steps: Call[][]) => MockLanguageModelV4 | Engine][] = [
  ["ai-sdk", (steps) => scripted(steps)],
  ["claude-code", (steps) => claudeCodeScripted(steps)],
];

async function git(...args: string[]): Promise<string> {
  return (await run("git", args, { cwd: dir })).stdout;
}

async function head(): Promise<string> {
  return (await git("rev-parse", "HEAD")).trim();
}

async function onDisk(rel: string): Promise<string> {
  return readFile(join(dir, rel), "utf8");
}

async function writeLegacyMode(mode: "comment" | "write"): Promise<void> {
  await repo.commitFiles([{ path: `${META}/settings.json`, content: JSON.stringify({ version: 1, mode }) }], USER, "docs: settings");
}

async function turn(
  input: TurnInput,
  model: MockLanguageModelV4 | Engine,
  extra: { config?: AppConfig; modelRef?: ModelRef; signal?: AbortSignal; onEvent?: (e: TurnEvent) => void; toolHandlers?: typeof toolHandlers } = {},
) {
  const events: TurnEvent[] = [];
  const result = await runTurn({
    repo,
    input,
    engine: model instanceof MockLanguageModelV4 ? engineFor(model, extra.config ?? CONFIG, extra.modelRef ?? MODEL_REF) : model,
    modelRef: extra.modelRef ?? MODEL_REF,
    config: extra.config ?? CONFIG,
    signal: extra.signal,
    toolHandlers: extra.toolHandlers,
    emit: (event) => {
      events.push(TurnEventSchema.parse(event));
      extra.onEvent?.(event);
    },
  });
  return { result, events };
}

function ofType<T extends TurnEvent["type"]>(events: TurnEvent[], type: T): Extract<TurnEvent, { type: T }>[] {
  return events.filter((event): event is Extract<TurnEvent, { type: T }> => event.type === type);
}

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "maca-turn-"));
  engineTmp = await mkdtemp(join(tmpdir(), "maca-turn-engine-"));
  repo = await openNotesRepo({ dir, user: USER, autosaveCommitSeconds: 3600 });
  await repo.createNote(NOTE, TEXT);
});

afterEach(async () => {
  await repo.close().catch(() => undefined);
  await rm(dir, { recursive: true, force: true });
  await rm(engineTmp, { recursive: true, force: true });
});

describe("runTurn think (solo comenta)", () => {
  it("AC2 (invariante, no se borra): think con 2 comentarios y un replace inexistente no toca el .md", async () => {
    const before = sha256(await onDisk(NOTE));
    const headBefore = await head();
    const model = scripted([
      [
        { tool: "comment", input: { quote: "El gato negro", kind: "question", body: "¿Por qué negro?" } },
        { tool: "comment", input: { quote: "La casa es grande", kind: "challenge", body: "¿Grande comparada con qué?" } },
      ],
      [{ tool: "replace", input: { old_text: "El perro", new_text: "El lobo" } }],
    ]);

    const { result, events } = await turn({ action: "think", path: NOTE }, model);

    const offered = (model.doStreamCalls[0]?.tools ?? []).map((t) => t.name).sort();
    expect(offered).toEqual(["comment", "draw", "read_note", "reply_comment"]);
    const replaceResult = ofType(events, "tool.result").find((e) => e.name === "replace");
    expect(replaceResult?.ok).toBe(false);
    expect(replaceResult?.error).toMatch(/NoSuchTool|unavailable tool/);

    expect(result.status).toBe("ok");
    expect(sha256(await onDisk(NOTE))).toBe(before);
    expect((await git("rev-list", "--count", `${headBefore}..HEAD`)).trim()).toBe("1");
    expect((await git("log", "-1", "--format=%s")).trim()).toBe("ai(comment): 2 comentarios");
    const touched = (await git("show", "--name-only", "--format=", "HEAD")).trim().split("\n");
    expect(touched).toEqual([`${META}/comments.json`]);
    expect(await git("status", "--porcelain")).toBe("");

    const saved = CommentsFile.parse(JSON.parse(await onDisk(`${META}/comments.json`)));
    expect(saved.comments.map((c) => [c.anchor.exact, c.kind, c.author])).toEqual([
      ["El gato negro", "question", "mock/m"],
      ["La casa es grande", "challenge", "mock/m"],
    ]);
    expect(events.at(-1)).toMatchObject({ type: "turn.end", status: "ok" });
  });

  it.each(ENGINES)("AC2b (%s): herramientas de edición forzadas en un turno think -> invariant_violation, sin commit", async (_engine, script) => {
    const headBefore = await head();
    const model = script([[{ tool: "replace", input: { old_text: "El perro", new_text: "El lobo" } }]]);

    const { result, events } = await turn({ action: "think", path: NOTE }, model, {
      toolHandlers: (_mode, state, emit) => toolHandlers("write", state, emit),
    });

    expect(result).toEqual({ status: "error", sha: null });
    expect(ofType(events, "error")).toEqual([expect.objectContaining({ code: "invariant_violation" })]);
    expect(await head()).toBe(headBefore);
    expect(await onDisk(NOTE)).toBe(TEXT);
    expect(await git("status", "--porcelain")).toBe("");
  });

  it("E1 (claude-code): replace en un turno think responde tool_not_allowed y el .md no cambia", async () => {
    const before = sha256(await onDisk(NOTE));
    const headBefore = await head();
    const replies: { isError: boolean; text: string }[] = [];
    const engine = claudeCodeScripted([
      [
        { tool: "comment", input: { quote: "El gato negro", kind: "question", body: "¿Por qué negro?" } },
        { tool: "replace", input: { old_text: "El perro", new_text: "El lobo" } },
      ],
    ], replies);

    const { result, events } = await turn({ action: "think", path: NOTE }, engine);

    expect(replies.map((reply) => reply.isError)).toEqual([false, true]);
    expect(replies[1]?.text).toMatch(/^tool_not_allowed/);
    const replaceResult = ofType(events, "tool.result").find((e) => e.name === "replace");
    expect(replaceResult).toMatchObject({ ok: false, error: expect.stringMatching(/^tool_not_allowed/) });
    expect(result.status).toBe("ok");
    expect(sha256(await onDisk(NOTE))).toBe(before);
    expect((await git("rev-list", "--count", `${headBefore}..HEAD`)).trim()).toBe("1");
    const touched = (await git("show", "--name-only", "--format=", "HEAD")).trim().split("\n");
    expect(touched).toEqual([`${META}/comments.json`]);
    expect(await git("status", "--porcelain")).toBe("");
  });

  it("AC8: draw guarda el svg y su entrada, con drawing.element en orden", async () => {
    const svg =
      '<svg viewBox="0 0 640 200"><path d="M0 0 L10 10" stroke="currentColor" fill="none"/><line x1="0" y1="0" x2="5" y2="5" stroke="currentColor"/><circle cx="3" cy="3" r="2" stroke="currentColor" fill="none"/><path d="M20 20 L30 30" stroke="currentColor" fill="none"/></svg>';
    const selection = { text: "La casa es grande.", range: { from: TEXT.indexOf("La casa"), to: TEXT.indexOf("La casa") + 18 } };
    const model = scripted([[{ tool: "draw", input: { quote: "La casa es grande.", title: "Casa", svg } }]]);

    const { result, events } = await turn({ action: "ask", path: NOTE, message: "Dibuja esto", selection }, model);

    expect(result.status).toBe("ok");
    const drawingEvents = events.filter((e) => e.type.startsWith("drawing."));
    expect(drawingEvents.map((e) => e.type)).toEqual([
      "drawing.start",
      "drawing.element",
      "drawing.element",
      "drawing.element",
      "drawing.element",
      "drawing.end",
    ]);
    const elements = ofType(events, "drawing.element");
    expect(elements.map((e) => e.index)).toEqual([0, 1, 2, 3]);
    expect(elements.map((e) => e.element.match(/^<(\w+)/)?.[1])).toEqual(["path", "line", "circle", "path"]);

    const index = DrawingsFile.parse(JSON.parse(await onDisk(`${META}/drawings.json`)));
    expect(index.drawings).toHaveLength(1);
    const [drawing] = index.drawings;
    expect(drawing?.file).toBe(`drawings/${drawing?.id}.svg`);
    expect(drawing?.anchor.exact).toBe("La casa es grande.");
    expect(elements.every((e) => e.drawingId === drawing?.id)).toBe(true);
    expect(await onDisk(`${META}/${drawing?.file}`)).toContain("<circle");
    expect(await onDisk(NOTE)).toBe(TEXT);
    expect((await git("log", "-1", "--format=%s")).trim()).toBe("ai(comment): 1 dibujo");
  });

  it("AC9: draw con <script> y onload guarda y emite el svg sin ellos", async () => {
    const svg =
      '<svg viewBox="0 0 640 100" onload="alert(1)"><script>alert(2)</script><path d="M0 0 L5 5" stroke="currentColor" onload="alert(3)"/><path d="M10 0 L15 5" stroke="currentColor"/><path d="M20 0 L25 5" stroke="currentColor"/><path d="M30 0 L35 5" stroke="currentColor"/></svg>';
    const model = scripted([[{ tool: "draw", input: { quote: "El perro come pan.", title: "Perro", svg } }]]);

    const { result, events } = await turn(
      { action: "ask", path: NOTE, message: "Dibuja esto", selection: { text: "El perro come pan.", range: { from: TEXT.indexOf("El perro"), to: TEXT.indexOf("El perro") + 18 } } },
      model,
    );

    expect(result.status).toBe("ok");
    const [drawing] = DrawingsFile.parse(JSON.parse(await onDisk(`${META}/drawings.json`))).drawings;
    const saved = await onDisk(`${META}/${drawing?.file}`);
    expect(saved).toContain("<path");
    expect(saved).not.toMatch(/script|onload|alert/i);
    const streamed = JSON.stringify(events);
    expect(streamed).not.toMatch(/script|onload|alert/i);
  });

  describe("revisión de composición de draw", () => {
    const CROWDED =
      '<svg viewBox="0 0 640 200"><text x="100" y="40">Entrenar</text><text x="120" y="40">Predecir</text><path d="M24 80 L100 80" stroke="currentColor"/><path d="M24 120 L100 120" stroke="currentColor"/></svg>';
    const CLEAN =
      '<svg viewBox="0 0 640 200"><text x="100" y="40">Entrenar</text><text x="300" y="40">Predecir</text><path d="M24 80 L100 80" stroke="currentColor"/><path d="M24 120 L100 120" stroke="currentColor"/></svg>';
    const quote = "La casa es grande.";
    const selection = { text: quote, range: { from: TEXT.indexOf("La casa"), to: TEXT.indexOf("La casa") + 18 } };
    const drawCall = (svg: string): Call => ({ tool: "draw", input: { quote, title: "Casa", svg } });

    it("el primer draw con problemas falla con layout_issues sin guardar nada; el corregido se guarda", async () => {
      const model = scripted([[drawCall(CROWDED)], [drawCall(CLEAN)]]);

      const { result, events } = await turn({ action: "ask", path: NOTE, message: "Dibuja esto", selection }, model);

      const results = ofType(events, "tool.result");
      expect(results.map((r) => r.ok)).toEqual([false, true]);
      expect(results[0]?.error).toContain("layout_issues");
      expect(results[0]?.error).toContain('"Entrenar" y "Predecir" se enciman');
      expect(events.filter((e) => e.type.startsWith("drawing.")).map((e) => e.type)).toEqual([
        "drawing.start",
        "drawing.element",
        "drawing.element",
        "drawing.element",
        "drawing.element",
        "drawing.end",
      ]);
      expect(result.status).toBe("ok");
      const { drawings } = DrawingsFile.parse(JSON.parse(await onDisk(`${META}/drawings.json`)));
      expect(drawings).toHaveLength(1);
      expect(await onDisk(`${META}/${drawings[0]?.file}`)).toContain('x="300"');
    });

    it("al tercer draw con problemas se acepta tal cual", async () => {
      const model = scripted([[drawCall(CROWDED)], [drawCall(CROWDED)], [drawCall(CROWDED)]]);

      const { events } = await turn({ action: "ask", path: NOTE, message: "Dibuja esto", selection }, model);

      expect(ofType(events, "tool.result").map((r) => r.ok)).toEqual([false, false, true]);
      const { drawings } = DrawingsFile.parse(JSON.parse(await onDisk(`${META}/drawings.json`)));
      expect(drawings).toHaveLength(1);
    });
  });

  it("abortar a mitad -> aborted, sin escribir nada", async () => {
    const headBefore = await head();
    const controller = new AbortController();
    const model = scripted([
      [{ tool: "comment", input: { quote: "El gato negro", kind: "question", body: "¿Por qué?" } }],
      [{ tool: "comment", input: { quote: "La casa", kind: "question", body: "¿Cuál?" } }],
    ]);

    const { result, events } = await turn({ action: "think", path: NOTE }, model, {
      signal: controller.signal,
      onEvent: (event) => {
        if (event.type === "comment.created") controller.abort();
      },
    });

    expect(result).toEqual({ status: "aborted", sha: null });
    expect(events.at(-1)).toMatchObject({ type: "turn.end", status: "aborted" });
    expect(await head()).toBe(headBefore);
    expect(existsSync(join(dir, META))).toBe(false);
    expect(await git("status", "--porcelain")).toBe("");
  });
});

describe("runTurn ask (puede editar)", () => {
  it("un settings.json viejo con mode comment se lee y ask puede editar", async () => {
    await writeLegacyMode("comment");
    const model = scripted([[{ tool: "replace", input: { old_text: "La casa es grande.", new_text: "La casa es enorme." } }]]);

    const { result } = await turn({ action: "ask", path: NOTE, message: "Cambia grande por enorme" }, model);

    expect(result.status).toBe("ok");
    expect(await onDisk(NOTE)).toBe(TEXT.replace("La casa es grande.", "La casa es enorme."));
  });

  it("ask sin selección edita la nota y comenta en el mismo turno", async () => {
    const model = scripted([
      [
        { tool: "replace", input: { old_text: "La casa es grande.", new_text: "La casa es enorme." } },
        { tool: "comment", input: { quote: "El gato negro", kind: "question", body: "¿Por qué negro?" } },
      ],
    ]);

    const { result } = await turn({ action: "ask", path: NOTE, message: "Cambia grande por enorme" }, model);

    expect(result.status).toBe("ok");
    expect(await onDisk(NOTE)).toBe(TEXT.replace("La casa es grande.", "La casa es enorme."));
    expect(CommentsFile.parse(JSON.parse(await onDisk(`${META}/comments.json`))).comments).toHaveLength(1);
  });

  it("AC5: ask con un replace -> 1 commit de IA que solo toca esa línea", async () => {
    const headBefore = await head();
    const model = scripted([[{ tool: "replace", input: { old_text: "La casa es grande.", new_text: "La casa es enorme." } }]]);

    const { result, events } = await turn({ action: "ask", path: NOTE, message: "Cambia grande por enorme" }, model);

    expect(result.status).toBe("ok");
    expect(result.sha).toBe(await head());
    expect((await git("rev-list", "--count", `${headBefore}..HEAD`)).trim()).toBe("1");
    expect((await git("log", "-1", "--format=%an|%ae|%cn|%ce")).trim()).toBe(`mock/m|${AI_EMAIL}|mock/m|${AI_EMAIL}`);
    expect((await git("diff", "--numstat", "HEAD~1")).trim()).toBe(`1\t1\t${NOTE}`);
    expect(await onDisk(NOTE)).toBe(TEXT.replace("La casa es grande.", "La casa es enorme."));
    expect(await git("log", "-1", "--format=%B")).toBe(
      `ai(edit): 1 edición\n\nAcción: ask\nNota: ${NOTE}\nModelo: mock/m\nPrompt: Cambia grande por enorme\n\n`,
    );
    expect(ofType(events, "note.preview").at(-1)?.content).toBe(await onDisk(NOTE));
    expect(ofType(events, "commit")).toEqual([expect.objectContaining({ sha: result.sha })]);
    expect(ofType(events, "usage")).toEqual([expect.objectContaining({ inputTokens: 10, outputTokens: 14, totalTokens: 24 })]);
  });

  describe("think", () => {
    const selection = { text: "El gato negro duerme aquí.", range: { from: 9, to: 35 } };

    it("con selección crea un comentario anclado y no toca el .md", async () => {
      const model = scripted([[{ tool: "comment", input: { quote: selection.text, kind: "explanation", body: "Porque sí." } }]]);
      const { result, events } = await turn({ action: "think", path: NOTE, selection }, model);
      expect(result.status).toBe("ok");
      expect(ofType(events, "comment.created")).toHaveLength(1);
      expect(await onDisk(NOTE)).toBe(TEXT);
      const file = CommentsFile.parse(JSON.parse(await onDisk(`${META}/comments.json`)));
      expect(file.comments[0]?.anchor.exact).toBe(selection.text);
    });

    it("sin selección funciona como revisión de la nota completa", async () => {
      const model = scripted([
        [
          { tool: "comment", input: { quote: "La casa es grande.", kind: "question", body: "¿Cuán grande?" } },
          { tool: "comment", input: { quote: "El perro come pan.", kind: "challenge", body: "¿Pan?" } },
        ],
      ]);
      const { result, events } = await turn({ action: "think", path: NOTE }, model);
      expect(result.status).toBe("ok");
      expect(ofType(events, "comment.created")).toHaveLength(2);
      expect(JSON.stringify(model.doStreamCalls[0]?.prompt)).toContain("<nota>");
    });

    it("un modelo que no llama herramientas termina en noop sin commit", async () => {
      const headBefore = await head();
      const { result, events } = await turn({ action: "think", path: NOTE, selection }, scripted([[{ text: "Nada que agregar." }]]));
      expect(result).toEqual({ status: "noop", sha: null });
      expect(events.at(-1)).toMatchObject({ type: "turn.end", status: "noop" });
      expect(await head()).toBe(headBefore);
    });

    it("la pista llega al mensaje del modelo", async () => {
      const model = scripted([[{ text: "ok" }]]);
      await turn({ action: "think", path: NOTE, selection, hint: "dibujar" }, model);
      const prompt = JSON.stringify(model.doStreamCalls[0]?.prompt);
      expect(prompt).toContain("Una revisión rápida sugiere: dibujar.");
    });
  });

  it("AC7: el único replace falla por cita ambigua -> tool.result ok:false, noop, sin commit", async () => {
    const headBefore = await head();
    const model = scripted([[{ tool: "replace", input: { old_text: "El ", new_text: "Un " } }]]);

    const { result, events } = await turn({ action: "ask", path: NOTE, message: "cambia" }, model);

    const results = ofType(events, "tool.result");
    expect(results).toEqual([expect.objectContaining({ name: "replace", ok: false })]);
    expect(results[0]?.error).toMatch(/^quote_ambiguous: .*2 veces/);
    expect(result).toEqual({ status: "noop", sha: null });
    expect(events.at(-1)).toMatchObject({ type: "turn.end", status: "noop" });
    expect(await head()).toBe(headBefore);
    expect(await onDisk(NOTE)).toBe(TEXT);
  });
});

describe("runTurn apply", () => {
  it("edita el .md y responde en el hilo", async () => {
    const quote = "El perro come pan.";
    const from = TEXT.indexOf(quote);
    const commentId = newCommentId();
    const at = new Date().toISOString();
    await repo.commitFiles(
      [
        {
          path: `${META}/comments.json`,
          content: serializeCommentsFile({
            version: 1,
            comments: [
              {
                id: commentId,
                anchor: createAnchor(TEXT, { from, to: from + quote.length }),
                author: "mock/m",
                kind: "suggestion",
                status: "open",
                suggestion: "El perro come pan con queso.",
                thread: [{ author: "mock/m", body: "Agrega el queso.", at }],
                createdAt: at,
              },
            ],
          }),
        },
      ],
      USER,
      "docs: comentario",
    );
    const model = scripted([
      [{ tool: "insert_after", input: { anchor_text: "come pan", new_text: " con queso" } }],
      [{ tool: "reply_comment", input: { commentId, body: "Agregué el queso." } }],
    ]);

    const { result } = await turn({ action: "apply", path: NOTE, commentId }, model);

    expect(result.status).toBe("ok");
    expect(await onDisk(NOTE)).toBe(TEXT.replace("come pan", "come pan con queso"));
    const [comment] = CommentsFile.parse(JSON.parse(await onDisk(`${META}/comments.json`))).comments;
    expect(comment?.thread.map((m) => [m.author, m.body])).toEqual([
      ["mock/m", "Agrega el queso."],
      ["mock/m", "Agregué el queso."],
    ]);
    expect((await git("log", "-1", "--format=%s")).trim()).toBe("ai(edit): 1 edición, 1 respuesta");
    expect((await git("show", "--name-only", "--format=", "HEAD")).trim().split("\n").sort()).toEqual(
      [NOTE, `${META}/comments.json`].sort(),
    );
    expect(await git("status", "--porcelain")).toBe("");
  });
});

describe("runTurn con parámetros de generación y razonamiento", () => {
  const NIM_REF: ModelRef = { provider: "nim", model: "nvidia/nemotron-3.5-lightning-30b-a3b" };
  const NIM_CONFIG = AppConfig.parse({
    version: 1,
    user: USER,
    defaultModel: NIM_REF,
    providers: [
      { id: "nim", kind: "openai-compatible", baseURL: "https://x.test/v1", apiKeyEnv: "NIM_API_KEY", thinking: "chat-template" },
    ],
    generation: {
      "nim/nvidia/nemotron-3.5-lightning-30b-a3b": {
        temperature: 0.4,
        maxOutputTokens: 4096,
        thinking: { enabled: true, budgetTokens: 2048 },
      },
    },
  });

  it("el modelo recibe temperature, maxOutputTokens y providerOptions del modelo configurado", async () => {
    const model = scripted([[{ text: "hola" }]]);
    await turn({ action: "think", path: NOTE }, model, { config: NIM_CONFIG, modelRef: NIM_REF });

    const call = model.doStreamCalls[0];
    expect(call?.temperature).toBe(0.4);
    expect(call?.maxOutputTokens).toBe(4096);
    expect(call?.providerOptions).toEqual({
      nim: { chat_template_kwargs: { enable_thinking: true }, reasoning_budget: 2048 },
    });
  });

  it("un proveedor ausente de config.providers no manda parámetros", async () => {
    const model = scripted([[{ text: "hola" }]]);
    await turn({ action: "think", path: NOTE }, model, { config: NIM_CONFIG });
    expect(model.doStreamCalls[0]?.temperature).toBeUndefined();
    expect(model.doStreamCalls[0]?.providerOptions).toBeUndefined();
  });

  it("reasoning-delta llega como reasoning.delta en orden, antes de turn.end, y no se guarda", async () => {
    const SECRET = "razonamiento-privado-xyz";
    const model = new MockLanguageModelV4({
      doStream: async () => ({
        stream: convertArrayToReadableStream<StreamPart>([
          { type: "reasoning-start", id: "r0" },
          { type: "reasoning-delta", id: "r0", delta: `${SECRET} uno` },
          { type: "reasoning-delta", id: "r0", delta: " dos" },
          { type: "reasoning-end", id: "r0" },
          { type: "text-start", id: "t0" },
          { type: "text-delta", id: "t0", delta: "listo" },
          { type: "text-end", id: "t0" },
          { type: "finish", finishReason: { unified: "stop", raw: undefined }, usage: USAGE },
        ]),
      }),
    });
    const { events } = await turn({ action: "think", path: NOTE }, model);

    const reasoning = ofType(events, "reasoning.delta");
    expect(reasoning.map((e) => e.text)).toEqual([`${SECRET} uno`, " dos"]);
    const types = events.map((e) => e.type);
    expect(types.lastIndexOf("reasoning.delta")).toBeLessThan(types.indexOf("turn.end"));
    const tracked = (await git("ls-files")).split("\n").filter(Boolean);
    for (const file of tracked) expect(await onDisk(file)).not.toContain(SECRET);
    expect(await git("log", "--all", "-p")).not.toContain(SECRET);
  });
});

describe("límite de peticiones", () => {
  const NVIDIA_CONFIG = AppConfig.parse({
    version: 1,
    user: USER,
    defaultModel: MODEL_REF,
    providers: [{ id: "mock", kind: "openai-compatible", baseURL: "https://integrate.api.nvidia.com/v1", apiKeyEnv: "NVIDIA_API_KEY" }],
  });
  const tooMany = () =>
    new APICallError({ message: "Too Many Requests", url: "http://x", requestBodyValues: {}, statusCode: 429 });
  const failing = (error: unknown) =>
    new MockLanguageModelV4({
      doStream: async () => {
        throw error;
      },
    });

  it("un 429 termina en rate_limited con mensaje en español", async () => {
    const { events } = await turn({ action: "think", path: NOTE }, failing(tooMany()));
    const [error] = ofType(events, "error");
    expect(error?.code).toBe("rate_limited");
    expect(error?.message).toBe("mock limitó las peticiones (429). Espera un minuto y vuelve a intentar.");
  });

  it("agrega la pista de NVIDIA solo con baseURL de nvidia.com, también dentro de un RetryError", async () => {
    const retry = new RetryError({ message: "Failed after 3 attempts", reason: "maxRetriesExceeded", errors: [tooMany(), tooMany()] });
    const { events } = await turn({ action: "think", path: NOTE }, failing(retry), { config: NVIDIA_CONFIG });
    expect(ofType(events, "error")[0]?.message).toContain("Las cuentas gratis de NVIDIA NIM permiten 40 por minuto.");
  });

  it("otro APICallError es provider_error", async () => {
    const boom = new APICallError({ message: "boom", url: "http://x", requestBodyValues: {}, statusCode: 500 });
    const { events } = await turn({ action: "think", path: NOTE }, failing(boom));
    expect(ofType(events, "error")[0]).toMatchObject({ code: "provider_error", message: "mock respondió 500: boom" });
  });

  it("turn.end lleva requests igual al número de pasos", async () => {
    const model = scripted([[{ tool: "comment", input: { quote: "El gato negro", kind: "question", body: "¿Por qué?" } }]]);
    const { events } = await turn({ action: "think", path: NOTE }, model);
    expect(ofType(events, "turn.end")[0]?.requests).toBe(2);
  });

  it("las esperas del proveedor se emiten como rate.wait y cuentan como peticiones", async () => {
    const waits: RateWaitSink = {};
    const model = scripted([[]], () => waits.listener?.(20_000));
    const events: TurnEvent[] = [];
    const engine = engineFor(model, CONFIG, MODEL_REF, waits);
    await runTurn({ repo, input: { action: "think", path: NOTE }, engine, modelRef: MODEL_REF, config: CONFIG, emit: (e) => events.push(e) });
    expect(ofType(events, "rate.wait")).toEqual([expect.objectContaining({ seconds: 20 })]);
    expect(ofType(events, "turn.end")[0]?.requests).toBe(2);
  });

  it("un 429 después de un paso con uso emite ese uso y turn.end cuenta pasos más esperas", async () => {
    const waits: RateWaitSink = {};
    const model = scripted([[{ tool: "comment", input: { quote: "El gato negro", kind: "question", body: "¿Por qué?" } }]], (index) => {
      if (index === 0) return;
      waits.listener?.(20_000);
      waits.listener?.(40_000);
      throw tooMany();
    });
    const events: TurnEvent[] = [];
    const engine = engineFor(model, CONFIG, MODEL_REF, waits);
    await runTurn({ repo, input: { action: "think", path: NOTE }, engine, modelRef: MODEL_REF, config: CONFIG, emit: (e) => events.push(e) });
    expect(ofType(events, "usage")).toEqual([expect.objectContaining({ inputTokens: 5, outputTokens: 7 })]);
    expect(ofType(events, "error")[0]?.code).toBe("rate_limited");
    expect(ofType(events, "turn.end")).toEqual([expect.objectContaining({ status: "error", requests: 3 })]);
  });

  it("un fallo que no es del proveedor después de un paso también emite el uso de ese paso", async () => {
    const model = scripted([[{ tool: "comment", input: { quote: "El gato negro", kind: "question", body: "¿Por qué?" } }]], (index) => {
      if (index > 0) throw new TypeError("fetch failed");
    });
    const { events } = await turn({ action: "think", path: NOTE }, model);
    expect(ofType(events, "usage")).toEqual([expect.objectContaining({ inputTokens: 5, outputTokens: 7 })]);
    expect(ofType(events, "error")[0]).toMatchObject({ code: "model_error", message: "fetch failed" });
    expect(ofType(events, "turn.end")).toEqual([expect.objectContaining({ status: "error", requests: 1 })]);
  });
});

describe("contexto heredado", () => {
  async function put(rel: string, content: string): Promise<void> {
    await mkdir(join(dir, rel, ".."), { recursive: true });
    await writeFile(join(dir, rel), content);
  }

  function systemOf(model: MockLanguageModelV4): string {
    return JSON.stringify(model.doStreamCalls[0]?.prompt[0]);
  }

  it("el prompt trae raíz, carpeta y memoria en orden y se emite context.loaded sin contenido", async () => {
    await put("AGENTS.md", "REGLA-RAIZ");
    await put("ideas/AGENTS.md", "REGLA-CARPETA");
    await put("ideas/.maca/memoria.md", "MEMORIA-CARPETA");
    const model = scripted([[{ text: "nada" }]]);

    const { events } = await turn({ action: "think", path: NOTE }, model);

    const system = systemOf(model);
    const positions = ["REGLA-RAIZ", "REGLA-CARPETA", "MEMORIA-CARPETA"].map((needle) => system.indexOf(needle));
    expect(positions.every((p) => p > -1)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
    expect(system).toContain("Contexto de la persona y de esta carpeta");

    const loaded = ofType(events, "context.loaded");
    expect(loaded).toHaveLength(1);
    expect(loaded[0]?.sources.map((s) => s.path)).toEqual(["AGENTS.md", "ideas/AGENTS.md", "ideas/.maca/memoria.md"]);
    expect(JSON.stringify(loaded[0])).not.toContain("REGLA-RAIZ");
    expect(events.findIndex((e) => e.type === "context.loaded")).toBe(events.findIndex((e) => e.type === "turn.start") + 1);
  });

  it("sin archivos de contexto no hay encabezado ni evento", async () => {
    const model = scripted([[{ text: "nada" }]]);
    const { events } = await turn({ action: "think", path: NOTE }, model);
    expect(systemOf(model)).not.toContain("Contexto de la persona");
    expect(ofType(events, "context.loaded")).toHaveLength(0);
  });

  it("un AGENTS.md que es symlink hacia fuera del vault se ignora", async () => {
    const outside = await mkdtemp(join(tmpdir(), "maca-fuera-"));
    try {
      await writeFile(join(outside, "secreto.md"), "SECRETO-FUERA");
      await symlink(join(outside, "secreto.md"), join(dir, "AGENTS.md"));
      const model = scripted([[{ text: "nada" }]]);
      const { result } = await turn({ action: "think", path: NOTE }, model);
      expect(result.status).toBe("noop");
      expect(systemOf(model)).not.toContain("SECRETO-FUERA");
    } finally {
      await rm(outside, { recursive: true, force: true });
    }
  });

  it("think: el .md no cambia con contexto heredado", async () => {
    await put("AGENTS.md", "REGLA-RAIZ");
    const before = sha256(await onDisk(NOTE));
    await turn({ action: "think", path: NOTE }, scripted([[{ tool: "comment", input: { quote: "El gato negro", kind: "question", body: "¿Por qué?" } }]]));
    expect(sha256(await onDisk(NOTE))).toBe(before);
  });
});

describe("consolidación de memoria al final del turno", () => {
  const withMemory = (enabled: boolean) => AppConfig.parse({ ...CONFIG, memory: { enabled } });
  const commenting = () => scripted([[{ tool: "comment", input: { quote: "El gato negro", kind: "question", body: "¿Por qué?" } }]]);

  it("con memory.enabled false no hay llamada extra al modelo", async () => {
    const model = commenting();
    const { result } = await turn({ action: "think", path: NOTE }, model, { config: withMemory(false) });
    expect(result.status).toBe("ok");
    expect(model.doStreamCalls).toHaveLength(2);
    expect(model.doGenerateCalls).toHaveLength(0);
  });

  it("con memory.enabled true hay una llamada más y turn.end.requests no la cuenta", async () => {
    const model = commenting();
    const { result, events } = await turn({ action: "think", path: NOTE }, model, { config: withMemory(true) });
    expect(result.status).toBe("ok");
    expect(model.doGenerateCalls).toHaveLength(1);
    expect(ofType(events, "turn.end")[0]?.requests).toBe(2);
  });

  it("un turno noop no consolida", async () => {
    const model = scripted([[{ text: "nada que decir" }]]);
    const { result } = await turn({ action: "think", path: NOTE }, model, { config: withMemory(true) });
    expect(result.status).toBe("noop");
    expect(model.doGenerateCalls).toHaveLength(0);
  });
});
