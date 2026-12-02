import type { TurnEvent } from "../core/agent/events";

const encoder = new TextEncoder();

export function frame(event: { type: string }): Uint8Array {
  return encoder.encode(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
}

/**
 * Corre un turno y lo expone como `text/event-stream`. Si el turno falla antes de emitir
 * (p. ej. `turn_in_progress`), relanza el error para que la ruta responda JSON; después del
 * primer evento ya no hay vuelta atrás y todo viaja por el stream. Cerrar la conexión aborta el turno.
 */
export async function sseResponse(
  run: (emit: (event: TurnEvent) => void, signal: AbortSignal) => Promise<unknown>,
  clientSignal?: AbortSignal,
): Promise<Response> {
  const abort = new AbortController();
  if (clientSignal?.aborted) abort.abort();
  clientSignal?.addEventListener("abort", () => abort.abort(), { once: true });

  let controller: ReadableStreamDefaultController<Uint8Array> | undefined;
  const pending: Uint8Array[] = [];
  let finished = false;
  let wake: () => void = () => undefined;
  const firstEvent = new Promise<void>((resolve) => {
    wake = resolve;
  });

  const emit = (event: TurnEvent) => {
    const chunk = frame(event);
    if (controller === undefined) pending.push(chunk);
    else {
      try {
        controller.enqueue(chunk);
      } catch {
        abort.abort();
      }
    }
    wake();
  };

  const settled = run(emit, abort.signal).then(
    () => ({ failed: false as const }),
    (error: unknown) => ({ failed: true as const, error }),
  );
  const first = await Promise.race([firstEvent.then(() => "event" as const), settled]);
  if (first !== "event" && first.failed) throw first.error;

  void settled.then(() => {
    finished = true;
    try {
      controller?.close();
    } catch {
      // el cliente ya cerró
    }
  });

  const stream = new ReadableStream<Uint8Array>({
    start(c) {
      controller = c;
      for (const chunk of pending) c.enqueue(chunk);
      pending.length = 0;
      if (finished) c.close();
    },
    cancel() {
      abort.abort();
    },
  });

  return new Response(stream, {
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
    },
  });
}
