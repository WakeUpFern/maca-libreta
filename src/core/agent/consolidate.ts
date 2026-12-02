import { generateText, type LanguageModel, Output } from "ai";
import { z } from "zod";
import { memoryPathOf, PERSONA_PATH } from "../context-files";
import { log, redact } from "../log";
import { applyMemoryOps, type MemoryKind, MemoryOp } from "../memory-file";
import { AI_EMAIL, type FileChange, type NotesRepo, type Person } from "../notes-repo";
import { cargarComportamiento } from "./comportamiento";
import type { TurnEvent } from "./events";

export type TurnDigest = {
  notePath: string;
  action: string;
  userText: string;
  aiOutputs: string[];
  outcome?: "accepted" | "dismissed" | "replied";
};

export type ConsolidationResult = { sha: string | null; applied: number; rejected: number };

export const MEMORY_COMMIT_SUBJECT = "maca: memoria";
export const MEMORY_AUTHOR: Person = { name: "maca", email: AI_EMAIL };
const GITIGNORE = ".gitignore";
const PERSONA_TITLE = "Persona";
const OPS_MAX = 5;
const NOTE_MAX = 8000;
const OUTPUT_MAX = 2000;

const ConsolidationOps = z.object({
  memory: z.array(MemoryOp).max(OPS_MAX),
  persona: z.array(MemoryOp).max(OPS_MAX),
});
type ConsolidationOps = z.infer<typeof ConsolidationOps>;

function clip(text: string, max: number): string {
  const chars = Array.from(text);
  return chars.length <= max ? text : `${chars.slice(0, max).join("")}…`;
}

function memoryTitle(notePath: string): string {
  const folder = notePath.split("/").slice(0, -1).join("/");
  return folder === "" ? "Memoria" : `Memoria de ${folder}`;
}

function promptFor(digest: TurnDigest, note: string, memory: string | null, persona: string | null): string {
  const outputs = digest.aiOutputs.map((output) => `<salida>\n${clip(output, OUTPUT_MAX)}\n</salida>`).join("\n");
  return [
    `<nota ruta="${digest.notePath}">\n${clip(note, NOTE_MAX)}\n</nota>`,
    `<memoria ruta="${memoryPathOf(digest.notePath)}">\n${memory ?? "(vacía)"}\n</memoria>`,
    `<persona>\n${persona ?? "(vacía)"}\n</persona>`,
    `<turno accion="${digest.action}">`,
    `<pedido>\n${clip(digest.userText, OUTPUT_MAX)}\n</pedido>`,
    outputs,
    "</turno>",
  ].join("\n");
}

function withPersonaIgnored(gitignore: string | null, ignored: boolean): string | null {
  const lines = (gitignore ?? "").split("\n");
  const listed = (line: string) => line.trim() === PERSONA_PATH || line.trim() === `/${PERSONA_PATH}`;
  if (ignored) {
    if (lines.some(listed)) return gitignore;
    const base = gitignore ?? "";
    return `${base}${base === "" || base.endsWith("\n") ? "" : "\n"}${PERSONA_PATH}\n`;
  }
  if (gitignore === null || !lines.some(listed)) return gitignore;
  return lines.filter((line) => !listed(line)).join("\n");
}

function summary(kind: MemoryKind, ops: MemoryOp[], rejected: MemoryOp[]): string | null {
  const accepted = ops.filter((op) => !rejected.includes(op));
  const count = (type: MemoryOp["op"], one: string, many: string) => {
    const n = accepted.filter((op) => op.op === type).length;
    return n === 0 ? null : `${n} ${n === 1 ? one : many}`;
  };
  const parts = [count("add", "nueva", "nuevas"), count("update", "actualizada", "actualizadas"), count("delete", "borrada", "borradas")];
  const text = parts.filter((part) => part !== null).join(", ");
  if (text === "") return null;
  return `${kind === "memory" ? "Memoria" : "Persona"}: ${text}`;
}

const queues = new WeakMap<NotesRepo, Promise<unknown>>();

/** Serializa por repo la lectura, aplicación y commit de la memoria para no perder actualizaciones entre consolidaciones. */
function serialized<T>(repo: NotesRepo, fn: () => Promise<T>): Promise<T> {
  const next = (queues.get(repo) ?? Promise.resolve()).then(fn);
  queues.set(
    repo,
    next.catch(() => undefined),
  );
  return next;
}

async function applyOps(args: {
  repo: NotesRepo;
  digest: TurnDigest;
  ops: ConsolidationOps;
  personaInGit: boolean;
}): Promise<ConsolidationResult> {
  const { repo, digest, ops, personaInGit } = args;
  const memoryPath = memoryPathOf(digest.notePath);
  const memory = applyMemoryOps((await repo.readVaultFile(memoryPath)) ?? "", "memory", ops.memory, memoryTitle(digest.notePath));
  const persona = applyMemoryOps((await repo.readVaultFile(PERSONA_PATH)) ?? "", "persona", ops.persona, PERSONA_TITLE);
  const applied = memory.applied + persona.applied;
  const rejected = memory.rejected.length + persona.rejected.length;
  if (rejected > 0) {
    log.info("consolidación: operaciones rechazadas", {
      notePath: digest.notePath,
      reasons: [...memory.rejected, ...persona.rejected].map((entry) => entry.reason),
    });
  }
  if (applied === 0) return { sha: null, applied, rejected };

  const files: FileChange[] = [];
  if (memory.applied > 0) files.push({ path: memoryPath, content: memory.md });
  if (persona.applied > 0) {
    const gitignore = await repo.readVaultFile(GITIGNORE);
    const nextIgnore = withPersonaIgnored(gitignore, !personaInGit);
    if (nextIgnore !== null && nextIgnore !== gitignore) files.push({ path: GITIGNORE, content: nextIgnore });
    if (personaInGit) files.push({ path: PERSONA_PATH, content: persona.md });
    else await repo.writeUntracked([{ path: PERSONA_PATH, content: persona.md }]);
  }

  const body = [
    `Nota: ${digest.notePath}`,
    summary("memory", ops.memory, memory.rejected.map((entry) => entry.op)),
    personaInGit ? summary("persona", ops.persona, persona.rejected.map((entry) => entry.op)) : null,
  ].filter((line) => line !== null);
  const { sha } = await repo.commitFiles(files, MEMORY_AUTHOR, [MEMORY_COMMIT_SUBJECT, "", ...body].join("\n"));
  return { sha, applied, rejected };
}

/**
 * Decide con una sola llamada al modelo qué aprender del turno y lo escribe en la memoria de la carpeta
 * y en la persona, en un commit propio `maca: memoria` (§9.7). Nunca toca notas ni AGENTS.md.
 */
export async function consolidateMemory(args: {
  model: LanguageModel;
  repo: NotesRepo;
  digest: TurnDigest;
  signal?: AbortSignal;
  /** false: la persona se escribe sin commitear y queda en el .gitignore del vault. */
  personaInGit?: boolean;
}): Promise<ConsolidationResult> {
  const { model, repo, digest, signal } = args;
  const [note, memory, persona] = await Promise.all([
    repo.readNote(digest.notePath),
    repo.readVaultFile(memoryPathOf(digest.notePath)),
    repo.readVaultFile(PERSONA_PATH),
  ]);
  const { output: ops } = await generateText({
    model,
    output: Output.object({ schema: ConsolidationOps }),
    instructions: cargarComportamiento().consolidar,
    prompt: promptFor(digest, note.content, memory, persona),
    abortSignal: signal,
    maxRetries: 0,
  });
  if (ops.memory.length + ops.persona.length === 0) return { sha: null, applied: 0, rejected: 0 };
  return serialized(repo, () => applyOps({ repo, digest, ops, personaInGit: args.personaInGit ?? true }));
}

/** Lo que la IA produjo en el turno, armado a partir de sus eventos. */
export function collectOutputs(): { collect: (event: TurnEvent) => void; outputs: () => string[] } {
  let text = "";
  const outputs: string[] = [];
  return {
    collect(event) {
      switch (event.type) {
        case "text.delta":
          text += event.text;
          break;
        case "comment.created": {
          const body = event.comment.thread[0]?.body ?? "";
          const suggestion = event.comment.suggestion;
          outputs.push(suggestion === undefined ? body : `${body}\nSugerencia: ${suggestion}`);
          break;
        }
        case "comment.replied":
          outputs.push(event.message.body);
          break;
        case "drawing.start":
          outputs.push(`Dibujo: ${event.title}`);
          break;
        case "commit":
          outputs.push(`Commit: ${event.message.split("\n")[0] ?? ""}`);
          break;
      }
    },
    outputs: () => (text.trim() === "" ? [...outputs] : [text.trim(), ...outputs]),
  };
}

/** Corre la consolidación después de un turno; un fallo se registra y no se propaga. */
export async function consolidateAfterTurn(args: {
  model: LanguageModel;
  repo: NotesRepo;
  digest: TurnDigest;
  personaInGit: boolean;
  turnId: string;
  emit: (event: TurnEvent) => void;
}): Promise<void> {
  try {
    const { sha, applied } = await consolidateMemory(args);
    if (sha !== null) args.emit({ type: "memory.updated", turnId: args.turnId, sha, applied });
  } catch (error) {
    log.error("consolidación de memoria falló", {
      turnId: args.turnId,
      message: redact(error instanceof Error ? error.message : String(error)),
    });
  }
}
