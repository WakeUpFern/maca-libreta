import type { z } from "zod";
import { newUlid } from "../meta-file";
import { AI_EMAIL, type NotesRepo, type Person, RepoError } from "../notes-repo";
import { normalizeNotePath } from "../paths";
import type { toolSchemas } from "../schemas";
import { ToolFailure, toolHandlers } from "./tools";
import { commitTurnState, loadState, TurnError } from "./turn";

type ExternalTool = "comment" | "reply_comment" | "replace" | "insert_after" | "insert_before" | "delete";

/** Una herramienta de §7 que un agente externo aplica sobre una nota (§17.2). */
export type ExternalOp = { [K in ExternalTool]: { tool: K; input: z.infer<(typeof toolSchemas)[K]> } }[ExternalTool];

export type ExternalResult =
  | { ok: true; sha: string; output: unknown }
  | { ok: false; code: string; message: string };

function agentPerson(agent: string): Person {
  return { name: agent, email: AI_EMAIL };
}

/**
 * Un turno sin modelo (§17.2): espera el mutex del repo, vacía los cambios del usuario, aplica `op`
 * sobre la copia en memoria con las herramientas del modo de la nota y commitea con el agente como autor.
 * Una falla de la herramienta no escribe nada.
 */
export async function applyExternal(args: { repo: NotesRepo; path: string; op: ExternalOp; agent: string }): Promise<ExternalResult> {
  const { repo, op, agent } = args;
  const path = normalizeNotePath(args.path);
  return repo.withLock(
    async (): Promise<ExternalResult> => {
      try {
        await repo.flushUserChanges();
        const loaded = await loadState(repo, path, `x_${newUlid()}`, agent);
        const { mode } = loaded.settings;
        const handler = toolHandlers(mode, loaded.state, () => undefined).find((entry) => entry.name === op.tool);
        if (!handler) {
          return { ok: false, code: "tool_not_allowed", message: `${op.tool} no está permitido en una nota en modo ${mode}` };
        }
        const output = handler.run(op.input, "ext");
        const { sha } = await commitTurnState(repo, {
          path,
          state: loaded.state,
          loaded,
          mode,
          author: agentPerson(agent),
          message: `maca(${agent}): ${op.tool} en ${path}`,
        });
        if (sha === null) return { ok: false, code: "no_change", message: `${op.tool} no cambió nada en ${path}` };
        return { ok: true, sha, output };
      } catch (error) {
        if (error instanceof RepoError && error.code === "not_found") {
          return { ok: false, code: "note_not_found", message: error.message };
        }
        if (error instanceof ToolFailure || error instanceof TurnError) {
          return { ok: false, code: error.code, message: error.message };
        }
        throw error;
      }
    },
    { wait: true },
  );
}

/** Crea una nota con un commit del agente (`maca(<agent>): crea <path>`). Lanza RepoError note_exists si ya existe. */
export async function createNoteAsAgent(repo: NotesRepo, path: string, content: string, agent: string): Promise<{ sha: string }> {
  const note = normalizeNotePath(path);
  try {
    const { sha } = await repo.createNote(note, content, { author: agentPerson(agent), message: `maca(${agent}): crea ${note}` });
    return { sha };
  } catch (error) {
    if (error instanceof RepoError && error.code === "already_exists") {
      throw new RepoError("note_exists", `la nota ya existe: ${note}`);
    }
    throw error;
  }
}
