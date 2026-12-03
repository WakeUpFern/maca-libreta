import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { MockLanguageModelV4, convertArrayToReadableStream } from "ai/test";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { consolidateMemory, type TurnDigest } from "../../../src/core/agent/consolidate";
import { aiSdkEngine } from "../../../src/core/agent/engines/ai-sdk";
import { type TurnEvent, TurnEventSchema, runTurn } from "../../../src/core/agent/turn";
import { parseMemoryFile } from "../../../src/core/memory-file";
import { AI_EMAIL, type NotesRepo, openNotesRepo } from "../../../src/core/notes-repo";
import { AppConfig, type ModelRef } from "../../../src/core/schemas";

const run = promisify(execFile);
const USER = { name: "Fer", email: "fer@example.com" };
const MODEL_REF: ModelRef = { provider: "mock", model: "m" };
const NOTE = "ideas/n.md";
const MEMORY = "ideas/.maca/memoria.md";
const PERSONA = ".notes-app/persona.md";
const TEXT = "# Gatos\n\nEl gato negro duerme aquí.\n";
const DIGEST: TurnDigest = { notePath: NOTE, action: "explain", userText: "El gato negro", aiOutputs: ["Explicación del gato."] };

type StreamPart = Awaited<ReturnType<MockLanguageModelV4["doStream"]>>["stream"] extends ReadableStream<infer P> ? P : never;
type Ops = { memory: unknown[]; persona: unknown[] };

const USAGE = {
  inputTokens: { total: 5, noCache: 5, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 7, text: 7, reasoning: undefined },
};

/** El turno deja un comentario; la consolidación responde `ops` o falla si `ops` es un Error. */
function model(ops: Ops | Error): MockLanguageModelV4 {
  let streamed = 0;
  return new MockLanguageModelV4({
    doStream: async () => {
      const first = streamed++ === 0;
      const parts: StreamPart[] = first
        ? [
            {
              type: "tool-call",
              toolCallId: "c1",
              toolName: "comment",
              input: JSON.stringify({ quote: "El gato negro", kind: "explanation", body: "Es un gato." }),
            },
          ]
        : [
            { type: "text-start", id: "t" },
            { type: "text-delta", id: "t", delta: "listo" },
            { type: "text-end", id: "t" },
          ];
      return {
        stream: convertArrayToReadableStream<StreamPart>([
          ...parts,
          { type: "finish", finishReason: { unified: first ? "tool-calls" : "stop", raw: undefined }, usage: USAGE },
        ]),
      };
    },
    doGenerate: async () => {
      if (ops instanceof Error) throw ops;
      return {
        content: [{ type: "text", text: JSON.stringify(ops) }],
        finishReason: { unified: "stop", raw: undefined },
        usage: USAGE,
        warnings: [],
      };
    },
  });
}

function engineOf(m: MockLanguageModelV4) {
  return aiSdkEngine({ model: m, provider: undefined, generation: undefined });
}

function config(memory: Record<string, unknown> = {}): AppConfig {
  return AppConfig.parse({
    version: 1,
    user: USER,
    defaultModel: MODEL_REF,
    providers: [{ id: "mock", kind: "ollama" }],
    memory,
  });
}

let dir: string;
let repo: NotesRepo;

async function git(...args: string[]): Promise<string> {
  return (await run("git", args, { cwd: dir })).stdout;
}

async function touched(ref: string): Promise<string[]> {
  return (await git("show", "--name-only", "--format=", ref)).trim().split("\n").sort();
}

async function turn(m: MockLanguageModelV4, cfg: AppConfig) {
  const events: TurnEvent[] = [];
  const result = await runTurn({
    repo,
    input: { action: "explain", path: NOTE, selection: { text: "El gato negro", range: { from: 9, to: 22 } } },
    engine: engineOf(m),
    modelRef: MODEL_REF,
    config: cfg,
    emit: (event) => events.push(TurnEventSchema.parse(event)),
  });
  return { result, events };
}

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "maca-memoria-"));
  repo = await openNotesRepo({ dir, user: USER, autosaveCommitSeconds: 3600 });
  await repo.createNote(NOTE, TEXT);
});

afterEach(async () => {
  await repo.close().catch(() => undefined);
  await rm(dir, { recursive: true, force: true });
});

describe("consolidación después de un turno", () => {
  it("operaciones válidas generan un commit maca: memoria aparte del commit del turno", async () => {
    const m = model({
      memory: [{ op: "add", section: "explicado", text: "Qué significa el gato negro." }],
      persona: [{ op: "add", section: "domina", text: "Lee Markdown sin problema." }],
    });

    const { result, events } = await turn(m, config());

    expect(result.status).toBe("ok");
    expect((await git("log", "-2", "--format=%s|%ae")).trim().split("\n")).toEqual([
      `maca: memoria|${AI_EMAIL}`,
      `ai(comment): 1 comentario|${AI_EMAIL}`,
    ]);
    expect(await touched("HEAD~1")).toEqual([`${NOTE}.meta/comments.json`]);
    expect(await touched("HEAD")).toEqual([PERSONA, MEMORY].sort());
    expect(await git("log", "-1", "--format=%b")).toContain(`Nota: ${NOTE}`);
    expect(await git("log", "-1", "--format=%b")).toContain("Memoria: 1 nueva");

    const memory = parseMemoryFile(await readFile(join(dir, MEMORY), "utf8"), "memory");
    expect(memory.entries.map((entry) => [entry.section, entry.text])).toEqual([["explicado", "Qué significa el gato negro."]]);
    expect(await readFile(join(dir, NOTE), "utf8")).toBe(TEXT);

    const types = events.map((event) => event.type);
    expect(types.indexOf("memory.updated")).toBeGreaterThan(types.indexOf("turn.end"));
    const updated = events.find((event) => event.type === "memory.updated");
    expect(updated).toMatchObject({ sha: (await git("rev-parse", "HEAD")).trim(), applied: 2 });

    const prompt = JSON.stringify(m.doGenerateCalls[0]?.prompt);
    expect(prompt).toContain("El gato negro");
    expect(prompt).toContain("Es un gato.");
  });

  it("un modelo que falla en la consolidación no cambia el turno ni deja commit de memoria", async () => {
    const { result, events } = await turn(model(new Error("se cayó")), config());

    expect(result.status).toBe("ok");
    expect((await git("log", "-1", "--format=%s")).trim()).toBe("ai(comment): 1 comentario");
    expect(events.filter((event) => event.type === "turn.end")).toEqual([expect.objectContaining({ status: "ok" })]);
    expect(events.some((event) => event.type === "memory.updated" || event.type === "error")).toBe(false);
    expect(await git("status", "--porcelain")).toBe("");
  });

  it("personaInGit false escribe la persona fuera del commit y la deja en .gitignore", async () => {
    const m = model({
      memory: [{ op: "add", section: "decisiones", text: "Usar gatos." }],
      persona: [{ op: "add", section: "aprende", text: "Aprende con ejemplos." }],
    });

    await turn(m, config({ personaInGit: false }));

    expect((await git("log", "-1", "--format=%s")).trim()).toBe("maca: memoria");
    expect(await touched("HEAD")).toEqual([".gitignore", MEMORY].sort());
    expect(await readFile(join(dir, ".gitignore"), "utf8")).toContain(`${PERSONA}\n`);
    expect(await readFile(join(dir, PERSONA), "utf8")).toContain("Aprende con ejemplos.");
    expect((await git("check-ignore", PERSONA)).trim()).toBe(PERSONA);
    expect(await git("status", "--porcelain")).toBe("");
    expect(await git("log", "--all", "--format=%H", "--", PERSONA)).toBe("");
  });
});

describe("consolidateMemory", () => {
  it("operaciones vacías no generan commit", async () => {
    const before = (await git("rev-parse", "HEAD")).trim();

    const result = await consolidateMemory({ engine: engineOf(model({ memory: [], persona: [] })), repo, digest: DIGEST });

    expect(result).toEqual({ sha: null, applied: 0, rejected: 0 });
    expect((await git("rev-parse", "HEAD")).trim()).toBe(before);
  });

  it("operaciones que no aplican (id inexistente) no generan commit y se cuentan como rechazadas", async () => {
    const before = (await git("rev-parse", "HEAD")).trim();

    const result = await consolidateMemory({
      engine: engineOf(model({ memory: [{ op: "delete", id: "NOEXISTE" }], persona: [] })),
      repo,
      digest: DIGEST,
    });

    expect(result).toEqual({ sha: null, applied: 0, rejected: 1 });
    expect((await git("rev-parse", "HEAD")).trim()).toBe(before);
  });

  it("revertir el commit maca: memoria restaura la memoria anterior", async () => {
    await consolidateMemory({
      engine: engineOf(model({ memory: [{ op: "add", section: "decisiones", text: "Primera decisión." }], persona: [] })),
      repo,
      digest: DIGEST,
    });
    const first = await readFile(join(dir, MEMORY), "utf8");
    const [entry] = parseMemoryFile(first, "memory").entries;
    const second = await consolidateMemory({
      engine: engineOf(model({ memory: [{ op: "update", id: entry?.id ?? "", text: "Decisión corregida." }], persona: [] })),
      repo,
      digest: DIGEST,
    });
    expect(second.sha).not.toBeNull();
    expect(await readFile(join(dir, MEMORY), "utf8")).toContain("Decisión corregida.");

    await repo.revert(second.sha ?? "", NOTE);

    expect(await readFile(join(dir, MEMORY), "utf8")).toBe(first);
    expect((await git("log", "-1", "--format=%s")).trim()).toBe("revert: maca: memoria");
  });
});
