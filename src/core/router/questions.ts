import type { RouterInput } from "./types";

export const DEFAULT_STATE_CHARS = 6000;
const TRUNCATED = "\n[…recortado]";

export function buddyQuestions(): Record<string, unknown> {
  return {
    intervenir: {
      type: "noul",
      instructions:
        "¿El cambio contiene una decisión o afirmación significativa que valga un comentario de un compañero de estudio?",
    },
    como: {
      type: "choice",
      instructions: "Si interviene, ¿qué ayudaría más?",
      criteria: {
        explicar: "La persona escribió algo confuso o incompleto que se aclara con una explicación breve.",
        cuestionar: "Hay una afirmación o decisión que merece una pregunta que la haga pensar.",
        dibujar: "Un esquema o dibujo ayudaría a ver la idea o las relaciones.",
        sugerir: "Hay un cambio concreto al texto que lo mejoraría.",
        callar: "No hay nada que valga la pena decir; mejor no interrumpir.",
      },
    },
  };
}

/** Texto que ve el router: nota, persona, memoria y diff recortado (se conserva el inicio del diff). */
export function buildState(input: RouterInput, maxChars: number = DEFAULT_STATE_CHARS): string {
  const persona = input.persona.trim() ? `\n\nPersona:\n${input.persona.trim()}` : "";
  const memoria = input.memoria.trim() ? `\n\nMemoria:\n${input.memoria.trim()}` : "";
  const head = `Nota: ${input.notePath}${persona}${memoria}\n\nCambio:\n`;
  const room = maxChars - head.length;
  if (room <= 0) return head.slice(0, maxChars);
  if (input.diff.length <= room) return head + input.diff;
  if (room <= TRUNCATED.length) return head + input.diff.slice(0, room);
  return head + input.diff.slice(0, room - TRUNCATED.length) + TRUNCATED;
}
