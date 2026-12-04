import type { LanguageModel } from "ai";
import type { Engine } from "../core/agent/engine";
import { aiSdkEngine } from "../core/agent/engines/ai-sdk";
import type { TurnInput } from "../core/agent/events";
import { parseCommentsFile } from "../core/comments-store";
import type { NotesRepo } from "../core/notes-repo";
import { metaDirOf } from "../core/paths";
import type { ModelRef } from "../core/schemas";

/** Modelo del modo de prueba (MACA_TEST_MODEL=mock): sin red, con guion determinista. */
export const MOCK_MODEL_REF: ModelRef = { provider: "ai", model: "test" };

type Call = { tool: string; input: Record<string, unknown> };

const CANVAS_HTML = `<!doctype html><html><body style="margin:0;font:16px sans-serif">
<p id="estado">sin ejecutar</p>
<script>
const intentos = [];
const pedido = fetch("/api/notes").then(() => intentos.push("fetch:abierto"), () => intentos.push("fetch:bloqueado"));
try { intentos.push(parent.document ? "parent:abierto" : "parent:vacio"); } catch { intentos.push("parent:bloqueado"); }
try { intentos.push(document.cookie === undefined ? "cookie:vacio" : "cookie:abierto"); } catch { intentos.push("cookie:bloqueado"); }
pedido.then(() => { document.getElementById("estado").textContent = "script corrió " + intentos.join(" "); });
</script></body></html>`;

function occurrences(text: string, needle: string): number {
  return needle === "" ? 0 : text.split(needle).length - 1;
}

/** Primera oración del primer párrafo que no sea título; cae a la línea entera o al texto completo si no es única. */
export function firstSentence(content: string): string {
  const line = content
    .split("\n")
    .map((entry) => entry.trim())
    .find((entry) => entry !== "" && !entry.startsWith("#"));
  const candidates = [
    line?.match(/^.*?[.!?](?=\s|$)/)?.[0],
    line,
    content.trim().slice(0, 4000),
  ];
  const unique = candidates.find((candidate) => candidate !== undefined && occurrences(content, candidate) === 1);
  return unique ?? content.trim().slice(0, 4000);
}

async function scriptFor(repo: NotesRepo, input: TurnInput): Promise<Call[]> {
  const { content } = await repo.readNote(input.path);
  const quote = firstSentence(content);
  switch (input.action) {
    case "ask":
      if (input.selection === undefined) {
        return [{ tool: "insert_after", input: { anchor_text: quote, new_text: " (revisado por el modelo simulado)" } }];
      }
      return [
        { tool: "comment", input: { quote, kind: "question", body: "Comentario de prueba del modelo simulado." } },
        ...(/dibuja/i.test(input.message) ? [{ tool: "canvas", input: { quote, title: "Lienzo de prueba", format: "html", content: CANVAS_HTML } }] : []),
      ];
    case "think":
      return [
        { tool: "comment", input: { quote, kind: "explanation", body: "Comentario de prueba del modelo simulado." } },
        { tool: "canvas", input: { quote, title: "Lienzo de prueba", format: "html", content: CANVAS_HTML } },
      ];
    case "reply":
      return [{ tool: "reply_comment", input: { commentId: input.commentId, body: "Respuesta de prueba del modelo simulado." } }];
    case "apply": {
      const file = `${metaDirOf(input.path)}/comments.json`;
      const comment = parseCommentsFile(await repo.readFile(file), file).comments.find((entry) => entry.id === input.commentId);
      const calls: Call[] = [];
      if (comment?.suggestion !== undefined) {
        calls.push({ tool: "replace", input: { old_text: comment.anchor.exact, new_text: comment.suggestion } });
      }
      calls.push({ tool: "reply_comment", input: { commentId: input.commentId, body: "Aplicado por el modelo simulado." } });
      return calls;
    }
    default: {
      const _exhaustive: never = input;
      return _exhaustive;
    }
  }
}

const USAGE = {
  inputTokens: { total: 5, noCache: 5, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 7, text: 7, reasoning: undefined },
};

/** Primer paso: las llamadas del guion; después, un texto final. La consolidación de memoria no aprende nada. */
export function createMockModel(repo: NotesRepo): (ref: ModelRef, input: TurnInput) => Promise<LanguageModel> {
  return async (_ref, input) => {
    const { MockLanguageModelV4, convertArrayToReadableStream } = await import("ai/test");
    const calls = await scriptFor(repo, input);
    type StreamPart = Awaited<ReturnType<InstanceType<typeof MockLanguageModelV4>["doStream"]>>["stream"] extends ReadableStream<
      infer P
    >
      ? P
      : never;
    let step = 0;
    return new MockLanguageModelV4({
      doStream: async () => {
        const current = step++;
        const parts: StreamPart[] =
          current === 0
            ? calls.map((call, index) => ({
                type: "tool-call",
                toolCallId: `mock-${index}`,
                toolName: call.tool,
                input: JSON.stringify(call.input),
              }))
            : [
                { type: "text-start", id: "t0" },
                { type: "text-delta", id: "t0", delta: "Listo." },
                { type: "text-end", id: "t0" },
              ];
        return {
          stream: convertArrayToReadableStream<StreamPart>([
            ...parts,
            { type: "finish", finishReason: { unified: current === 0 ? "tool-calls" : "stop", raw: undefined }, usage: USAGE },
          ]),
        };
      },
      doGenerate: async () => ({
        content: [{ type: "text", text: JSON.stringify({ memory: [], persona: [] }) }],
        finishReason: { unified: "stop", raw: undefined },
        usage: USAGE,
        warnings: [],
      }),
    });
  };
}

/** Motor del modo de prueba: el modelo simulado detrás de `aiSdkEngine`, sin proveedor ni parámetros. */
export function createMockEngine(repo: NotesRepo): (ref: ModelRef, input: TurnInput) => Promise<Engine> {
  const makeModel = createMockModel(repo);
  return async (ref, input) => aiSdkEngine({ model: await makeModel(ref, input), provider: undefined, generation: undefined });
}
