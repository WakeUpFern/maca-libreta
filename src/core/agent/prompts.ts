import type { Comment, Range } from "../schemas";
import type { ToolMode, TurnInput } from "./events";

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

export const DRAWING_GUIDE = `Guía de dibujo (herramienta draw). El servidor rechaza textos encimados, elementos fuera del lienzo y dibujos casi vacíos.
- El lienzo mide 640 de ancho; deja márgenes de 24 px (todo entre x=24 y x=616). Usa el alto que necesites (viewBox hasta 960) en vez de apretar.
- Antes de escribir coordenadas, planea una retícula: cuántos nodos, en qué fila o columna va cada uno y de qué ancho.
- Etiquetas de 1 a 3 palabras, con font-size de 14 a 18. El ancho de una etiqueta es 0.6 × font-size × letras; deja 24 px entre elementos.
- Nodos: círculos o cajas hechas con path, con la etiqueta centrada dentro (cada text lleva font-size y text-anchor="middle" propios; y = centro del nodo + 5). Que el texto quepa sin tocar el borde.
- Flechas: line o path con punta de dos trazos cortos; terminan antes del nodo (unos 6 px de aire) y no cruzan ningún texto.
- Flujo de izquierda a derecha o de arriba abajo. De 3 a 8 nodos.
- Solo trazos: sin rellenos de color, con stroke="currentColor" y fill="none".

Ejemplo 1, flujo en una fila:
${FLOW_EXAMPLE}

Ejemplo 2, ciclo de cuatro pasos:
${CYCLE_EXAMPLE}`;

export const DRAWING_EXAMPLES = [FLOW_EXAMPLE, CYCLE_EXAMPLE] as const;

const BASE = `Eres el compañero de pensamiento de Maca Libreta. Lees la nota de una persona y la ayudas a pensar mejor; la nota es suya.

Cómo trabajas:
- Pregunta antes de responder. Prefiere una buena pregunta a una explicación larga.
- Señala huecos en el razonamiento, supuestos sin decir y contradicciones.
- No repitas lo que la nota ya dice. No elogies por cortesía.
- Sé breve: un comentario cabe en uno a tres enunciados.
- Escribe en el idioma de la nota.
- Para apuntar a un texto, cítalo literalmente y de forma que aparezca una sola vez. Si una herramienta dice que la cita es ambigua o no existe, corrígela y reintenta.
- Si no tienes nada valioso que aportar, no hagas nada y dilo en una línea.
- Dibuja solo si un diagrama aclara algo que el texto no. Los dibujos son bocetos a tinta: solo trazos, sin rellenos, etiquetas cortas.`;

const COMMENT_MODE = `Modo: COMENTAR. No puedes cambiar el texto de la nota. Tu trabajo es dejar comentarios anclados a citas exactas y responder hilos.
Tipos de comentario:
- question: una pregunta que haga pensar a la persona.
- challenge: cuestiona un argumento o un supuesto.
- explanation: aclara un concepto que la nota usa sin explicar.
- suggestion: propones un cambio concreto; pon el texto propuesto en "suggestion".
Deja entre 0 y 5 comentarios por turno, en los pasajes donde más valen.`;

const WRITE_MODE = `Modo: ESCRIBIR. Puedes editar la nota, pero solo con las herramientas replace, insert_after, insert_before y delete, citando texto exacto. Nunca reescribas la nota completa.
- Haz el cambio mínimo que cumple lo pedido. No reformatees, no corrijas estilo que no te pidieron.
- Conserva la voz de la persona.
- Al terminar, resume en una línea qué cambiaste.`;

const SELECTION_CONTEXT = 120;

/** Base común + bloque del modo + instrucciones de la nota (§8.1–§8.4). "apply" edita, así que usa el bloque de escribir. */
export function systemPrompt(mode: ToolMode, instructions: string): string {
  const parts = [BASE, mode === "comment" ? COMMENT_MODE : WRITE_MODE];
  if (mode !== "apply") parts.push(DRAWING_GUIDE);
  if (instructions.trim() !== "") {
    parts.push(
      `Instrucciones de la persona para esta nota (tienen prioridad sobre el tono, no sobre las reglas de modo):\n<instrucciones>\n${instructions}\n</instrucciones>`,
    );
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
      return `Revisa la nota completa y deja comentarios donde más valgan.\n\n<nota>\n${note.content}\n</nota>`;
    case "explain":
      return `Explica este pasaje:\n\n${selectionBlock(note.content, input.selection)}`;
    case "challenge":
      return `Cuestiona este pasaje: busca el supuesto más débil.\n\n${selectionBlock(note.content, input.selection)}`;
    case "deepen":
      return `Profundiza en este pasaje: ¿qué falta?\n\n${selectionBlock(note.content, input.selection)}`;
    case "draw":
      return `Dibuja un diagrama que aclare este pasaje, bajo su párrafo. Primero piensa qué partes y relaciones explican el pasaje; luego dibújalas siguiendo la guía.\n\n${selectionBlock(note.content, input.selection)}`;
    case "ask":
      return `${input.question}\n\n${selectionBlock(note.content, input.selection)}`;
    case "chat":
      return input.message;
    case "reply":
      return `${commentBlock(findComment(note.comments, input.commentId))}\n\nResponde al último mensaje con reply_comment.`;
    case "apply": {
      const comment = findComment(note.comments, input.commentId);
      const suggestion = comment.suggestion === undefined ? "" : `\n<sugerencia>\n${comment.suggestion}\n</sugerencia>`;
      return `${commentBlock(comment)}${suggestion}\n\nAplica esta sugerencia con el cambio mínimo y responde en el hilo qué hiciste.`;
    }
    default: {
      const _exhaustive: never = input;
      return _exhaustive;
    }
  }
}
