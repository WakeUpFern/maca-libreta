import { createHash } from "node:crypto";
import { mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  createSdkMcpServer,
  type Options,
  type Query,
  query as sdkQuery,
  type SDKAssistantMessageError,
  type SdkMcpToolDefinition,
  type SDKMessage,
  type SDKResultMessage,
  type SDKUserMessage,
  tool,
} from "@anthropic-ai/claude-agent-sdk";
import { z } from "zod";
import { type Engine, EngineError, type EngineErrorCode, type EngineSpent, type EngineTurn, type EngineTurnResult } from "../../core/agent/engine";
import { type ToolName, ToolFailure, toolCatalog, withoutContent } from "../../core/agent/tools";
import { log } from "../../core/log";
import type { ProviderConfig, Usage } from "../../core/schemas";

type ClaudeCodeProvider = Extract<ProviderConfig, { kind: "claude-code" }>;
type ToolResult = Awaited<ReturnType<SdkMcpToolDefinition["handler"]>>;

const SERVER_NAME = "maca";
const TOOL_PREFIX = `mcp__${SERVER_NAME}__`;
/** Lo que termina un turno interrumpido con `interrupt()` (041 §5). No es un fallo. */
const INTERRUPTED: ReadonlySet<string> = new Set(["aborted_streaming", "aborted_tools"]);

/** Código estable de `assistant.error` (041 §3) → código del motor. */
const ERROR_CODES: Record<SDKAssistantMessageError, EngineErrorCode> = {
  authentication_failed: "engine_unavailable",
  oauth_org_not_allowed: "engine_unavailable",
  account_on_hold: "engine_unavailable",
  verification_required: "engine_unavailable",
  cloud_credential_error: "engine_unavailable",
  rate_limit: "rate_limited",
  billing_error: "rate_limited",
  model_not_found: "model_unsupported",
  overloaded: "provider_error",
  server_error: "provider_error",
  invalid_request: "provider_error",
  unknown: "provider_error",
  max_output_tokens: "provider_error",
};

const UNAVAILABLE = "Claude Code no está disponible. Instálalo y corre `claude` una vez para iniciar sesión.";

function messageFor(code: EngineErrorCode, model: string): string {
  switch (code) {
    case "engine_unavailable":
      return UNAVAILABLE;
    case "rate_limited":
      return "Claude Code alcanzó tu límite de uso. Espera o cambia de modelo en Ajustes.";
    case "model_unsupported":
      return `Claude Code no reconoce el modelo ${model} o tu cuenta no tiene acceso a él.`;
    case "provider_error":
    case "model_error":
      return "Claude Code respondió con un error. Vuelve a intentar.";
    default: {
      const _exhaustive: never = code;
      return _exhaustive;
    }
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Un mensaje de usuario por turno. El SDK lo itera mientras la sesión viva. */
class Inbox implements AsyncIterable<SDKUserMessage> {
  private readonly queue: SDKUserMessage[] = [];
  private waiting: ((result: IteratorResult<SDKUserMessage>) => void) | null = null;
  private ended = false;

  push(text: string): void {
    const message: SDKUserMessage = { type: "user", message: { role: "user", content: text }, parent_tool_use_id: null };
    if (this.waiting) {
      this.waiting({ value: message, done: false });
      this.waiting = null;
    } else {
      this.queue.push(message);
    }
  }

  end(): void {
    this.ended = true;
    this.waiting?.({ value: undefined, done: true });
    this.waiting = null;
  }

  [Symbol.asyncIterator](): AsyncIterator<SDKUserMessage> {
    return {
      next: () => {
        const message = this.queue.shift();
        if (message) return Promise.resolve({ value: message, done: false });
        if (this.ended) return Promise.resolve({ value: undefined, done: true });
        return new Promise((resolve) => {
          this.waiting = resolve;
        });
      },
    };
  }
}

type ActiveTurn = {
  readonly turn: EngineTurn;
  calls: number;
  /** Se pidió `interrupt()`: por `signal` o por el límite de pasos. */
  stopping: boolean;
};

/** Lo que las herramientas MCP de una sesión leen: el turno en curso y si `init` ya pasó la verificación. */
type Slot = { active: ActiveTurn | null; verified: boolean; stop: () => void };

type Session = {
  readonly notePath: string;
  readonly systemHash: string;
  readonly inbox: Inbox;
  readonly query: Query;
  readonly slot: Slot;
  lastUsed: number;
  timer: ReturnType<typeof setTimeout> | null;
};

/** Lo observado en los mensajes de un turno antes de su `result`. */
type Reading = { responses: Set<string>; apiError: SDKAssistantMessageError | null };

class IsolationBroken extends Error {
  constructor(readonly foreign: string[]) {
    super("aislamiento roto");
    this.name = "IsolationBroken";
  }
}

function sha256(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

function failure(text: string): ToolResult {
  return { isError: true, content: [{ type: "text", text }] };
}

function noUsage(): Usage {
  return { inputTokens: null, outputTokens: null, totalTokens: null };
}

/** Lee un mensaje del SDK: verifica `init`, cuenta respuestas, guarda `assistant.error` y emite el texto. */
function read(message: SDKMessage, reading: Reading, onText?: (text: string) => void): void {
  switch (message.type) {
    case "system":
      if (message.subtype === "init") {
        const foreign = message.tools.filter((name) => !name.startsWith(TOOL_PREFIX));
        if (foreign.length > 0) throw new IsolationBroken(foreign);
      }
      return;
    case "assistant":
      if (message.parent_tool_use_id !== null) return;
      if (message.error !== undefined) reading.apiError = message.error;
      else reading.responses.add(message.message.id);
      return;
    case "stream_event":
      if (message.parent_tool_use_id !== null || onText === undefined) return;
      if (message.event.type === "content_block_delta" && message.event.delta.type === "text_delta") {
        onText(message.event.delta.text);
      }
      return;
    default:
      return;
  }
}

/** Consume mensajes hasta el siguiente `result`. */
async function untilResult(query: Query, onMessage: (message: SDKMessage) => void): Promise<SDKResultMessage> {
  for (;;) {
    const next = await query.next();
    if (next.done) throw new Error("la sesión de Claude Code terminó sin resultado");
    if (next.value.type === "result") return next.value;
    onMessage(next.value);
  }
}

function usageOf(result: SDKResultMessage): Usage {
  const { input_tokens: inputTokens, output_tokens: outputTokens } = result.usage;
  return { inputTokens, outputTokens, totalTokens: inputTokens + outputTokens };
}

function jsonOf(text: string): unknown {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/.exec(text);
  return JSON.parse((fenced?.[1] ?? text).trim());
}

/** `.env.example` trae `ANTHROPIC_API_KEY=` vacía y Next.js la carga como cadena vacía: se quita para que Claude Code use la sesión del usuario. */
export function engineEnv(env: Record<string, string | undefined> = process.env): Record<string, string | undefined> {
  const { ANTHROPIC_API_KEY: key, ...rest } = env;
  return key === undefined || key.trim() === "" ? rest : { ...rest, ANTHROPIC_API_KEY: key };
}

const STATUS_TTL_MS = 60_000;

type StatusDeps = { query?: typeof sdkQuery; now?: () => number };
type StatusEntry = { at: number; available: Promise<boolean> };

/** Caché por función `query`: el proceso usa una sola; las pruebas, una por doble. */
const statusCache = new WeakMap<typeof sdkQuery, StatusEntry>();

/** Entrada en streaming que no emite nada: el modelo nunca recibe un mensaje (041 §4). */
async function* silence(signal: AbortSignal): AsyncGenerator<SDKUserMessage, void> {
  await new Promise<void>((resolve) => signal.addEventListener("abort", () => resolve(), { once: true }));
}

async function probeStatus(query: typeof sdkQuery): Promise<boolean> {
  const stop = new AbortController();
  let session: Query | undefined;
  try {
    session = query({ prompt: silence(stop.signal), options: { tools: [], settingSources: [], strictMcpConfig: true, persistSession: false, env: engineEnv() } });
    const info = await session.accountInfo();
    return info.tokenSource !== "none" || (info.apiKeySource !== undefined && info.apiKeySource !== "none");
  } catch {
    return false;
  } finally {
    stop.abort();
    try {
      session?.close();
    } catch {
      // un binario ausente deja la sesión sin proceso que cerrar
    }
  }
}

/**
 * ¿Hay sesión de Claude Code utilizable? (§12.7.5). Usa `accountInfo()`, que no llama al modelo.
 * Solo devuelve un booleano: `email`, `organization` y `subscriptionType` no salen de aquí. Caché de 60 s.
 */
export async function claudeCodeStatus(deps?: StatusDeps): Promise<{ available: boolean }> {
  const query = deps?.query ?? sdkQuery;
  const at = (deps?.now ?? Date.now)();
  const cached = statusCache.get(query);
  if (cached && at - cached.at < STATUS_TTL_MS) return { available: await cached.available };
  const entry: StatusEntry = { at, available: probeStatus(query) };
  statusCache.set(query, entry);
  return { available: await entry.available };
}

/**
 * Motor sobre el Claude Agent SDK (§12.7.4): una sesión viva por nota, sin herramientas nativas de Claude Code.
 * Las herramientas de Maca llegan por un servidor MCP en proceso que llama a los `ToolHandlers` del turno en curso.
 */
export function claudeCodeEngine(
  provider: ClaudeCodeProvider,
  model: string,
  deps?: { query?: typeof sdkQuery; now?: () => number; tmpDir?: string },
): Engine {
  const query = deps?.query ?? sdkQuery;
  const now = deps?.now ?? Date.now;
  const root = join(deps?.tmpDir ?? tmpdir(), "maca-claude");
  const idleMs = provider.sessionIdleMinutes * 60_000;
  const sessions = new Map<string, Session>();

  /** Las opciones que aíslan a Claude Code de todo lo que no es Maca (041 §1). */
  function isolated(system: string, cwd: string): Options {
    return {
      model,
      effort: provider.effort,
      systemPrompt: system,
      tools: [],
      allowedTools: [`${TOOL_PREFIX}*`],
      permissionMode: "dontAsk",
      settingSources: [],
      strictMcpConfig: true,
      persistSession: false,
      cwd,
      env: engineEnv(),
    };
  }

  function engineError(code: EngineErrorCode, partial?: EngineSpent): EngineError {
    return new EngineError(code, messageFor(code, model), partial);
  }

  /** Traduce cualquier fallo de una consulta a EngineError y registra el texto original, redactado por el logger. */
  function classify(error: unknown, reading: Reading, partial?: EngineSpent): EngineError {
    if (error instanceof EngineError) return error;
    if (error instanceof IsolationBroken) {
      log.error("claude-code: aislamiento roto", { foreign: error.foreign });
      return new EngineError("engine_unavailable", "Claude Code no está disponible: aislamiento roto (la sesión trae herramientas ajenas a Maca).", partial);
    }
    const code: EngineErrorCode =
      reading.apiError !== null ? ERROR_CODES[reading.apiError] : error instanceof ReferenceError ? "engine_unavailable" : "provider_error";
    log.error("claude-code falló", { code, apiError: reading.apiError, message: errorMessage(error) });
    return engineError(code, partial);
  }

  /** Un `result` que no es éxito ni interrupción → EngineError; si no, null. */
  function resultError(result: SDKResultMessage, reading: Reading, partial?: EngineSpent): EngineError | null {
    if (reading.apiError !== null) {
      return classify(new Error(result.subtype === "success" ? result.result : result.errors.join("; ")), reading, partial);
    }
    if (INTERRUPTED.has(result.terminal_reason ?? "")) return null;
    if (result.is_error || result.subtype !== "success") {
      const detail = result.subtype === "success" ? result.result : result.errors.join("; ");
      return classify(new Error(`${result.subtype} ${result.terminal_reason ?? ""}: ${detail}`), reading, partial);
    }
    return null;
  }

  function closeSession(session: Session): void {
    if (sessions.get(session.notePath) === session) sessions.delete(session.notePath);
    if (session.timer) clearTimeout(session.timer);
    session.timer = null;
    session.slot.active = null;
    session.inbox.end();
    try {
      session.query.close();
    } catch (error) {
      log.error("claude-code: no se pudo cerrar la sesión", { message: errorMessage(error) });
    }
  }

  function sweep(): void {
    const at = now();
    for (const session of [...sessions.values()]) {
      if (session.slot.active === null && at - session.lastUsed >= idleMs) closeSession(session);
    }
  }

  function scheduleIdle(session: Session): void {
    if (session.timer) clearTimeout(session.timer);
    session.timer = setTimeout(sweep, idleMs);
    session.timer.unref();
  }

  function evictLeastUsed(): void {
    const idle = [...sessions.values()].filter((session) => session.slot.active === null);
    const oldest = idle.reduce<Session | null>((min, session) => (min === null || session.lastUsed < min.lastUsed ? session : min), null);
    if (oldest) closeSession(oldest);
  }

  function callTool(slot: Slot, name: ToolName, args: unknown): ToolResult {
    const active = slot.active;
    if (active === null || !slot.verified) return failure(`tool_not_allowed: ${name} no está disponible fuera de un turno`);
    const { turn } = active;
    active.calls++;
    const callId = `${turn.turnId}_c${active.calls}`;
    const refuse = (text: string): ToolResult => {
      turn.emit({ type: "tool.call", turnId: turn.turnId, callId, name, input: withoutContent(args) });
      turn.emit({ type: "tool.result", turnId: turn.turnId, callId, name, ok: false, error: text });
      return failure(text);
    };
    const handler = turn.tools.find((candidate) => candidate.name === name);
    if (!handler) return refuse(`tool_not_allowed: ${name} no está permitida en el modo ${turn.mode}`);
    if (active.calls > turn.maxSteps) {
      active.stopping = true;
      slot.stop();
      return refuse("step_limit: límite de pasos alcanzado");
    }
    try {
      const output = handler.run(args, callId);
      return { content: [{ type: "text", text: JSON.stringify(output ?? null) }] };
    } catch (error) {
      if (error instanceof ToolFailure) return failure(error.message);
      log.error("claude-code: herramienta falló", { name, message: errorMessage(error) });
      return failure("tool_error: la herramienta falló; prueba otra cosa");
    }
  }

  async function openSession(turn: EngineTurn): Promise<Session> {
    if (sessions.size >= provider.maxSessions) evictLeastUsed();
    const cwd = join(root, sha256(turn.notePath).slice(0, 16));
    await rm(cwd, { recursive: true, force: true });
    await mkdir(cwd, { recursive: true });
    const inbox = new Inbox();
    const slot: Slot = { active: null, verified: false, stop: () => undefined };
    const server = createSdkMcpServer({
      name: SERVER_NAME,
      tools: toolCatalog().map((entry) =>
        tool(entry.name, entry.description, entry.schema.shape, async (args) => callTool(slot, entry.name, args)),
      ),
    });
    const session: Session = {
      notePath: turn.notePath,
      systemHash: sha256(turn.system),
      inbox,
      query: query({
        prompt: inbox,
        options: { ...isolated(turn.system, cwd), mcpServers: { [SERVER_NAME]: server }, includePartialMessages: true },
      }),
      slot,
      lastUsed: now(),
      timer: null,
    };
    slot.stop = () => {
      session.query.interrupt().catch((error: unknown) => {
        log.error("claude-code: interrupt falló", { message: errorMessage(error) });
      });
    };
    sessions.set(turn.notePath, session);
    return session;
  }

  async function sessionFor(turn: EngineTurn): Promise<Session> {
    sweep();
    const current = sessions.get(turn.notePath);
    if (current && current.systemHash === sha256(turn.system)) return current;
    if (current) closeSession(current);
    return openSession(turn);
  }

  return {
    kind: "claude-code",

    async runTurn(turn) {
      const { signal } = turn;
      if (signal?.aborted) return { status: "aborted", usage: noUsage(), requests: 0 };
      const session = await sessionFor(turn);
      const active: ActiveTurn = { turn, calls: 0, stopping: false };
      const reading: Reading = { responses: new Set(), apiError: null };
      const spent = (usage: Usage = noUsage()): EngineSpent | undefined =>
        reading.responses.size > 0 ? { usage, requests: reading.responses.size } : undefined;
      const onAbort = () => {
        active.stopping = true;
        session.slot.stop();
      };
      session.slot.active = active;
      signal?.addEventListener("abort", onAbort, { once: true });
      try {
        session.inbox.push(turn.prompt);
        const result = await untilResult(session.query, (message) => {
          read(message, reading, (text) => turn.emit({ type: "text.delta", turnId: turn.turnId, text }));
          if (message.type === "system" && message.subtype === "init") session.slot.verified = true;
        });
        const usage = usageOf(result);
        const failed = resultError(result, reading, spent(usage));
        if (failed) throw failed;
        const status: EngineTurnResult["status"] = signal?.aborted ? "aborted" : "ok";
        return { status, usage, requests: reading.responses.size };
      } catch (error) {
        closeSession(session);
        throw classify(error, reading, spent());
      } finally {
        signal?.removeEventListener("abort", onAbort);
        session.slot.active = null;
        session.lastUsed = now();
        if (sessions.get(session.notePath) === session) scheduleIdle(session);
      }
    },

    async complete({ system, prompt, schema, signal }) {
      const cwd = join(root, "complete");
      await mkdir(cwd, { recursive: true });
      const shape = JSON.stringify(z.toJSONSchema(schema, { unrepresentable: "any" }));
      const instructions = `${prompt}\n\nResponde solo con un objeto JSON, sin texto alrededor, que cumpla este JSON Schema:\n${shape}`;

      const ask = async (text: string): Promise<string> => {
        const abortController = new AbortController();
        const onAbort = () => abortController.abort();
        signal?.addEventListener("abort", onAbort, { once: true });
        const reading: Reading = { responses: new Set(), apiError: null };
        const single = query({ prompt: text, options: { ...isolated(system, cwd), mcpServers: {}, abortController } });
        try {
          const result = await untilResult(single, (message) => read(message, reading));
          const failed = resultError(result, reading);
          if (failed) throw failed;
          if (result.subtype !== "success") throw engineError("provider_error");
          return result.result;
        } catch (error) {
          throw classify(error, reading);
        } finally {
          signal?.removeEventListener("abort", onAbort);
          single.close();
        }
      };

      const attempt = (text: string) => {
        try {
          return schema.safeParse(jsonOf(text));
        } catch (error) {
          return { success: false as const, error: new Error(`no es JSON: ${errorMessage(error)}`) };
        }
      };

      let parsed = attempt(await ask(instructions));
      if (!parsed.success) {
        parsed = attempt(await ask(`${instructions}\n\nTu respuesta anterior no sirvió (${errorMessage(parsed.error)}). Corrígela.`));
      }
      if (!parsed.success) {
        log.error("claude-code: complete sin JSON válido", { message: errorMessage(parsed.error) });
        throw new EngineError("provider_error", "Claude Code no devolvió una respuesta con el formato pedido.");
      }
      return parsed.data;
    },

    async close() {
      for (const session of [...sessions.values()]) closeSession(session);
    },
  };
}
