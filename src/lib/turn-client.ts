import { z } from "zod";
import { TurnEventSchema, type TurnEvent, type TurnStatus } from "../core/agent/events";

export class TurnError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "TurnError";
  }
}

const ErrorBody = z.object({ error: z.object({ code: z.string(), message: z.string() }) });

type Frame = { event: string; data: string };

function parseFrame(raw: string): Frame | null {
  let event = "message";
  const data: string[] = [];
  for (const line of raw.split(/\r?\n/)) {
    if (line === "" || line.startsWith(":")) continue;
    const colon = line.indexOf(":");
    const field = colon === -1 ? line : line.slice(0, colon);
    const value = colon === -1 ? "" : line.slice(colon + 1).replace(/^ /, "");
    if (field === "event") event = value;
    else if (field === "data") data.push(value);
  }
  return data.length === 0 ? null : { event, data: data.join("\n") };
}

function decodeEvent(frame: Frame): TurnEvent {
  let json: unknown;
  try {
    json = JSON.parse(frame.data);
  } catch {
    throw new TurnError(0, "invalid_event", "El servidor mandó un evento que no pude leer.");
  }
  const parsed = TurnEventSchema.safeParse(json);
  if (!parsed.success || parsed.data.type !== frame.event) {
    throw new TurnError(0, "invalid_event", "El servidor mandó un evento con una forma inesperada.");
  }
  return parsed.data;
}

/** Lee un cuerpo `text/event-stream` y entrega cada evento ya validado con TurnEventSchema. */
export async function* readTurnEvents(body: ReadableStream<Uint8Array>): AsyncGenerator<TurnEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      const parts = buffer.split(/\r?\n\r?\n/);
      buffer = done ? "" : (parts.pop() ?? "");
      for (const part of parts) {
        const frame = parseFrame(part);
        if (frame) yield decodeEvent(frame);
      }
      if (done) return;
    }
  } finally {
    reader.releaseLock();
  }
}

async function failure(response: Response): Promise<TurnError> {
  const body = ErrorBody.safeParse(await response.json().catch(() => null));
  return body.success
    ? new TurnError(response.status, body.data.error.code, body.data.error.message)
    : new TurnError(response.status, "unknown", "El servidor respondió con un error inesperado.");
}

type PostTurnOptions = {
  onEvent: (event: TurnEvent) => void;
  signal?: AbortSignal;
};

/**
 * Lanza un turno de IA por SSE. Resuelve con el estado de `turn.end` (o "aborted" si el
 * usuario cortó la conexión). Rechaza con TurnError si el servidor responde un error HTTP,
 * no hay red o llega un evento inválido.
 */
export async function postTurn(
  url: string,
  body: unknown,
  { onEvent, signal }: PostTurnOptions,
): Promise<TurnStatus | null> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      ...(signal ? { signal } : {}),
    });
  } catch {
    if (signal?.aborted) return "aborted";
    throw new TurnError(0, "network", "No pude conectar con el servidor. Revisa que siga en marcha y vuelve a intentarlo.");
  }
  if (!response.ok) throw await failure(response);
  if (!response.body) throw new TurnError(0, "invalid_event", "El servidor no mandó respuesta.");

  let status: TurnStatus | null = null;
  try {
    for await (const event of readTurnEvents(response.body)) {
      if (event.type === "turn.end") status = event.status;
      onEvent(event);
    }
  } catch (error) {
    if (signal?.aborted) return "aborted";
    if (error instanceof TurnError) throw error;
    throw new TurnError(0, "network", "Se cortó la conexión con el servidor en pleno turno.");
  }
  return status;
}
