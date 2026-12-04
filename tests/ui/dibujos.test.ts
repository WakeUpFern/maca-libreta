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
  const creado = {
    type: "drawing.created",
    turnId: "t_1",
    drawingId: "d_A",
    anchor: ANCHOR,
    range: { from: 2, to: 6 },
    title: "Boceto",
    format: "html",
    content: "<p>hola</p>",
  } as const;

  it("arma el dibujo con su formato y su contenido", () => {
    const dibujos = aplicarEventoDibujo([], creado);
    expect(dibujos).toEqual([{ id: "d_A", title: "Boceto", range: { from: 2, to: 6 }, format: "html", content: "<p>hola</p>" }]);
  });

  it("reemplaza un drawing.created repetido y deja pasar los demás eventos", () => {
    const una = aplicarEventoDibujo([], creado);
    expect(aplicarEventoDibujo(una, creado)).toHaveLength(1);
    expect(aplicarEventoDibujo(una, { type: "text.delta", turnId: "t_1", text: "x" })).toEqual(una);
  });
});

describe("clasificarDibujos", () => {
  it("manda a huérfanos los dibujos sin rango", () => {
    const conLugar = dibujoDesdeServidor({ id: "d_A", title: "a", range: { from: 0, to: 4 }, format: "svg", content: "<svg/>" });
    const sinLugar = dibujoDesdeServidor({ id: "d_B", title: "b", range: null, format: "svg", content: "<svg/>" });
    expect(clasificarDibujos([conLugar, sinLugar])).toEqual({ conLugar: [conLugar], huerfanos: [sinLugar] });
  });
});
