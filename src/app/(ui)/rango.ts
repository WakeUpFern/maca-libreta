import type { Range } from "../../core/schemas";

/** Rango del texto nuevo que cambió respecto del anterior: lo que no comparten por el inicio ni por el final. */
export function rangoCambiado(antes: string, despues: string): Range | null {
  if (antes === despues) return null;
  const tope = Math.min(antes.length, despues.length);
  let inicio = 0;
  while (inicio < tope && antes[inicio] === despues[inicio]) inicio++;
  let fin = 0;
  while (fin < tope - inicio && antes[antes.length - 1 - fin] === despues[despues.length - 1 - fin]) fin++;
  const to = despues.length - fin;
  return to > inicio ? { from: inicio, to } : null;
}
