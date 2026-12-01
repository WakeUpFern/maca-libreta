import { type TurnInput } from "../core/agent/events";
import type { RateWaitSink } from "../core/rate-limit";
import { runTurn } from "../core/agent/turn";
import { chooseModel, getContext } from "./context";
import { HttpError } from "./http";
import { readComments, readSettings, requireComment } from "./notes";
import { sseResponse } from "./sse";

/**
 * Valida lo que puede fallar con un código HTTP propio (nota inexistente, modo, comentario, proveedor)
 * y recién entonces abre el stream. `runTurn` lanza turn_in_progress antes de emitir: sseResponse lo relanza.
 */
export async function startTurn(request: Request, input: TurnInput): Promise<Response> {
  const context = await getContext();
  const settings = await readSettings(context.repo, input.path);
  if (input.action === "chat" && settings.mode === "comment") {
    throw new HttpError(409, "mode_mismatch", "chat solo existe en modo escribir");
  }
  if (input.action === "reply" || input.action === "apply") {
    requireComment(await readComments(context.repo, input.path), input.commentId);
  }
  const waits: RateWaitSink = {};
  const { ref, model } = await chooseModel(context, settings.model, input, waits);
  return sseResponse(
    (emit, signal) =>
      runTurn({ repo: context.repo, input, model, modelRef: ref, config: context.config, signal, emit, waits }),
    request.signal,
  );
}
