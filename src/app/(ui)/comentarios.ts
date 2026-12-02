import type { TurnEvent } from "../../core/agent/events";
import type { Comment, Range } from "../../core/schemas";

export type ComentarioVista = Comment & { range: Range | null };

/** `lectura` no es un comentario: marca el pasaje que Maca está leyendo. */
export type Subrayado = { id: string; kind: Comment["kind"] | "lectura"; from: number; to: number };

export type Clasificados = {
  activos: ComentarioVista[];
  huerfanos: ComentarioVista[];
  resueltos: ComentarioVista[];
};

const tieneLugar = (comentario: ComentarioVista): comentario is ComentarioVista & { range: Range } =>
  comentario.range !== null && comentario.range.to > comentario.range.from;

/** Abiertos con lugar en la nota (por posición), huérfanos y resueltos. */
export function clasificar(comentarios: readonly ComentarioVista[]): Clasificados {
  const activos: ComentarioVista[] = [];
  const huerfanos: ComentarioVista[] = [];
  const resueltos: ComentarioVista[] = [];
  for (const comentario of comentarios) {
    if (comentario.status === "resolved") resueltos.push(comentario);
    else if (tieneLugar(comentario)) activos.push(comentario);
    else huerfanos.push(comentario);
  }
  activos.sort((a, b) => (a.range?.from ?? 0) - (b.range?.from ?? 0));
  return { activos, huerfanos, resueltos };
}

/** Lo que se subraya en el editor: solo abiertos con rango; los resueltos y huérfanos no. */
export function subrayados(comentarios: readonly ComentarioVista[]): Subrayado[] {
  return clasificar(comentarios).activos.flatMap((comentario) =>
    comentario.range ? [{ id: comentario.id, kind: comentario.kind, from: comentario.range.from, to: comentario.range.to }] : [],
  );
}

/** Aplica al estado local los eventos de un turno que cambian comentarios. */
export function aplicarEvento(comentarios: readonly ComentarioVista[], evento: TurnEvent): ComentarioVista[] {
  if (evento.type === "comment.created") {
    return [...comentarios.filter((c) => c.id !== evento.comment.id), evento.comment];
  }
  if (evento.type === "comment.replied") {
    return comentarios.map((c) => (c.id === evento.commentId ? { ...c, thread: [...c.thread, evento.message] } : c));
  }
  return [...comentarios];
}

export const ETIQUETA_KIND: Record<Comment["kind"], string> = {
  question: "Pregunta",
  challenge: "Cuestionamiento",
  explanation: "Explicación",
  suggestion: "Sugerencia",
};
