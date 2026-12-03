import { APICallError, isStepCount, RetryError, type LanguageModel, type LanguageModelUsage, streamText } from "ai";
import { parseCommentsFile, serializeCommentsFile } from "../comments-store";
import { parseDrawingsFile, serializeDrawingsFile } from "../drawings-store";
import { generationSettings, modelKey } from "../generation";
import { loadInheritedContext, renderInheritedContext } from "../context-files";
import { log, redact } from "../log";
import { newUlid, parseMetaFile } from "../meta-file";
import { AI_EMAIL, type FileChange, type NotesRepo, RepoError, sha256 } from "../notes-repo";
import type { RateWaitSink } from "../rate-limit";
import { InvalidPathError, metaDirOf, normalizeNotePath } from "../paths";
import { type AppConfig, type ModelRef, type ProviderConfig, NoteSettings, type Usage } from "../schemas";
import { collectOutputs, consolidateAfterTurn, type TurnDigest } from "./consolidate";
import type { ToolMode, TurnEvent, TurnInput, TurnStatus } from "./events";
import { actionMessage, systemPrompt } from "./prompts";
import { buildTools, type TurnState, withoutSvg } from "./tools";

export { type TurnEvent, TurnEventSchema, type TurnInput } from "./events";

const AUTHOR_MAX = 100;
const PROMPT_MAX = 500;

export type TurnResult = { status: TurnStatus; sha: string | null };

class TurnError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "TurnError";
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function apiCallErrorOf(error: unknown): APICallError | null {
  if (APICallError.isInstance(error)) return error;
  if (RetryError.isInstance(error) && APICallError.isInstance(error.lastError)) return error.lastError;
  return null;
}

function describeApiError(error: APICallError, provider: ProviderConfig | undefined, name: string): { code: string; message: string } {
  if (error.statusCode === 429) {
    const nvidia =
      provider !== undefined &&
      provider.kind !== "anthropic" &&
      provider.kind !== "claude-code" &&
      /(^|\.)nvidia\.com$/i.test(new URL(provider.baseURL).hostname);
    const hint = nvidia ? " Las cuentas gratis de NVIDIA NIM permiten 40 por minuto." : "";
    return { code: "rate_limited", message: `${name} limitó las peticiones (429). Espera un minuto y vuelve a intentar.${hint}` };
  }
  const short = Array.from(error.message.replace(/\s+/g, " ").trim()).slice(0, 200).join("");
  return { code: "provider_error", message: `${name} respondió ${error.statusCode ?? "con un error"}: ${short}` };
}

function describeError(error: unknown, provider?: ProviderConfig, name = "El proveedor"): { code: string; message: string } {
  if (error instanceof TurnError || error instanceof RepoError) return { code: error.code, message: error.message };
  const api = apiCallErrorOf(error);
  if (api) return describeApiError(api, provider, name);
  if (error instanceof InvalidPathError) return { code: "invalid_path", message: error.message };
  return { code: "internal", message: errorMessage(error) };
}

function plural(count: number, one: string, many: string): string | null {
  if (count === 0) return null;
  return `${count} ${count === 1 ? one : many}`;
}

function promptOf(input: TurnInput, state: TurnState): string | null {
  switch (input.action) {
    case "review":
      return null;
    case "think":
      return input.selection?.text ?? null;
    case "explain":
    case "challenge":
    case "deepen":
    case "draw":
      return input.selection.text;
    case "ask":
      return input.question;
    case "chat":
      return input.message;
    case "reply":
    case "apply": {
      const comment = state.comments.find((entry) => entry.id === input.commentId);
      if (!comment) return null;
      if (input.action === "apply" && comment.suggestion !== undefined) return comment.suggestion;
      return comment.thread.at(-1)?.body ?? null;
    }
    default: {
      const _exhaustive: never = input;
      return _exhaustive;
    }
  }
}

/** Mensaje de commit de §9.2. El resumen sale de las herramientas usadas, no del modelo. */
function commitMessage(opts: { input: TurnInput; path: string; modelRef: ModelRef; state: TurnState; edited: boolean }): string {
  const { tally } = opts.state;
  const summary = [
    plural(tally.edits, "edición", "ediciones"),
    plural(tally.comments, "comentario", "comentarios"),
    plural(tally.replies, "respuesta", "respuestas"),
    plural(tally.drawings, "dibujo", "dibujos"),
  ]
    .filter((part) => part !== null)
    .join(", ");
  const lines = [
    `${opts.edited ? "ai(edit)" : "ai(comment)"}: ${summary}`,
    "",
    `Acción: ${opts.input.action}`,
    `Nota: ${opts.path}`,
    `Modelo: ${opts.modelRef.provider}/${opts.modelRef.model}`,
  ];
  const prompt = promptOf(opts.input, opts.state);
  if (prompt !== null) {
    lines.push(`Prompt: ${Array.from(prompt.replace(/\s+/g, " ").trim()).slice(0, PROMPT_MAX).join("")}`);
  }
  return lines.join("\n");
}

function addTokens(total: number | null, more: number | undefined): number | null {
  if (more === undefined) return total;
  return (total ?? 0) + more;
}

async function loadState(repo: NotesRepo, path: string, turnId: string, author: string) {
  const { content, hash } = await repo.readNote(path);
  const meta = metaDirOf(path);
  const files = {
    settings: `${meta}/settings.json`,
    comments: `${meta}/comments.json`,
    drawings: `${meta}/drawings.json`,
  };
  const [settingsJson, commentsJson, drawingsJson] = await Promise.all([
    repo.readFile(files.settings),
    repo.readFile(files.comments),
    repo.readFile(files.drawings),
  ]);
  const settings = parseMetaFile(NoteSettings, NoteSettings.parse({ version: 1 }), settingsJson, files.settings);
  const state: TurnState = {
    turnId,
    author,
    content,
    comments: parseCommentsFile(commentsJson, files.comments).comments,
    drawings: parseDrawingsFile(drawingsJson, files.drawings).drawings,
    sanitizedSvgs: new Map(),
    layoutRejections: 0,
    tally: { edits: 0, comments: 0, replies: 0, drawings: 0 },
  };
  return { state, settings, hash, files, original: { content, commentsJson, drawingsJson } };
}

function modeFor(input: TurnInput, noteMode: NoteSettings["mode"]): ToolMode {
  if (input.action === "apply") return "apply";
  if (input.action === "chat" && noteMode === "comment") {
    throw new TurnError("mode_mismatch", "chat solo existe en modo escribir");
  }
  return noteMode;
}

/**
 * Corre un turno de IA dentro del mutex del repo (§9.3). Todo pasa en memoria; solo un turno
 * que termina bien y cambió algo escribe a disco, en un único commit con autor de IA.
 * Lanza RepoError turn_in_progress si ya hay un turno; cualquier otro fallo termina en turn.end error.
 * Un turno `ok` sigue, ya fuera del mutex y después de `turn.end`, con la consolidación de memoria (§9.7).
 */
export async function runTurn(opts: {
  repo: NotesRepo;
  input: TurnInput;
  model: LanguageModel;
  modelRef: ModelRef;
  config: AppConfig;
  signal?: AbortSignal;
  emit: (e: TurnEvent) => void;
  /** Solo para pruebas de la barrera de invariante (AC2b): reemplaza el juego de herramientas. */
  buildTools?: typeof buildTools;
  /** Recibe las esperas por límite de peticiones del proveedor; quien creó el modelo llama al listener. */
  waits?: RateWaitSink;
  /** Modelo de la consolidación de memoria (§9.7); sin él se usa `model`. */
  memoryModel?: LanguageModel;
}): Promise<TurnResult> {
  const { repo, input, modelRef, signal } = opts;
  const produced = collectOutputs();
  const emit = (event: TurnEvent) => {
    produced.collect(event);
    opts.emit(event);
  };
  const finished: { digest?: TurnDigest } = {};
  const turnId = `t_${newUlid()}`;
  const author = `${modelRef.provider}/${modelRef.model}`.slice(0, AUTHOR_MAX);
  const usage: Usage = { inputTokens: null, outputTokens: null, totalTokens: null };
  let steps = 0;
  let usageSent = false;
  let rateRetries = 0;
  const provider = opts.config.providers.find((entry) => entry.id === modelRef.provider);
  if (opts.waits) {
    opts.waits.listener = (ms) => {
      rateRetries++;
      emit({ type: "rate.wait", turnId, seconds: Math.ceil(ms / 1000) });
    };
  }

  const sendUsage = () => {
    if (usageSent || steps === 0) return;
    usageSent = true;
    emit({ type: "usage", turnId, ...usage });
  };
  const end = (status: TurnStatus, sha: string | null = null): TurnResult => {
    sendUsage();
    emit({ type: "turn.end", turnId, status, requests: steps + rateRetries });
    return { status, sha };
  };

  const result = await repo.withLock(async (): Promise<TurnResult> => {
    try {
      await repo.flushUserChanges();
      const path = normalizeNotePath(input.path);
      const loaded = await loadState(repo, path, turnId, author);
      const { state } = loaded;
      const mode = modeFor(input, loaded.settings.mode);
      if ((input.action === "reply" || input.action === "apply") && !state.comments.some((c) => c.id === input.commentId)) {
        throw new TurnError("comment_not_found", `no hay un comentario ${input.commentId} en ${path}`);
      }
      const userText = promptOf(input, state) ?? "";

      const inherited = await loadInheritedContext(path, async (rel) => {
        try {
          return await repo.readVaultFile(rel);
        } catch (error) {
          if (error instanceof InvalidPathError) return null;
          throw error;
        }
      });

      emit({ type: "turn.start", turnId, action: input.action, model: modelRef, mode });
      if (inherited.sources.length > 0) {
        emit({
          type: "context.loaded",
          turnId,
          sources: inherited.sources.map(({ kind, path: source, truncated }) => ({ kind, path: source, truncated })),
          totalBytes: inherited.totalBytes,
        });
      }

      const generation = provider ? generationSettings(provider, opts.config.generation[modelKey(modelRef)]) : {};

      const result = streamText({
        ...generation,
        model: opts.model,
        instructions: systemPrompt(mode, loaded.settings.instructions, renderInheritedContext(inherited)),
        prompt: actionMessage(input, state),
        tools: (opts.buildTools ?? buildTools)(mode, state, emit),
        stopWhen: isStepCount(opts.config.maxAgentSteps),
        toolCallConcurrency: 1,
        abortSignal: signal,
        maxRetries: 0,
      });

      const invalidCalls = new Set<string>();
      try {
        for await (const part of result.stream) {
          switch (part.type) {
            case "text-delta":
              emit({ type: "text.delta", turnId, text: part.text });
              break;
            case "reasoning-delta":
              emit({ type: "reasoning.delta", turnId, text: part.text });
              break;
            case "tool-call":
              if (part.invalid) {
                invalidCalls.add(part.toolCallId);
                emit({ type: "tool.call", turnId, callId: part.toolCallId, name: part.toolName, input: withoutSvg(part.input) });
              }
              break;
            case "tool-error":
              if (invalidCalls.has(part.toolCallId)) {
                emit({
                  type: "tool.result",
                  turnId,
                  callId: part.toolCallId,
                  name: part.toolName,
                  ok: false,
                  error: errorMessage(part.error),
                });
              }
              break;
            case "finish-step":
              steps++;
              accumulate(usage, part.usage);
              break;
            case "error":
              throw part.error;
          }
        }
      } catch (error) {
        if (signal?.aborted) return end("aborted");
        if (apiCallErrorOf(error)) throw error;
        throw new TurnError("model_error", errorMessage(error));
      }
      if (signal?.aborted) return end("aborted");
      sendUsage();

      const edited = state.content !== loaded.original.content;
      if (mode === "comment" && edited) {
        throw new TurnError("invariant_violation", "un turno en modo comentar cambió el texto de la nota");
      }

      const { tally } = state;
      if (tally.edits + tally.comments + tally.replies + tally.drawings === 0) return end("noop");

      const files: FileChange[] = [];
      if (edited) {
        if (sha256((await repo.readNote(path)).content) !== loaded.hash) {
          throw new TurnError("hash_mismatch", `la nota cambió en disco durante el turno: ${path}`);
        }
        files.push({ path, content: state.content });
      }
      const comments = serializeCommentsFile({ version: 1, comments: state.comments });
      if (comments !== (loaded.original.commentsJson ?? serializeCommentsFile({ version: 1, comments: [] }))) {
        files.push({ path: loaded.files.comments, content: comments });
      }
      const drawings = serializeDrawingsFile({ version: 1, drawings: state.drawings });
      if (drawings !== (loaded.original.drawingsJson ?? serializeDrawingsFile({ version: 1, drawings: [] }))) {
        files.push({ path: loaded.files.drawings, content: drawings });
      }
      for (const [id, svg] of state.sanitizedSvgs) {
        files.push({ path: `${metaDirOf(path)}/drawings/${id}.svg`, content: svg });
      }

      if (signal?.aborted) return end("aborted");
      const message = commitMessage({ input, path, modelRef, state, edited });
      const { sha } = await repo.commitFiles(files, { name: author, email: AI_EMAIL }, message);
      if (sha === null) return end("noop");
      emit({ type: "commit", turnId, sha, message });
      finished.digest = { notePath: path, action: input.action, userText, aiOutputs: produced.outputs() };
      return end("ok", sha);
    } catch (error) {
      if (signal?.aborted) return end("aborted");
      const { code, message } = describeError(error, provider, modelRef.provider);
      const safe = redact(message);
      log.error("turno de IA falló", { turnId, code, message: safe });
      emit({ type: "error", turnId, code, message: safe });
      return end("error");
    }
  });

  if (finished.digest && opts.config.memory.enabled) {
    if (opts.waits) opts.waits.listener = undefined;
    await consolidateAfterTurn({
      model: opts.memoryModel ?? opts.model,
      repo,
      digest: finished.digest,
      personaInGit: opts.config.memory.personaInGit,
      turnId,
      emit: opts.emit,
    });
  }
  return result;
}

function accumulate(total: Usage, step: LanguageModelUsage): void {
  total.inputTokens = addTokens(total.inputTokens, step.inputTokens);
  total.outputTokens = addTokens(total.outputTokens, step.outputTokens);
  total.totalTokens = addTokens(total.totalTokens, step.totalTokens);
}
