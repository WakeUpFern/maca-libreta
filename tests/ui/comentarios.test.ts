import { describe, expect, it } from "vitest";
import { aplicarEvento, clasificar, subrayados, type ComentarioVista } from "../../src/app/(ui)/comentarios";

function comentario(id: string, extra: Partial<ComentarioVista>): ComentarioVista {
  return {
    id: `c_${id.padEnd(26, "0")}`,
    anchor: { exact: "x", prefix: "", suffix: "" },
    author: "user",
    kind: "question",
    status: "open",
    thread: [{ author: "user", body: "hola", at: "2026-01-01T00:00:00.000Z" }],
    createdAt: "2026-01-01T00:00:00.000Z",
    range: { from: 0, to: 1 },
    ...extra,
  };
}

describe("clasificar y subrayados", () => {
  const abierto2 = comentario("B", { range: { from: 20, to: 25 }, kind: "challenge" });
  const abierto1 = comentario("A", { range: { from: 3, to: 9 } });
  const resuelto = comentario("C", { status: "resolved", range: { from: 30, to: 31 } });
  const huerfano = comentario("D", { status: "orphaned", range: null });
  const sinRango = comentario("E", { status: "open", range: null });
  const todos = [abierto2, resuelto, huerfano, abierto1, sinRango];

  it("separa abiertos con lugar, huérfanos y resueltos", () => {
    const { activos, huerfanos, resueltos } = clasificar(todos);
    expect(activos).toEqual([abierto1, abierto2]);
    expect(huerfanos).toEqual([huerfano, sinRango]);
    expect(resueltos).toEqual([resuelto]);
  });

  it("solo subraya los abiertos con rango", () => {
    expect(subrayados(todos)).toEqual([
      { id: abierto1.id, kind: "question", from: 3, to: 9 },
      { id: abierto2.id, kind: "challenge", from: 20, to: 25 },
    ]);
  });

  it("un resuelto con rango no se subraya y uno resuelto sin rango no es huérfano", () => {
    const sinLugar = comentario("F", { status: "resolved", range: null });
    expect(subrayados([resuelto, sinLugar])).toEqual([]);
    expect(clasificar([sinLugar]).huerfanos).toEqual([]);
  });
});

describe("aplicarEvento", () => {
  const base = comentario("A", {});

  it("comment.created agrega el comentario y reemplaza si ya existía", () => {
    const nuevo = comentario("B", {});
    const evento = { type: "comment.created", turnId: "t", comment: nuevo } as const;
    expect(aplicarEvento([base], evento)).toEqual([base, nuevo]);
    expect(aplicarEvento([base, nuevo], evento)).toEqual([base, nuevo]);
  });

  it("comment.replied agrega el mensaje al hilo correcto", () => {
    const mensaje = { author: "ai", body: "respuesta", at: "2026-01-02T00:00:00.000Z" };
    const otro = comentario("B", {});
    const resultado = aplicarEvento([base, otro], { type: "comment.replied", turnId: "t", commentId: base.id, message: mensaje });
    expect(resultado[0]?.thread).toHaveLength(2);
    expect(resultado[0]?.thread[1]).toEqual(mensaje);
    expect(resultado[1]).toBe(otro);
  });

  it("ignora otros eventos", () => {
    expect(aplicarEvento([base], { type: "text.delta", turnId: "t", text: "a" })).toEqual([base]);
  });
});
