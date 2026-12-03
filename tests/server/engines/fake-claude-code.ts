import type { Options, Query, query, SDKAssistantMessageError, SDKMessage, SDKUserMessage } from "@anthropic-ai/claude-agent-sdk";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";

/** Un turno visto desde el `query` falso: el mensaje recibido y acceso real a las herramientas MCP de la sesión. */
export type FakeTurn = {
  prompt: string;
  /** Llama a `mcp__maca__<name>` por el servidor MCP que el motor pasó en `mcpServers`, como lo haría Claude Code. */
  callTool(name: string, args: Record<string, unknown>): Promise<{ isError: boolean; text: string }>;
  /** Se resuelve cuando el motor llama a `interrupt()` durante este turno. */
  interrupted: Promise<void>;
};

/** Mensajes que el SDK emite en un turno. Puede lanzar, como el iterador real. */
export type Script = (turn: FakeTurn) => AsyncGenerator<SDKMessage, void>;

export type FakeSession = {
  options: Options;
  prompts: string[];
  interrupts: number;
  closed: boolean;
};

// Los mensajes del SDK tienen decenas de campos que el motor no lee; los builders llenan los que sí.
function sdk(message: object): SDKMessage {
  return message as SDKMessage;
}

export const msg = {
  init: (tools: string[] = ["mcp__maca__read_note", "mcp__maca__comment"]) =>
    sdk({ type: "system", subtype: "init", tools, mcp_servers: [{ name: "maca", status: "connected" }], uuid: "u", session_id: "s" }),
  text: (text: string, parent: string | null = null) =>
    sdk({
      type: "stream_event",
      event: { type: "content_block_delta", index: 0, delta: { type: "text_delta", text } },
      parent_tool_use_id: parent,
      uuid: "u",
      session_id: "s",
    }),
  assistant: (id: string, error?: SDKAssistantMessageError) =>
    sdk({ type: "assistant", message: { id, content: [] }, parent_tool_use_id: null, uuid: "u", session_id: "s", ...(error ? { error } : {}) }),
  success: (usage = { input_tokens: 11, output_tokens: 13 }) =>
    sdk({ type: "result", subtype: "success", is_error: false, terminal_reason: "completed", result: "", usage, errors: [] }),
  answer: (result: string) =>
    sdk({ type: "result", subtype: "success", is_error: false, terminal_reason: "completed", result, usage: { input_tokens: 3, output_tokens: 4 }, errors: [] }),
  apiFailure: (text: string) =>
    sdk({ type: "result", subtype: "success", is_error: true, terminal_reason: "api_error", result: text, usage: { input_tokens: 0, output_tokens: 0 } }),
  interrupted: () =>
    sdk({
      type: "result",
      subtype: "error_during_execution",
      is_error: true,
      terminal_reason: "aborted_streaming",
      errors: ["[ede_diagnostic] result_type=user"],
      usage: { input_tokens: 0, output_tokens: 0 },
    }),
};

/** Turno por defecto: init, un poco de texto y éxito. */
export async function* plainTurn(): AsyncGenerator<SDKMessage, void> {
  yield msg.init();
  yield msg.text("hola");
  yield msg.assistant("msg_1");
  yield msg.success();
}

async function connect(options: Options): Promise<Client | null> {
  const server = options.mcpServers?.maca;
  if (server === undefined || !("instance" in server)) return null;
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await server.instance.connect(serverSide);
  const client = new Client({ name: "fake-claude-code", version: "0.0.0" });
  await client.connect(clientSide);
  return client;
}

function textOf(message: SDKUserMessage): string {
  const { content } = message.message;
  return typeof content === "string" ? content : JSON.stringify(content);
}

/**
 * `query` falso del Agent SDK. Cada mensaje de entrada (de cualquier sesión) consume el siguiente guion de `scripts`;
 * sin guiones restantes usa `plainTurn`. `sessions` registra cada llamada a `query`.
 */
export function fakeQuery(scripts: Script[] = []): { query: typeof query; sessions: FakeSession[] } {
  const sessions: FakeSession[] = [];
  const pending = [...scripts];

  const fake = (params: { prompt: string | AsyncIterable<SDKUserMessage>; options?: Options }): Query => {
    const options = params.options ?? {};
    const record: FakeSession = { options, prompts: [], interrupts: 0, closed: false };
    sessions.push(record);
    let onInterrupt: () => void = () => undefined;

    async function* run(): AsyncGenerator<SDKMessage, void> {
      const client = await connect(options);
      const inputs: AsyncIterable<SDKUserMessage> | SDKUserMessage[] =
        typeof params.prompt === "string"
          ? [{ type: "user", message: { role: "user", content: params.prompt }, parent_tool_use_id: null }]
          : params.prompt;
      for await (const input of inputs) {
        const prompt = textOf(input);
        record.prompts.push(prompt);
        const interrupted = new Promise<void>((resolve) => {
          onInterrupt = resolve;
        });
        const turn: FakeTurn = {
          prompt,
          interrupted,
          async callTool(name, args) {
            if (client === null) throw new Error("el motor no pasó el servidor MCP maca");
            const result = await client.callTool({ name, arguments: args });
            const first = Array.isArray(result.content) ? result.content[0] : undefined;
            const text = first && typeof first === "object" && "text" in first && typeof first.text === "string" ? first.text : "";
            return { isError: result.isError === true, text };
          },
        };
        yield* (pending.shift() ?? plainTurn)(turn);
      }
    }

    const generator = run();
    // Query es AsyncGenerator más una docena de métodos de control; el motor solo usa interrupt y close.
    return Object.assign(generator, {
      interrupt: async () => {
        record.interrupts++;
        onInterrupt();
        return undefined;
      },
      close: () => {
        record.closed = true;
      },
    }) as unknown as Query;
  };

  return { query: fake as typeof query, sessions };
}
