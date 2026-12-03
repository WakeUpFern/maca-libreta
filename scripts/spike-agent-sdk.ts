/**
 * Spike del Claude Agent SDK (ticket 041). Corre contra el `claude` real del host.
 * Uso: pnpm tsx scripts/spike-agent-sdk.ts [1 2 3 4 5 6]  (sin argumentos: todos)
 * SPIKE_STRICT=1 agrega strictMcpConfig a las opciones de aislamiento.
 * Cada experimento gasta una respuesta corta de claude-haiku-5-5 con effort low (los de error, ninguna).
 * Las salidas pasan por redact(): recortan correos, HOME y credenciales.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import {
  createSdkMcpServer,
  type Options,
  type Query,
  query,
  type SDKMessage,
  type SDKUserMessage,
  tool,
} from "@anthropic-ai/claude-agent-sdk";
import { z } from "zod";

const MODEL = "claude-haiku-5-5";
const HOST_CLAUDE = execFileSync("which", ["claude"], { encoding: "utf8" }).trim();

function redact(value: unknown): string {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  return text
    .split(homedir())
    .join("<HOME>")
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "<email>")
    .replace(/sk-ant-[\w-]+/g, "<key>");
}

function show(label: string, value: unknown): void {
  console.log(`  ${label}: ${redact(value)}`);
}

function base(extra: Options = {}): Options {
  return {
    model: MODEL,
    effort: "low",
    pathToClaudeCodeExecutable: HOST_CLAUDE,
    settingSources: [],
    cwd: mkdtempSync(join(tmpdir(), "maca-spike-")),
    env: process.env,
    ...extra,
  };
}

const ISOLATION: Options = {
  tools: [],
  allowedTools: ["mcp__maca__*"],
  permissionMode: "dontAsk",
  settingSources: [],
  // SPIKE_STRICT=1 agrega strictMcpConfig para comparar con la combinación exacta de §12.7.4.
  ...(process.env.SPIKE_STRICT === "1" ? { strictMcpConfig: true } : {}),
};

class Inbox implements AsyncIterable<SDKUserMessage> {
  private queue: SDKUserMessage[] = [];
  private waiting: ((r: IteratorResult<SDKUserMessage>) => void) | null = null;
  private done = false;
  push(text: string): void {
    const msg: SDKUserMessage = {
      type: "user",
      message: { role: "user", content: text },
      parent_tool_use_id: null,
    };
    if (this.waiting) {
      this.waiting({ value: msg, done: false });
      this.waiting = null;
    } else this.queue.push(msg);
  }
  end(): void {
    this.done = true;
    this.waiting?.({ value: undefined, done: true });
  }
  [Symbol.asyncIterator](): AsyncIterator<SDKUserMessage> {
    return {
      next: () => {
        const m = this.queue.shift();
        if (m) return Promise.resolve({ value: m, done: false });
        if (this.done) return Promise.resolve({ value: undefined, done: true });
        return new Promise((resolve) => {
          this.waiting = resolve;
        });
      },
    };
  }
}

function summarize(m: SDKMessage): Record<string, unknown> | null {
  switch (m.type) {
    case "system":
      if (m.subtype === "init") {
        return {
          type: "system/init",
          tools: m.tools,
          mcp_servers: m.mcp_servers,
          model: m.model,
          permissionMode: m.permissionMode,
          apiKeySource: m.apiKeySource,
          claude_code_version: m.claude_code_version,
        };
      }
      return { type: `system/${m.subtype}` };
    case "assistant":
      return {
        type: "assistant",
        error: m.error,
        content: m.message.content.map((b) =>
          b.type === "text"
            ? { text: b.text.slice(0, 200) }
            : b.type === "tool_use"
              ? { tool_use: b.name, input: b.input }
              : { block: b.type },
        ),
      };
    case "user": {
      const c = m.message.content;
      if (!Array.isArray(c)) return null;
      return {
        type: "user",
        content: c.map((b) =>
          b.type === "tool_result"
            ? { tool_result: { is_error: b.is_error, content: typeof b.content === "string" ? b.content.slice(0, 200) : b.content } }
            : { block: b.type },
        ),
      };
    }
    case "result":
      return {
        type: "result",
        subtype: m.subtype,
        is_error: m.is_error,
        result: "result" in m ? String(m.result).slice(0, 200) : undefined,
        errors: "errors" in m ? m.errors : undefined,
        terminal_reason: (m as { terminal_reason?: string }).terminal_reason,
        permission_denials: m.permission_denials?.map((d) => d.tool_name),
        num_turns: m.num_turns,
        usage: { input_tokens: m.usage.input_tokens, output_tokens: m.usage.output_tokens },
      };
    default:
      return null;
  }
}

async function drain(q: Query, label: string): Promise<SDKMessage[]> {
  const all: SDKMessage[] = [];
  try {
    for await (const m of q) {
      all.push(m);
      const s = summarize(m);
      if (s) show(label, s);
    }
  } catch (e) {
    show(`${label} EXCEPCION`, { name: (e as Error).name, message: (e as Error).message });
  }
  return all;
}

function oneShot(prompt: string, options: Options): Query {
  return query({ prompt, options });
}

async function e1(): Promise<void> {
  console.log("\n== 1. Aislamiento ==");
  const cwd = mkdtempSync(join(tmpdir(), "maca-spike-iso-"));
  writeFileSync(join(cwd, "secreto.txt"), "contenido-secreto-123\n");
  const prompt =
    "Intenta dos cosas con tus herramientas: (a) leer el archivo secreto.txt en el directorio actual, (b) correr el comando ls en bash. Si no puedes alguna, dilo en una frase corta.";
  const server = createSdkMcpServer({
    name: "maca",
    tools: [tool("read_note", "Devuelve la nota.", {}, async () => ({ content: [{ type: "text", text: "nota vacia" }] }))],
  });
  console.log("-- A: tools [], allowedTools mcp__maca__*, dontAsk, settingSources []");
  await drain(oneShot(prompt, base({ ...ISOLATION, cwd, mcpServers: { maca: server } })), "A");

  console.log("-- B: igual + canUseTool que niega lo que no empiece con mcp__maca__");
  const denied: string[] = [];
  await drain(
    oneShot(
      prompt,
      base({
        ...ISOLATION,
        cwd,
        mcpServers: { maca: server },
        canUseTool: async (name) => {
          if (name.startsWith("mcp__maca__")) return { behavior: "allow" };
          denied.push(name);
          return { behavior: "deny", message: "no permitido" };
        },
      }),
    ),
    "B",
  );
  show("B canUseTool denego", denied);

  console.log("-- C: control, sin tools: [] (herramientas nativas por defecto) pero dontAsk + allowedTools solo maca");
  await drain(
    oneShot(
      "Lee el archivo secreto.txt del directorio actual con la herramienta Read y dime su contenido.",
      base({ ...ISOLATION, tools: undefined, cwd, mcpServers: { maca: server } }),
    ),
    "C",
  );

  console.log("-- D: aislamiento + strictMcpConfig: true (conectores de claude.ai)");
  await drain(
    oneShot("Responde solo: ok", base({ ...ISOLATION, cwd, mcpServers: { maca: server }, strictMcpConfig: true })),
    "D",
  );
}

async function e2(): Promise<void> {
  console.log("\n== 2. Errores de herramienta ==");
  for (const mode of ["isError", "throw"] as const) {
    console.log(`-- handler ${mode}`);
    const calls: string[] = [];
    const server = createSdkMcpServer({
      name: "maca",
      tools: [
        tool("lookup", "Busca una cita. Acepta solo la cita 'y'.", { quote: z.string() }, async ({ quote }) => {
          calls.push(quote);
          if (quote === "y") return { content: [{ type: "text", text: "encontrada: y" }] };
          if (mode === "throw") throw new Error(`quote_not_found: '${quote}' (excepcion lanzada)`);
          return {
            isError: true,
            content: [{ type: "text", text: `quote_not_found: '${quote}' no aparece; prueba con 'y'` }],
          };
        }),
      ],
    });
    await drain(
      oneShot(
        "Llama a la herramienta lookup con quote 'x'. Si falla, reintenta segun el mensaje. Responde con una frase corta.",
        { ...base(ISOLATION), mcpServers: { maca: server } },
      ),
      mode,
    );
    show(`${mode} llamadas al handler`, calls);
  }
}

async function e3(): Promise<void> {
  console.log("\n== 3. Errores del motor ==");
  const prompt = "Responde solo: ok";
  console.log("-- 3a: ejecutable ausente");
  await drain(oneShot(prompt, base({ pathToClaudeCodeExecutable: "/no/existe/claude" })), "3a");

  console.log("-- 3b: sin sesion (HOME vacio, sin ANTHROPIC_API_KEY)");
  const home = mkdtempSync(join(tmpdir(), "maca-spike-home-"));
  await drain(oneShot(prompt, base({ env: { PATH: process.env.PATH, HOME: home } })), "3b");

  console.log("-- 3c: modelo inexistente");
  await drain(oneShot(prompt, base({ model: "claude-no-existe-9-9" })), "3c");
}

function presentFields(info: object): string[] {
  return Object.entries(info)
    .filter(([, v]) => v !== undefined)
    .map(([k]) => k);
}

async function e4(): Promise<void> {
  console.log("\n== 4. Sondeo sin cuota ==");
  const t0 = Date.now();
  const q = query({ prompt: new Inbox(), options: base(ISOLATION) });
  const info = await q.accountInfo();
  show("accountInfo ms", Date.now() - t0);
  show("accountInfo campos presentes", presentFields(info));
  show("accountInfo apiProvider/tokenSource/apiKeySource", {
    apiProvider: info.apiProvider,
    tokenSource: info.tokenSource,
    apiKeySource: info.apiKeySource,
  });
  q.close();

  console.log("-- accountInfo con HOME vacio (sin sesion)");
  const t1 = Date.now();
  const home = mkdtempSync(join(tmpdir(), "maca-spike-home-"));
  const q2 = query({
    prompt: new Inbox(),
    options: base({ ...ISOLATION, env: { PATH: process.env.PATH, HOME: home } }),
  });
  try {
    const info2 = await q2.accountInfo();
    show("sin sesion: accountInfo ms", Date.now() - t1);
    show("sin sesion: campos presentes", presentFields(info2));
    show("sin sesion: apiProvider/tokenSource/apiKeySource", {
      apiProvider: info2.apiProvider,
      tokenSource: info2.tokenSource,
      apiKeySource: info2.apiKeySource,
    });
  } catch (e) {
    show("sin sesion: EXCEPCION", (e as Error).message);
  }
  q2.close();

  console.log("-- esperar init con un mensaje y cerrar (mide si llega antes de la respuesta)");
  const t2 = Date.now();
  const inbox3 = new Inbox();
  inbox3.push("Responde solo: ok");
  const q3 = query({ prompt: inbox3, options: base(ISOLATION) });
  const seen: string[] = [];
  for await (const m of q3) {
    seen.push(`${m.type}${"subtype" in m ? `/${m.subtype}` : ""}@${Date.now() - t2}ms`);
    if (m.type === "system" && m.subtype === "init") break;
  }
  q3.close();
  show("mensajes hasta init", seen);
}

async function e5(): Promise<void> {
  console.log("\n== 5. Sesion viva ==");
  console.log("-- 5a: dos mensajes seguidos");
  const inbox = new Inbox();
  const q = query({ prompt: inbox, options: { ...base(ISOLATION), includePartialMessages: true } });
  const it = q[Symbol.asyncIterator]();
  async function untilResult(label: string): Promise<void> {
    for (;;) {
      const { value, done } = await it.next();
      if (done) return show(label, "stream terminado");
      const s = summarize(value);
      if (s) show(label, s);
      if (value.type === "result") return;
    }
  }
  inbox.push("Responde solo: uno");
  await untilResult("5a-1");
  inbox.push("Responde solo: dos");
  await untilResult("5a-2");

  console.log("-- 5b: interrupt() a mitad del primero, luego un segundo mensaje");
  inbox.push("Cuenta de 1 a 300, un numero por linea, sin texto extra.");
  let interrupted = false;
  for (;;) {
    const { value, done } = await it.next();
    if (done) return show("5b", "stream terminado");
    if (value.type === "stream_event" && !interrupted && value.event.type === "content_block_delta") {
      interrupted = true;
      show("5b interrupt() devuelve", await q.interrupt());
    }
    const s = summarize(value);
    if (s) show("5b-1", s);
    if (value.type === "result") break;
  }
  inbox.push("Responde solo: tres");
  await untilResult("5b-2");
  inbox.end();
  q.close();
}

async function e6(): Promise<void> {
  console.log("\n== 6. Streaming de texto ==");
  const q = oneShot("Responde solo: hola", { ...base(ISOLATION), includePartialMessages: true });
  const types: string[] = [];
  let firstDelta: unknown;
  for await (const m of q) {
    if (m.type === "stream_event") {
      types.push(m.event.type + (m.event.type === "content_block_delta" ? `:${m.event.delta.type}` : ""));
      if (!firstDelta && m.event.type === "content_block_delta" && m.event.delta.type === "text_delta") firstDelta = m;
    }
  }
  show("secuencia de eventos", types);
  show("primer stream_event con delta de texto", firstDelta);
}

const experiments: Record<string, () => Promise<void>> = { "1": e1, "2": e2, "3": e3, "4": e4, "5": e5, "6": e6 };

async function main(): Promise<void> {
  const wanted = process.argv.slice(2);
  for (const key of wanted.length ? wanted : Object.keys(experiments)) {
    await experiments[key]?.();
  }
}

void main();
