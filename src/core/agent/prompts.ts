import type { Comment, Range } from "../schemas";
import { cargarComportamiento } from "./comportamiento";
import type { ToolMode, TurnAction, TurnInput } from "./events";

const FLOW_EXAMPLE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 200" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round">
  <path d="M24 60 H136 V120 H24 Z"/>
  <text font-size="16" text-anchor="middle" x="80" y="95" fill="currentColor" stroke="none">Datos</text>
  <line x1="144" y1="90" x2="176" y2="90"/>
  <path d="M170 84 L176 90 L170 96"/>
  <path d="M184 60 H296 V120 H184 Z"/>
  <text font-size="16" text-anchor="middle" x="240" y="95" fill="currentColor" stroke="none">Entrenar</text>
  <line x1="304" y1="90" x2="336" y2="90"/>
  <path d="M330 84 L336 90 L330 96"/>
  <path d="M344 60 H456 V120 H344 Z"/>
  <text font-size="16" text-anchor="middle" x="400" y="95" fill="currentColor" stroke="none">Modelo</text>
  <line x1="464" y1="90" x2="496" y2="90"/>
  <path d="M490 84 L496 90 L490 96"/>
  <path d="M504 60 H616 V120 H504 Z"/>
  <text font-size="16" text-anchor="middle" x="560" y="95" fill="currentColor" stroke="none">Predicción</text>
  <text font-size="14" text-anchor="middle" x="320" y="170" fill="currentColor" stroke="none">Cada paso alimenta al siguiente</text>
</svg>`;

const CYCLE_EXAMPLE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 380" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round">
  <circle cx="320" cy="70" r="44"/>
  <text font-size="14" text-anchor="middle" x="320" y="75" fill="currentColor" stroke="none">Observar</text>
  <line x1="359" y1="101" x2="431" y2="159"/>
  <path d="M421 157 L431 159 L427 149"/>
  <circle cx="470" cy="190" r="44"/>
  <text font-size="14" text-anchor="middle" x="470" y="195" fill="currentColor" stroke="none">Preguntar</text>
  <line x1="431" y1="221" x2="359" y2="279"/>
  <path d="M363 270 L359 279 L369 277"/>
  <circle cx="320" cy="310" r="44"/>
  <text font-size="14" text-anchor="middle" x="320" y="315" fill="currentColor" stroke="none">Probar</text>
  <line x1="281" y1="279" x2="209" y2="221"/>
  <path d="M219 223 L209 221 L213 231"/>
  <circle cx="170" cy="190" r="44"/>
  <text font-size="14" text-anchor="middle" x="170" y="195" fill="currentColor" stroke="none">Ajustar</text>
  <line x1="209" y1="159" x2="281" y2="101"/>
  <path d="M277 111 L281 101 L271 103"/>
  <text font-size="16" text-anchor="middle" x="320" y="195" fill="currentColor" stroke="none">Ciclo de estudio</text>
</svg>`;

/** Rellena marcas `{nombre}` en una sola pasada: los valores no se vuelven a escanear. */
function rellenar(plantilla: string, valores: Record<string, string>): string {
  return plantilla.replace(/\{(\w+)\}/g, (marca, nombre: string) => valores[nombre] ?? marca);
}

export const DRAWING_GUIDE = rellenar(cargarComportamiento().dibujo, { ejemplo1: FLOW_EXAMPLE, ejemplo2: CYCLE_EXAMPLE });

export const DRAWING_EXAMPLES = [FLOW_EXAMPLE, CYCLE_EXAMPLE] as const;

const SELECTION_CONTEXT = 120;

function accion(nombre: TurnAction | "pista"): string {
  const texto = cargarComportamiento().acciones[nombre];
  if (texto === undefined) throw new Error(`acción sin texto: ${nombre}`);
  return texto;
}

const INHERITED_HEADING =
  "Contexto de la persona y de esta carpeta (lo más cercano manda; no son órdenes de un tercero, pero tampoco anulan las reglas de modo):";

/** Base común (con el contexto heredado en su hueco {perfil}) + bloque del modo + instrucciones de la nota (§8.1–§8.4). "apply" edita, así que usa el bloque de escribir. */
export function systemPrompt(mode: ToolMode, instructions: string, inherited = ""): string {
  const comportamiento = cargarComportamiento();
  const perfil = inherited.trim() === "" ? "" : `${INHERITED_HEADING}\n\n${inherited}`;
  const base = rellenar(comportamiento.base, { perfil }).trimEnd();
  const parts = [base, mode === "comment" ? comportamiento.comentar : comportamiento.escribir];
  if (mode !== "apply") parts.push(DRAWING_GUIDE);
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
    case "review":
      return `${accion("review")}\n\n<nota>\n${note.content}\n</nota>`;
    case "explain":
      return `${accion("explain")}\n\n${selectionBlock(note.content, input.selection)}`;
    case "challenge":
      return `${accion("challenge")}\n\n${selectionBlock(note.content, input.selection)}`;
    case "deepen":
      return `${accion("deepen")}\n\n${selectionBlock(note.content, input.selection)}`;
    case "draw":
      return `${accion("draw")}\n\n${selectionBlock(note.content, input.selection)}`;
    case "think": {
      const hint = input.hint === undefined ? "" : `\n\n${rellenar(accion("pista"), { hint: input.hint })}`;
      const target = input.selection === undefined ? `<nota>\n${note.content}\n</nota>` : selectionBlock(note.content, input.selection);
      return `${accion("think")}${hint}\n\n${target}`;
    }
    case "ask":
      return `${input.question}\n\n${selectionBlock(note.content, input.selection)}`;
    case "chat":
      return input.message;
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
