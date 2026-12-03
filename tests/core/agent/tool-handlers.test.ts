import { describe, expect, it } from "vitest";
import type { TurnEvent } from "../../../src/core/agent/events";
import { type TurnState, ToolFailure, toolHandlers } from "../../../src/core/agent/tools";

const TEXT = "El perro corre. El gato duerme.";

function state(): TurnState {
  return {
    turnId: "t_test",
    author: "mock/m",
    content: TEXT,
    comments: [],
    drawings: [],
    sanitizedSvgs: new Map(),
    layoutRejections: 0,
    tally: { edits: 0, comments: 0, replies: 0, drawings: 0 },
  };
}

function thrownBy(fn: () => unknown): unknown {
  try {
    fn();
  } catch (error) {
    return error;
  }
  return undefined;
}

describe("toolHandlers", () => {
  it("modo comentar expone exactamente read_note, comment, reply_comment y draw, en ese orden", () => {
    const handlers = toolHandlers("comment", state(), () => {});
    expect(handlers.map((h) => h.name)).toEqual(["read_note", "comment", "reply_comment", "draw"]);
  });

  it("run con entrada inválida lanza ToolFailure invalid_input y emite tool.result ok false", () => {
    const events: TurnEvent[] = [];
    const comment = toolHandlers("comment", state(), (e) => events.push(e)).find((h) => h.name === "comment");

    const error = thrownBy(() => comment?.run({ quote: "El perro corre.", kind: "pregunta", body: "hola" }, "call_2"));
    expect(error).toBeInstanceOf(ToolFailure);
    expect((error as ToolFailure).code).toBe("invalid_input");
    expect(events.filter((e) => e.type === "tool.result")).toContainEqual(
      expect.objectContaining({ type: "tool.result", callId: "call_2", name: "comment", ok: false }),
    );
  });

  it("run de comment con cita válida agrega el comentario al estado y emite tool.call y tool.result con el callId", () => {
    const s = state();
    const events: TurnEvent[] = [];
    const comment = toolHandlers("comment", s, (e) => events.push(e)).find((h) => h.name === "comment");

    const output = comment?.run({ quote: "El gato duerme.", kind: "question", body: "¿por qué?" }, "call_9");

    expect(output).toEqual({ id: expect.stringMatching(/^c_/) });
    expect(s.comments).toHaveLength(1);
    expect(s.comments[0]).toMatchObject({ author: "mock/m", kind: "question", status: "open" });
    expect(s.comments[0]?.anchor.exact).toBe("El gato duerme.");
    expect(s.tally.comments).toBe(1);
    expect(events.map((e) => e.type)).toEqual(["tool.call", "comment.created", "tool.result"]);
    expect(events[0]).toMatchObject({ type: "tool.call", callId: "call_9", name: "comment" });
    expect(events[2]).toMatchObject({ type: "tool.result", callId: "call_9", name: "comment", ok: true });
  });
});
