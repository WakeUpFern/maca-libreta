import { parseCommentsFile, serializeCommentsFile } from "../comments-store";
import { parseDrawingsFile, serializeDrawingsFile } from "../drawings-store";
import { loadInheritedContext, renderInheritedContext } from "../context-files";
import { log, redact } from "../log";
import { newUlid, parseMetaFile } from "../meta-file";
import { AI_EMAIL, type FileChange, type NotesRepo, type Person, RepoError, sha256 } from "../notes-repo";
import { InvalidPathError, metaDirOf, normalizeNotePath } from "../paths";
import { type AppConfig, type ModelRef, NoteSettings } from "../schemas";
import { collectOutputs, consolidateAfterTurn, type TurnDigest } from "./consolidate";
import { type Engine, EngineError, type EngineSpent, type EngineTurnResult } from "./engine";
import type { ToolMode, TurnEvent, TurnInput, TurnStatus } from "./events";
import { actionMessage, systemPrompt } from "./prompts";
import { toolHandlers, type TurnState } from "./tools";

export { type TurnEvent, TurnEventSchema, type TurnInput } from "./events";

const AUTHOR_MAX = 100;
const PROMPT_MAX = 500;

export type TurnResult = { status: TurnStatus; sha: string | null };

export class TurnError extends Error {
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

function describeError(error: unknown): { code: string; message: string } {
  if (error instanceof TurnError || error instanceof RepoError || error instanceof EngineError) {
    return { code: error.code, message: error.message };
  }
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

export async function loadState(repo: NotesRepo, path: string, turnId: string, author: string) {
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

export type LoadedNote = Awaited<ReturnType<typeof loadState>>;

/**
 * Escribe a disco solo lo que cambió en `state` y lo commitea con `author` (§9.3 paso 5).
 * Barrera del invariante: en modo comentar, un cambio en el texto lanza invariant_violation sin escribir nada.
 * `{ sha: null }` si no hubo herramientas con efecto, si `signal` se abortó antes del commit o si git no vio cambios.
 */
export async function commitTurnState(
  repo: NotesRepo,
  args: { path: string; state: TurnState; loaded: LoadedNote; mode: ToolMode; author: Person; message: string; signal?: AbortSignal },
): Promise<{ sha: string | null }> {
  const { path, state, loaded } = args;
  const edited = state.content !== loaded.original.content;
  if (args.mode === "comment" && edited) {
    throw new TurnError("invariant_violation", "un turno en modo comentar cambió el texto de la nota");
  }

  const { tally } = state;
  if (tally.edits + tally.comments + tally.replies + tally.drawings === 0) return { sha: null };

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

  if (args.signal?.aborted) return { sha: null };
  return repo.commitFiles(files, args.author, args.message);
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
  engine: Engine;
  /** Autor de los commits y `turn.start`. */
  modelRef: ModelRef;
  config: AppConfig;
  signal?: AbortSignal;
  emit: (e: TurnEvent) => void;
  /** Solo para pruebas de la barrera de invariante (AC2b): reemplaza el juego de herramientas. */
  toolHandlers?: typeof toolHandlers;
  /** Motor de la consolidación de memoria (§9.7); sin él se usa `engine`. */
  memoryEngine?: Engine;
}): Promise<TurnResult> {
  const { repo, input, modelRef, signal } = opts;
  const produced = collectOutputs();
  let rateWaits = 0;
  const emit = (event: TurnEvent) => {
    if (event.type === "rate.wait") rateWaits++;
    produced.collect(event);
    opts.emit(event);
  };
  const finished: { digest?: TurnDigest } = {};
  const turnId = `t_${newUlid()}`;
  const author = `${modelRef.provider}/${modelRef.model}`.slice(0, AUTHOR_MAX);
  let spent: EngineSpent | null = null;
  let usageSent = false;

  /** Sin respuestas del modelo (solo esperas por límite, o el motor no corrió) no hay uso que reportar. */
  const sendUsage = () => {
    if (usageSent || spent === null || spent.requests === rateWaits) return;
    usageSent = true;
    emit({ type: "usage", turnId, ...spent.usage });
  };
  const end = (status: TurnStatus, sha: string | null = null): TurnResult => {
    sendUsage();
    emit({ type: "turn.end", turnId, status, requests: spent?.requests ?? rateWaits });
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

      let ran: EngineTurnResult;
      try {
        ran = await opts.engine.runTurn({
          turnId,
          notePath: path,
          mode,
          system: systemPrompt(mode, loaded.settings.instructions, renderInheritedContext(inherited)),
          prompt: actionMessage(input, state),
          tools: (opts.toolHandlers ?? toolHandlers)(mode, state, emit),
          maxSteps: opts.config.maxAgentSteps,
          signal,
          emit,
        });
      } catch (error) {
        if (error instanceof EngineError) spent = error.partial ?? null;
        if (signal?.aborted) return end("aborted");
        throw error instanceof EngineError ? error : new TurnError("model_error", errorMessage(error));
      }
      spent = ran;
      if (ran.status === "aborted" || signal?.aborted) return end("aborted");
      sendUsage();

      const edited = state.content !== loaded.original.content;
      const message = commitMessage({ input, path, modelRef, state, edited });
      const { sha } = await commitTurnState(repo, { path, state, loaded, mode, author: { name: author, email: AI_EMAIL }, message, signal });
      if (sha === null) return end(signal?.aborted ? "aborted" : "noop");
      emit({ type: "commit", turnId, sha, message });
      finished.digest = { notePath: path, action: input.action, userText, aiOutputs: produced.outputs() };
      return end("ok", sha);
    } catch (error) {
      if (signal?.aborted) return end("aborted");
      const { code, message } = describeError(error);
      const safe = redact(message);
      log.error("turno de IA falló", { turnId, code, message: safe });
      emit({ type: "error", turnId, code, message: safe });
      return end("error");
    }
  });

  if (finished.digest && opts.config.memory.enabled) {
    await consolidateAfterTurn({
      engine: opts.memoryEngine ?? opts.engine,
      repo,
      digest: finished.digest,
      personaInGit: opts.config.memory.personaInGit,
      turnId,
      emit: opts.emit,
    });
  }
  return result;
}
