import { type TurnEvent, type TurnInput } from "../core/agent/events";
import { log } from "../core/log";
import type { RateWaitSink } from "../core/rate-limit";
import { runTurn } from "../core/agent/turn";
import type { TurnRequest } from "../core/schemas";
import { type AppContext, chooseModel, getContext } from "./context";
import { markOutcome } from "./decisions";
import { HttpError } from "./http";
import { readComments, readSettings, requireComment } from "./notes";
import { sseResponse } from "./sse";

type Run = (emit: (event: TurnEvent) => void, signal?: AbortSignal) => Promise<unknown>;

/**
 * Valida lo que puede fallar con un código HTTP propio (nota inexistente, modo, comentario, proveedor)
 * y recién entonces abre el stream. `runTurn` lanza turn_in_progress antes de emitir: sseResponse lo relanza.
 */
export async function startTurn(request: Request, input: TurnInput): Promise<Response> {
  const run = await prepareTurn(await getContext(), input);
  return sseResponse(run, request.signal);
}

/** Turno `think` del buddy (§9.4), sin petición HTTP: los eventos van a `emit`. Lanza turn_in_progress si el repo está ocupado. */
export async function runProactiveThink(
  context: AppContext,
  input: Extract<TurnRequest, { action: "think" }>,
  emit: (event: TurnEvent) => void,
): Promise<void> {
  const run = await prepareTurn(context, input);
  await run(emit);
}

async function prepareTurn(context: AppContext, input: TurnInput): Promise<Run> {
  const settings = await readSettings(context.repo, input.path);
  if (input.action === "chat" && settings.mode === "comment") {
    throw new HttpError(409, "mode_mismatch", "chat solo existe en modo escribir");
  }
  if (input.action === "reply" || input.action === "apply") {
    requireComment(await readComments(context.repo, input.path), input.commentId);
  }
  const waits: RateWaitSink = {};
  const { ref, model } = await chooseModel(context, settings.model, input, waits);
  const memory = await memorySetup(context, input);
  return async (emit, signal) => {
    let ok = false;
    const result = await runTurn({
      repo: context.repo,
      input,
      model,
      modelRef: ref,
      config: memory.config,
      signal,
      emit: (event) => {
        if (event.type === "turn.end") ok = event.status === "ok";
        emit(event);
      },
      waits,
      memoryModel: memory.model,
    });
    if (ok && input.action === "apply") await markOutcome(context, input.path, input.commentId, "accepted");
    return result;
  };
}

/** Modelo de la consolidación (§9.7): el de Ajustes si hay uno; si no se puede resolver, el turno sigue sin consolidar. */
async function memorySetup(context: AppContext, input: TurnInput) {
  const { config } = context;
  if (!config.memory.enabled || config.memory.model === undefined) return { config, model: undefined };
  try {
    return { config, model: (await chooseModel(context, config.memory.model, input)).model };
  } catch (error) {
    log.error("modelo de memoria no disponible", { message: error instanceof Error ? error.message : String(error) });
    return { config: { ...config, memory: { ...config.memory, enabled: false } }, model: undefined };
  }
}
