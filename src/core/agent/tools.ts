import { tool, type ToolSet } from "ai";
import type { z } from "zod";
import { createAnchor, findUniqueQuote } from "../anchoring";
import { newCommentId, reanchorComments } from "../comments-store";
import { newDrawingId, reanchorDrawings } from "../drawings-store";
import { applyEdit, type EditOp, editErrorMessage } from "../edit-ops";
import { type Comment, type Drawing, type Range, toolSchemas } from "../schemas";
import { checkLayout, layoutFeedback } from "../svg-layout";
import { drawableElements, sanitizeSvg } from "../svg-sanitize";
import type { ToolMode, TurnEvent } from "./events";

/** Copia en memoria de la nota durante un turno (S12). Nada de esto toca el disco. */
export type TurnState = {
  readonly turnId: string;
  readonly author: string;
  content: string;
  comments: Comment[];
  drawings: Drawing[];
  readonly sanitizedSvgs: Map<string, string>;
  layoutRejections: number;
  readonly tally: { edits: number; comments: number; replies: number; drawings: number };
};

const MAX_LAYOUT_REJECTIONS = 2;

export class ToolFailure extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(`${code}: ${message}`);
    this.name = "ToolFailure";
  }
}

type Emit = (e: TurnEvent) => void;
export type ToolName = keyof typeof toolSchemas;

export type ToolHandler = {
  name: ToolName;
  description: string;
  schema: z.ZodObject<z.ZodRawShape>;
  /** Valida `input` con `schema`, emite tool.call y tool.result y aplica sobre TurnState. Lanza ToolFailure. */
  run(input: unknown, callId: string): unknown;
};
export type ToolHandlers = ToolHandler[];

const TOOLS_BY_MODE: Record<ToolMode, readonly ToolName[]> = {
  comment: ["read_note", "comment", "reply_comment", "draw"],
  write: ["read_note", "comment", "reply_comment", "draw", "replace", "insert_after", "insert_before", "delete"],
  apply: ["read_note", "replace", "insert_after", "insert_before", "delete", "reply_comment"],
};

const DESCRIPTIONS: Record<ToolName, string> = {
  read_note: "Devuelve el contenido actual de la nota y los comentarios abiertos.",
  comment: "Deja un comentario anclado a una cita literal de la nota.",
  reply_comment: "Responde en el hilo de un comentario existente.",
  draw: "Dibuja un diagrama SVG a tinta bajo el párrafo de la cita. Sigue la guía de dibujo. El servidor rechaza textos encimados, elementos fuera del lienzo o dibujos casi vacíos y te dice qué corregir.",
  replace: "Reemplaza la única ocurrencia de old_text por new_text.",
  insert_after: "Inserta new_text justo después de la única ocurrencia de anchor_text.",
  insert_before: "Inserta new_text justo antes de la única ocurrencia de anchor_text.",
  delete: "Borra la única ocurrencia de old_text.",
};

/** Las 8 herramientas de §7 sin estado de turno: lo que un motor registra antes de saber el modo. */
export function toolCatalog(): Pick<ToolHandler, "name" | "description" | "schema">[] {
  // Las llaves de DESCRIPTIONS son exactamente ToolName (Record<ToolName, string>).
  return (Object.keys(DESCRIPTIONS) as ToolName[]).map((name) => ({ name, description: DESCRIPTIONS[name], schema: toolSchemas[name] }));
}

function locate(state: TurnState, quote: string): Range {
  const lookup = findUniqueQuote(state.content, quote);
  if (lookup.ok) return lookup.range;
  if (lookup.code === "quote_ambiguous") {
    throw new ToolFailure("quote_ambiguous", `aparece ${lookup.count} veces; amplía la cita con texto vecino`);
  }
  throw new ToolFailure("quote_not_found", "la cita no aparece en la nota; cópiala literalmente");
}

/** El SVG de draw llega sin sanitizar: nunca sale en eventos. */
export function withoutSvg(input: unknown): unknown {
  if (typeof input !== "object" || input === null || !("svg" in input)) return input;
  const { svg: _svg, ...rest } = input;
  return rest;
}

function now(): string {
  return new Date().toISOString();
}

function edit(state: TurnState, emit: Emit, op: EditOp): { ok: true } {
  const result = applyEdit(state.content, op);
  if (!result.ok) throw new ToolFailure(result.error.code, editErrorMessage(result.error));
  state.content = result.text;
  state.comments = reanchorComments(state.content, state.comments).comments;
  state.drawings = reanchorDrawings(state.content, state.drawings).drawings;
  state.tally.edits++;
  emit({ type: "note.preview", turnId: state.turnId, content: state.content });
  return { ok: true };
}

type Runners = { [K in ToolName]: (input: z.infer<(typeof toolSchemas)[K]>) => unknown };

function runners(state: TurnState, emit: Emit): Runners {
  return {
    read_note: () => ({
      content: state.content,
      comments: state.comments
        .filter((comment) => comment.status === "open")
        .map((comment) => ({
          id: comment.id,
          kind: comment.kind,
          quote: comment.anchor.exact,
          thread: comment.thread.map(({ author, body }) => ({ author, body })),
        })),
    }),

    comment: (input) => {
      const range = locate(state, input.quote);
      const at = now();
      const comment: Comment = {
        id: newCommentId(),
        anchor: createAnchor(state.content, range),
        author: state.author,
        kind: input.kind,
        status: "open",
        ...(input.kind === "suggestion" && input.suggestion !== undefined ? { suggestion: input.suggestion } : {}),
        thread: [{ author: state.author, body: input.body, at }],
        createdAt: at,
      };
      state.comments = [...state.comments, comment];
      state.tally.comments++;
      emit({ type: "comment.created", turnId: state.turnId, comment: { ...comment, range } });
      return { id: comment.id };
    },

    reply_comment: (input) => {
      const target = state.comments.find((comment) => comment.id === input.commentId);
      if (!target) throw new ToolFailure("comment_not_found", `no hay un comentario ${input.commentId}`);
      const message = { author: state.author, body: input.body, at: now() };
      state.comments = state.comments.map((comment) =>
        comment === target ? { ...comment, thread: [...comment.thread, message] } : comment,
      );
      state.tally.replies++;
      emit({ type: "comment.replied", turnId: state.turnId, commentId: target.id, message });
      return { ok: true };
    },

    draw: (input) => {
      const range = locate(state, input.quote);
      const clean = sanitizeSvg(input.svg);
      if (!clean.ok) throw new ToolFailure(clean.code, "el SVG no tiene trazos válidos tras sanitizarlo");
      const issues = checkLayout(clean.svg);
      if (issues.length > 0 && state.layoutRejections < MAX_LAYOUT_REJECTIONS) {
        state.layoutRejections++;
        throw new ToolFailure(
          "layout_issues",
          `${layoutFeedback(issues)}\nCorrige y vuelve a llamar draw con el SVG completo.`,
        );
      }
      const id = newDrawingId();
      const anchor = createAnchor(state.content, range);
      const drawing: Drawing = {
        id,
        anchor,
        title: input.title,
        author: state.author,
        file: `drawings/${id}.svg`,
        createdAt: now(),
      };
      emit({ type: "drawing.start", turnId: state.turnId, drawingId: id, anchor, range, title: input.title });
      drawableElements(clean.svg).forEach((element, index) => {
        emit({ type: "drawing.element", turnId: state.turnId, drawingId: id, index, element });
      });
      emit({ type: "drawing.end", turnId: state.turnId, drawingId: id });
      state.drawings = [...state.drawings, drawing];
      state.sanitizedSvgs.set(id, clean.svg);
      state.tally.drawings++;
      return { id };
    },

    replace: (input) => edit(state, emit, { op: "replace", ...input }),
    insert_after: (input) => edit(state, emit, { op: "insert_after", ...input }),
    insert_before: (input) => edit(state, emit, { op: "insert_before", ...input }),
    delete: (input) => edit(state, emit, { op: "delete", ...input }),
  };
}

/** Envuelve una herramienta: valida, emite tool.call y tool.result y ejecuta la lógica. */
function handler<K extends ToolName>(
  name: K,
  run: Runners[K],
  state: TurnState,
  emit: Emit,
): ToolHandler {
  const schema = toolSchemas[name];
  return {
    name,
    description: DESCRIPTIONS[name],
    schema,
    run(input: unknown, callId: string): unknown {
      emit({ type: "tool.call", turnId: state.turnId, callId, name, input: withoutSvg(input) });
      try {
        const parsed = schema.safeParse(input);
        if (!parsed.success) {
          const detail = parsed.error.issues.map((issue) => `${issue.path.join(".") || "entrada"}: ${issue.message}`);
          throw new ToolFailure("invalid_input", detail.join("; "));
        }
        // safeParse con un esquema genérico K devuelve la unión de todos; el tipo correcto es el de K.
        const output = run(parsed.data as Parameters<Runners[K]>[0]);
        emit({ type: "tool.result", turnId: state.turnId, callId, name, ok: true });
        return output;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        emit({ type: "tool.result", turnId: state.turnId, callId, name, ok: false, error: message });
        throw error;
      }
    },
  };
}

/** Herramientas del modo dado (§7.3), en el orden de TOOLS_BY_MODE. Operan sobre el estado en memoria del turno. */
export function toolHandlers(mode: ToolMode, state: TurnState, emit: Emit): ToolHandlers {
  const run = runners(state, emit);
  const all: { [K in ToolName]: ToolHandler } = {
    read_note: handler("read_note", run.read_note, state, emit),
    comment: handler("comment", run.comment, state, emit),
    reply_comment: handler("reply_comment", run.reply_comment, state, emit),
    draw: handler("draw", run.draw, state, emit),
    replace: handler("replace", run.replace, state, emit),
    insert_after: handler("insert_after", run.insert_after, state, emit),
    insert_before: handler("insert_before", run.insert_before, state, emit),
    delete: handler("delete", run.delete, state, emit),
  };
  return TOOLS_BY_MODE[mode].map((name) => all[name]);
}

/** Herramientas del AI SDK a partir de sus manejadores. */
export function toAiSdkTools(handlers: ToolHandlers): ToolSet {
  return Object.fromEntries(
    handlers.map((h) => [
      h.name,
      tool({
        description: h.description,
        inputSchema: h.schema,
        execute: async (input: unknown, { toolCallId }) => h.run(input, toolCallId),
      }),
    ]),
  );
}

/** Herramientas del AI SDK para el modo dado (§7.3). */
export function buildTools(mode: ToolMode, state: TurnState, emit: Emit): ToolSet {
  return toAiSdkTools(toolHandlers(mode, state, emit));
}
