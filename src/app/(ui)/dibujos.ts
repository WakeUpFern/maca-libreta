import type { TurnEvent } from "../../core/agent/events";
import type { DrawingFormat, Range } from "../../core/schemas";

export type DibujoVista = {
  id: string;
  title: string;
  range: Range | null;
  format: DrawingFormat;
  /** Contenido del archivo según `format`; el SVG ya viene sanitizado por el servidor. */
  content: string;
};

export function dibujoDesdeServidor(dibujo: DibujoVista): DibujoVista {
  return { id: dibujo.id, title: dibujo.title, range: dibujo.range, format: dibujo.format, content: dibujo.content };
}

/** Aplica al estado local los eventos de un turno que crean un lienzo. */
export function aplicarEventoDibujo(dibujos: readonly DibujoVista[], evento: TurnEvent): DibujoVista[] {
  if (evento.type !== "drawing.created") return [...dibujos];
  const nuevo: DibujoVista = {
    id: evento.drawingId,
    title: evento.title,
    range: evento.range,
    format: evento.format,
    content: evento.content,
  };
  return [...dibujos.filter((d) => d.id !== evento.drawingId), nuevo];
}

export function clasificarDibujos(dibujos: readonly DibujoVista[]): { conLugar: DibujoVista[]; huerfanos: DibujoVista[] } {
  const conLugar: DibujoVista[] = [];
  const huerfanos: DibujoVista[] = [];
  for (const dibujo of dibujos) {
    if (dibujo.range && dibujo.range.to > dibujo.range.from) conLugar.push(dibujo);
    else huerfanos.push(dibujo);
  }
  return { conLugar, huerfanos };
}

/** Posición donde termina el párrafo que contiene `desde`: el último renglón no vacío antes de una línea en blanco. */
export function finDeParrafo(texto: string, desde: number): number {
  const punto = Math.max(0, Math.min(desde, texto.length));
  const inicioLinea = texto.lastIndexOf("\n", punto - 1) + 1;
  let fin = texto.indexOf("\n", punto);
  if (fin === -1) fin = texto.length;
  if (texto.slice(inicioLinea, fin).trim() === "") return punto;
  for (;;) {
    if (fin >= texto.length) return texto.length;
    let siguienteFin = texto.indexOf("\n", fin + 1);
    if (siguienteFin === -1) siguienteFin = texto.length;
    if (texto.slice(fin + 1, siguienteFin).trim() === "") return fin;
    fin = siguienteFin;
  }
}
