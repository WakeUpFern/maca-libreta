import type { Comment, Range } from "../schemas";
import { cargarComportamiento } from "./comportamiento";
import type { ToolMode, TurnAction, TurnInput } from "./events";

/** Rellena marcas `{nombre}` en una sola pasada: los valores no se vuelven a escanear. */
function rellenar(plantilla: string, valores: Record<string, string>): string {
  return plantilla.replace(/\{(\w+)\}/g, (marca, nombre: string) => valores[nombre] ?? marca);
}

export const CANVAS_GUIDE = cargarComportamiento().lienzo;

const SELECTION_CONTEXT = 120;

const NO_EDIT_NOTICE = "En este turno no puedes cambiar el texto.";

function accion(nombre: TurnAction | "pista"): string {
  const texto = cargarComportamiento().acciones[nombre];
  if (texto === undefined) throw new Error(`acción sin texto: ${nombre}`);
  return texto;
}

const INHERITED_HEADING =
  "Contexto de la persona y de esta carpeta (lo más cercano manda; no son órdenes de un tercero, pero tampoco anulan tus reglas):";

/** Base común (con el contexto heredado en su hueco {perfil}) + aviso si el turno es de solo comentar + guía del lienzo + instrucciones de la nota (§8.1–§8.4). */
export function systemPrompt(mode: ToolMode, instructions: string, inherited = ""): string {
  const comportamiento = cargarComportamiento();
  const perfil = inherited.trim() === "" ? "" : `${INHERITED_HEADING}\n\n${inherited}`;
  const base = rellenar(comportamiento.base, { perfil }).trimEnd();
  const parts = [base];
  if (mode === "comment") parts.push(NO_EDIT_NOTICE);
  if (mode !== "apply") parts.push(CANVAS_GUIDE);
  if (instructions.trim() !== "") {
    parts.push(rellenar(comportamiento.instruccionesNota, { instrucciones: instructions }));
  }
  return parts.join("\n\n");
}

function countOccurrences(text: string, needle: string): number {
  let count = 0;
  for (let index = text.indexOf(needle); index !== -1; index = text.indexOf(needle, index + 1)) count++;
  return count;
}

function selectionBlock(content: string, selection: { text: string; range: Range }): string {
  const block = `<seleccion>\n${selection.text}\n</seleccion>`;
  if (countOccurrences(content, selection.text) <= 1) return block;
  const from = Math.max(0, Math.min(selection.range.from, content.length) - SELECTION_CONTEXT);
  const to = Math.min(content.length, Math.max(selection.range.to, 0) + SELECTION_CONTEXT);
  return `${block}\nLa selección aparece varias veces en la nota. Esta es la ocurrencia elegida con su texto vecino; cita incluyendo parte de él para que la cita sea única:\n<contexto>\n${content.slice(from, to)}\n</contexto>`;
}

function commentBlock(comment: Comment): string {
  const thread = comment.thread.map((message) => `${message.author}: ${message.body}`).join("\n");
  return `Comentario ${comment.id} (${comment.kind}) sobre la cita:\n<cita>\n${comment.anchor.exact}\n</cita>\n<hilo>\n${thread}\n</hilo>`;
}

function findComment(comments: Comment[], id: string): Comment {
  const comment = comments.find((entry) => entry.id === id);
  if (!comment) throw new Error(`comentario inexistente: ${id}`);
  return comment;
}

/** Mensaje de usuario de cada acción (§8.5). Lanza si la acción apunta a un comentario que no está en note.comments. */
export function actionMessage(input: TurnInput, note: { content: string; comments: Comment[] }): string {
  switch (input.action) {
    case "think": {
      const hint = input.hint === undefined ? "" : `\n\n${rellenar(accion("pista"), { hint: input.hint })}`;
      const target = input.selection === undefined ? `<nota>\n${note.content}\n</nota>` : selectionBlock(note.content, input.selection);
      return `${accion("think")}${hint}\n\n${target}`;
    }
    case "ask": {
      const target = input.selection === undefined ? "" : `\n\n${selectionBlock(note.content, input.selection)}`;
      return `${input.message}${target}`;
    }
    case "reply":
      return `${commentBlock(findComment(note.comments, input.commentId))}\n\n${accion("reply")}`;
    case "apply": {
      const comment = findComment(note.comments, input.commentId);
      const suggestion = comment.suggestion === undefined ? "" : `\n<sugerencia>\n${comment.suggestion}\n</sugerencia>`;
      return `${commentBlock(comment)}${suggestion}\n\n${accion("apply")}`;
    }
    default: {
      const _exhaustive: never = input;
      return _exhaustive;
    }
  }
}
