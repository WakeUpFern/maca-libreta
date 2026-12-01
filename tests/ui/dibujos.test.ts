import { describe, expect, it } from "vitest";
import {
  aplicarEventoDibujo,
  clasificarDibujos,
  dibujoDesdeServidor,
  finDeParrafo,
  type DibujoVista,
} from "../../src/app/(ui)/dibujos";

const ANCHOR = { exact: "x", prefix: "", suffix: "" };

describe("finDeParrafo", () => {
  const texto = "# Plan\n\nLa memoria vive.\nOtra línea.\n\nSegundo párrafo.\n";

  it("va al final del último renglón del párrafo que contiene la posición", () => {
    const fin = finDeParrafo(texto, texto.indexOf("memoria") + 3);
    expect(texto.slice(0, fin)).toBe("# Plan\n\nLa memoria vive.\nOtra línea.");
  });

  it("en el último párrafo sin salto final llega al fin del texto", () => {
    expect(finDeParrafo("uno\n\ndos", 5)).toBe(8);
  });

  it("acota posiciones fuera del texto", () => {
    expect(finDeParrafo("hola", 99)).toBe(4);
    expect(finDeParrafo("hola", -3)).toBe(4);
  });
});

describe("eventos de dibujo", () => {
  const inicio = {
    type: "drawing.start",
    turnId: "t_1",
    drawingId: "d_A",
    anchor: ANCHOR,
    range: { from: 2, to: 6 },
    title: "Boceto",
  } as const;

  it("arma el dibujo con sus elementos en orden de índice", () => {
    let dibujos: DibujoVista[] = [];
    dibujos = aplicarEventoDibujo(dibujos, inicio);
    dibujos = aplicarEventoDibujo(dibujos, { type: "drawing.element", turnId: "t_1", drawingId: "d_A", index: 0, element: "<path/>" });
    dibujos = aplicarEventoDibujo(dibujos, { type: "drawing.element", turnId: "t_1", drawingId: "d_A", index: 1, element: "<circle/>" });
    expect(dibujos).toHaveLength(1);
    expect(dibujos[0]).toMatchObject({ id: "d_A", animar: true, svg: null, elementos: ["<path/>", "<circle/>"] });
  });

  it("ignora elementos de un dibujo desconocido y reemplaza un start repetido", () => {
    expect(aplicarEventoDibujo([], { type: "drawing.element", turnId: "t_1", drawingId: "d_Z", index: 0, element: "<path/>" })).toEqual([]);
    const una = aplicarEventoDibujo([], inicio);
    expect(aplicarEventoDibujo(una, inicio)).toHaveLength(1);
  });
});

describe("clasificarDibujos", () => {
  it("manda a huérfanos los dibujos sin rango", () => {
    const conLugar = dibujoDesdeServidor({ id: "d_A", title: "a", range: { from: 0, to: 4 }, svg: "<svg/>" });
    const sinLugar = dibujoDesdeServidor({ id: "d_B", title: "b", range: null, svg: "<svg/>" });
    expect(clasificarDibujos([conLugar, sinLugar])).toEqual({ conLugar: [conLugar], huerfanos: [sinLugar] });
  });
});
