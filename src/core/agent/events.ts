import { z } from "zod";
import { BuddyHow, BuddyModel } from "../router/types";
import { Anchor, Comment, ModelRef, Range, ThreadMessage, type TurnRequest, Usage } from "../schemas";

export const TurnAction = z.enum(["ask", "think", "reply", "apply"]);
export type TurnAction = z.infer<typeof TurnAction>;

/** Juego de herramientas del turno (§7.3): según quién pidió el turno. */
export const ToolMode = z.enum(["comment", "write", "apply"]);
export type ToolMode = z.infer<typeof ToolMode>;

export const TurnStatus = z.enum(["ok", "noop", "error", "aborted"]);
export type TurnStatus = z.infer<typeof TurnStatus>;

function event<T extends string, S extends z.ZodRawShape>(type: T, shape: S) {
  return z.object({ type: z.literal(type), turnId: z.string().min(1), ...shape });
}

/** Eventos de streaming de un turno (§6). El cliente los valida con este esquema. */
export const TurnEventSchema = z.discriminatedUnion("type", [
  event("turn.start", { action: TurnAction, model: ModelRef, mode: ToolMode }),
  event("context.loaded", {
    sources: z.array(z.object({ kind: z.enum(["persona", "folder", "memory"]), path: z.string(), truncated: z.boolean() })),
    totalBytes: z.number().int().min(0),
  }),
  event("text.delta", { text: z.string() }),
  event("reasoning.delta", { text: z.string() }),
  event("tool.call", { callId: z.string(), name: z.string(), input: z.unknown() }),
  event("tool.result", { callId: z.string(), name: z.string(), ok: z.boolean(), error: z.string().optional() }),
  event("comment.created", { comment: Comment.extend({ range: Range.nullable() }) }),
  event("comment.replied", { commentId: z.string(), message: ThreadMessage }),
  event("drawing.start", { drawingId: z.string(), anchor: Anchor, range: Range, title: z.string() }),
  event("drawing.element", { drawingId: z.string(), index: z.number().int().min(0), element: z.string() }),
  event("drawing.end", { drawingId: z.string() }),
  event("note.preview", { content: z.string() }),
  event("usage", Usage.shape),
  event("commit", { sha: z.string(), message: z.string() }),
  event("rate.wait", { seconds: z.number().int().min(0) }),
  event("turn.end", { status: TurnStatus, requests: z.number().int().min(0).optional() }),
  event("error", { code: z.string(), message: z.string() }),
  event("memory.updated", { sha: z.string(), applied: z.number().int().min(1) }),
]);
export type TurnEvent = z.infer<typeof TurnEventSchema>;

/** Lo que decidió el buddy tras un autosave (§9.4): se emite siempre, también cuando calla. No pertenece a un turno. */
export const BuddyDecisionEventSchema = z.object({
  type: z.literal("buddy.decision"),
  notePath: z.string(),
  intervene: z.boolean(),
  how: BuddyHow,
  model: BuddyModel.optional(),
  confidence: z.number(),
  reason: z.string(),
});
export type BuddyDecisionEvent = z.infer<typeof BuddyDecisionEventSchema>;

/** El buddy pasó las reglas de silencio y empieza a decidir si interviene: la UI muestra «Maca está leyendo…». No pertenece a un turno. */
export const BuddyReadingEventSchema = z.object({ type: z.literal("buddy.reading"), notePath: z.string() });
export type BuddyReadingEvent = z.infer<typeof BuddyReadingEventSchema>;

/** Eventos del canal `GET /api/buddy/events?path=`: decisiones del buddy, su aviso de lectura y los eventos de sus turnos `think`. */
export const BuddyEventSchema = z.union([BuddyDecisionEventSchema, BuddyReadingEventSchema, TurnEventSchema]);
export type BuddyEvent = z.infer<typeof BuddyEventSchema>;

export type TurnInput =
  | TurnRequest
  | { action: "reply"; path: string; commentId: string }
  | { action: "apply"; path: string; commentId: string };
