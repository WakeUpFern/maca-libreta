import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { LanguageModel } from "ai";
import { convertArrayToReadableStream, MockLanguageModelV4 } from "ai/test";
import type { Engine } from "../../src/core/agent/engine";
import { aiSdkEngine } from "../../src/core/agent/engines/ai-sdk";
import { TurnEventSchema, type TurnEvent } from "../../src/core/agent/turn";
import { makeReanchorHook } from "../../src/core/note-view";
import { type NotesRepo, openNotesRepo } from "../../src/core/notes-repo";
import { AppConfig } from "../../src/core/schemas";
import { type AppContext, type EngineFactory, setContext } from "../../src/server/context";

export const USER = { name: "Fer", email: "fer@example.com" };

export const CONFIG = AppConfig.parse({
  version: 1,
  user: USER,
  defaultModel: { provider: "mock", model: "m" },
  providers: [{ id: "mock", kind: "ollama" }],
});

export type Vault = { dir: string; repo: NotesRepo; context: AppContext; cleanup: () => Promise<void> };

export async function openVault(opts: { config?: AppConfig; makeEngine?: EngineFactory } = {}): Promise<Vault> {
  const dir = await mkdtemp(join(tmpdir(), "maca-api-"));
  let repo: NotesRepo | undefined;
  repo = await openNotesRepo({
    dir,
    user: USER,
    autosaveCommitSeconds: 3600,
    beforeUserCommit: (changed) => makeReanchorHook(repo as NotesRepo)(changed),
  });
  const context: AppContext = { repo, config: opts.config ?? CONFIG, makeEngine: opts.makeEngine };
  setContext(context);
  return {
    dir,
    repo,
    context,
    cleanup: async () => {
      setContext(null);
      await repo.close();
      await rm(dir, { recursive: true, force: true });
    },
  };
}

/** El modelo simulado detrás del motor del AI SDK, sin proveedor ni parámetros de generación. */
export function engineOf(model: LanguageModel): Engine {
  return aiSdkEngine({ model, provider: undefined, generation: undefined });
}

export function request(method: string, path: string, body?: unknown): Request {
  return new Request(`http://localhost${path}`, {
    method,
    ...(body === undefined ? {} : { body: JSON.stringify(body), headers: { "content-type": "application/json" } }),
  });
}

export function notePath(path: string): string {
  return encodeURIComponent(path);
}

export type Call = { tool: string; input: Record<string, unknown> } | { text: string };
type StreamPart = Awaited<ReturnType<MockLanguageModelV4["doStream"]>>["stream"] extends ReadableStream<infer P> ? P : never;

const USAGE = {
  inputTokens: { total: 5, noCache: 5, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 7, text: 7, reasoning: undefined },
};

/** Modelo simulado: cada llamada del SDK consume un paso del guion; al acabarse, responde texto y para. */
export function scripted(steps: Call[][], onStep?: (index: number) => void | Promise<void>): MockLanguageModelV4 {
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

export function failing(message: string): MockLanguageModelV4 {
  return new MockLanguageModelV4({
    doStream: async () => {
      throw new Error(message);
    },
  });
}

export async function readEvents(response: Response): Promise<TurnEvent[]> {
  const text = await response.text();
  return text
    .split("\n\n")
    .filter((block) => block.trim() !== "")
    .map((block) => {
      const lines = block.split("\n");
      const event = lines.find((line) => line.startsWith("event: "))?.slice("event: ".length);
      const data = lines.find((line) => line.startsWith("data: "))?.slice("data: ".length) ?? "";
      const parsed = TurnEventSchema.parse(JSON.parse(data));
      if (parsed.type !== event) throw new Error(`event: ${event} no coincide con data.type ${parsed.type}`);
      return parsed;
    });
}
