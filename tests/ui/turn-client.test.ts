import { describe, expect, it } from "vitest";
import type { TurnEvent } from "../../src/core/agent/events";
import { postTurn, readTurnEvents, TurnError } from "../../src/lib/turn-client";

const encoder = new TextEncoder();

function frame(event: TurnEvent): string {
  return `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`;
}

function streamOf(chunks: Uint8Array[] | string[]): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(typeof chunk === "string" ? encoder.encode(chunk) : chunk);
      controller.close();
    },
  });
}

const start: TurnEvent = {
  type: "turn.start",
  turnId: "t1",
  action: "review",
  model: { provider: "ai", model: "test" },
  mode: "comment",
};
const delta: TurnEvent = { type: "text.delta", turnId: "t1", text: "Hola 😀" };
const end: TurnEvent = { type: "turn.end", turnId: "t1", status: "ok" };

async function collect(body: ReadableStream<Uint8Array>): Promise<TurnEvent[]> {
  const events: TurnEvent[] = [];
  for await (const event of readTurnEvents(body)) events.push(event);
  return events;
}

describe("readTurnEvents", () => {
  it("entrega los eventos en orden aunque lleguen partidos en trozos arbitrarios", async () => {
    const bytes = encoder.encode(frame(start) + frame(delta) + frame(end));
    const chunks: Uint8Array[] = [];
    for (let i = 0; i < bytes.length; i += 7) chunks.push(bytes.slice(i, i + 7));
    expect(await collect(streamOf(chunks))).toEqual([start, delta, end]);
  });

  it("acepta finales de línea CRLF y comentarios", async () => {
    const text = `: ping\r\n\r\n${frame(delta).replaceAll("\n", "\r\n")}`;
    expect(await collect(streamOf([text]))).toEqual([delta]);
  });

  it("entrega el último evento aunque el stream cierre sin línea en blanco final", async () => {
    const text = frame(delta).trimEnd();
    expect(await collect(streamOf([text]))).toEqual([delta]);
  });

  it("rechaza un evento con forma inválida", async () => {
    const bad = `event: text.delta\ndata: ${JSON.stringify({ type: "text.delta", turnId: "t1" })}\n\n`;
    await expect(collect(streamOf([bad]))).rejects.toMatchObject({ code: "invalid_event" });
  });

  it("rechaza datos que no son JSON", async () => {
    await expect(collect(streamOf(["event: text.delta\ndata: {no\n\n"]))).rejects.toBeInstanceOf(TurnError);
  });

  it("rechaza si el nombre del evento no coincide con su tipo", async () => {
    const bad = `event: turn.end\ndata: ${JSON.stringify(delta)}\n\n`;
    await expect(collect(streamOf([bad]))).rejects.toMatchObject({ code: "invalid_event" });
  });
});

describe("postTurn", () => {
  async function withFetch(response: Response, run: () => Promise<void>) {
    const original = globalThis.fetch;
    globalThis.fetch = (async () => response) as typeof fetch;
    try {
      await run();
    } finally {
      globalThis.fetch = original;
    }
  }

  it("devuelve el estado de turn.end y llama onEvent con cada evento", async () => {
    const seen: string[] = [];
    await withFetch(new Response(streamOf([frame(start), frame(end)])), async () => {
      const status = await postTurn("/api/turn", { action: "review" }, { onEvent: (e) => seen.push(e.type) });
      expect(status).toBe("ok");
    });
    expect(seen).toEqual(["turn.start", "turn.end"]);
  });

  it("convierte un error HTTP en TurnError con el código del servidor", async () => {
    const body = JSON.stringify({ error: { code: "turn_in_progress", message: "Ya hay un turno." } });
    await withFetch(new Response(body, { status: 409 }), async () => {
      await expect(postTurn("/api/turn", {}, { onEvent: () => undefined })).rejects.toMatchObject({
        status: 409,
        code: "turn_in_progress",
        message: "Ya hay un turno.",
      });
    });
  });
});
