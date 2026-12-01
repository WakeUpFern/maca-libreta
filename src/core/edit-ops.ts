import { findUniqueQuote } from "./anchoring";

export type EditOp =
  | { op: "replace"; old_text: string; new_text: string }
  | { op: "insert_after"; anchor_text: string; new_text: string }
  | { op: "insert_before"; anchor_text: string; new_text: string }
  | { op: "delete"; old_text: string };

export type EditError =
  | { code: "quote_not_found" }
  | { code: "quote_ambiguous"; count: number }
  | { code: "no_change" };

export type EditResult =
  | { ok: true; text: string; changed: { from: number; to: number } }
  | { ok: false; error: EditError };

function splice(
  text: string,
  from: number,
  to: number,
  insert: string,
): { text: string; changed: { from: number; to: number } } {
  return {
    text: text.slice(0, from) + insert + text.slice(to),
    changed: { from, to: from + insert.length },
  };
}

/** Aplica una operación. Nunca muta ni normaliza el resto del texto. */
export function applyEdit(text: string, op: EditOp): EditResult {
  if (op.op === "replace" && op.old_text === op.new_text) {
    return { ok: false, error: { code: "no_change" } };
  }

  const quote = op.op === "insert_after" || op.op === "insert_before" ? op.anchor_text : op.old_text;
  const lookup = findUniqueQuote(text, quote);
  if (!lookup.ok) {
    const error: EditError =
      lookup.code === "quote_ambiguous"
        ? { code: "quote_ambiguous", count: lookup.count }
        : { code: "quote_not_found" };
    return { ok: false, error };
  }
  const { from, to } = lookup.range;

  switch (op.op) {
    case "replace":
      return { ok: true, ...splice(text, from, to, op.new_text) };
    case "delete":
      return { ok: true, ...splice(text, from, to, "") };
    case "insert_after":
      return { ok: true, ...splice(text, to, to, op.new_text) };
    case "insert_before":
      return { ok: true, ...splice(text, from, from, op.new_text) };
  }
}

export function editErrorMessage(e: EditError): string {
  switch (e.code) {
    case "quote_not_found":
      return "La cita no aparece en la nota; copia el texto literalmente";
    case "quote_ambiguous":
      return `La cita aparece ${e.count} veces; amplíala con texto vecino`;
    case "no_change":
      return "El texto nuevo es igual al original; no hay cambio que aplicar";
  }
}
