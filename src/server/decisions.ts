import { log } from "../core/log";
import { createDecisionLog, type DecisionLog, type Outcome } from "../core/router";
import type { AppContext } from "./context";

const logs = new WeakMap<AppContext["repo"], DecisionLog>();

function failed(notePath: string, commentId: string, error: unknown): void {
  log.error("no se pudo marcar el resultado del router", {
    notePath,
    commentId,
    message: error instanceof Error ? error.message : String(error),
  });
}

/** Registro de decisiones del router del vault de este contexto (uno por repo, para serializar escrituras). */
export function decisionLogOf(context: AppContext): DecisionLog {
  let found = logs.get(context.repo);
  if (!found) {
    found = createDecisionLog({ repo: context.repo, author: context.config.user });
    logs.set(context.repo, found);
  }
  return found;
}

/** Marca el resultado de un comentario proactivo. Nunca falla la acción de la persona: los errores solo van al log. */
export async function markOutcome(
  context: AppContext,
  notePath: string,
  commentId: string,
  outcome: Exclude<Outcome, "pending" | "silent">,
): Promise<{ changed: boolean } | null> {
  try {
    return await decisionLogOf(context).mark(notePath, commentId, outcome);
  } catch (error) {
    failed(notePath, commentId, error);
    return null;
  }
}

/** Al resolver: `accepted` si el pasaje ya no está tal cual en la nota, `dismissed` si sigue igual. */
export async function markResolved(
  context: AppContext,
  notePath: string,
  commentId: string,
  noteContent: string,
  anchorText: string,
): Promise<void> {
  try {
    const record = await decisionLogOf(context).find(notePath, commentId);
    if (!record) return;
    const passage = record.passages?.[commentId] ?? anchorText;
    await markOutcome(context, notePath, commentId, noteContent.includes(passage) ? "dismissed" : "accepted");
  } catch (error) {
    failed(notePath, commentId, error);
  }
}
