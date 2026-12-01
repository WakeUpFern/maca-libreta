import { describe, expect, it } from "vitest";
import { checkLayout, layoutFeedback, textBox } from "../../src/core/svg-layout";
import { sanitizeSvg } from "../../src/core/svg-sanitize";

function layout(body: string, height = 200) {
  const clean = sanitizeSvg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 ${height}">${body}</svg>`);
  if (!clean.ok) throw new Error(clean.code);
  return checkLayout(clean.svg);
}

const codes = (body: string, height?: number) => layout(body, height).map((issue) => issue.code);

describe("textBox", () => {
  it("start empieza en x, middle centra y end termina en x", () => {
    expect(textBox(100, 50, "abcd", 10, "start")).toEqual({ x: 100, y: 42, width: 23.2, height: 10 });
    expect(textBox(100, 50, "abcd", 10, "middle")).toEqual({ x: 88.4, y: 42, width: 23.2, height: 10 });
    expect(textBox(100, 50, "abcd", 10, "end")).toEqual({ x: 76.8, y: 42, width: 23.2, height: 10 });
  });
});

const BOX = (x: number) => `<path d="M${x} 60 H${x + 100} V120 H${x} Z" stroke="currentColor"/>`;

describe("checkLayout", () => {
  it("el caso real reporta encimado, fuera del lienzo y trazo sobre texto", () => {
    const body = `
      <text x="120" y="40" font-size="20">Datos de entrada</text>
      <text x="560" y="40" font-size="20">Entrenar</text>
      <text x="580" y="40" font-size="20">Predecir</text>
      <line x1="0" y1="36" x2="300" y2="36" stroke="currentColor"/>
      <circle cx="560" cy="190" r="30" stroke="currentColor"/>
      <text x="520" y="200" font-size="20">Modelo IA</text>`;
    const issues = layout(body, 300);
    const found = issues.map((issue) => issue.code);
    expect(found).toContain("text_overlap");
    expect(found).toContain("out_of_bounds");
    expect(found).toContain("text_over_stroke");
    expect(issues).toContainEqual({ code: "text_overlap", texts: ["Entrenar", "Predecir"] });
    expect(issues).toContainEqual({ code: "text_over_stroke", text: "Modelo IA", element: "circle" });
  });

  it("un diagrama limpio de 4 cajas y 3 flechas no tiene problemas", () => {
    const boxes = [24, 184, 344, 504].map(BOX).join("");
    const arrows = [136, 296, 456].map((x) => `<line x1="${x + 8}" y1="90" x2="${x + 40}" y2="90" stroke="currentColor"/>`).join("");
    const labels = [24, 184, 344, 504].map((x) => `<text x="${x + 50}" y="95" text-anchor="middle">Paso</text>`).join("");
    expect(layout(boxes + arrows + labels)).toEqual([]);
  });

  it("un path solo con comandos relativos no produce out_of_bounds", () => {
    expect(codes(`<path d="m900 900 l50 50"/>${BOX(24)}${BOX(184)}${BOX(344)}`)).toEqual([]);
  });

  it("un texto dentro de un círculo sin tocar el contorno no produce text_over_stroke", () => {
    const body = `<circle cx="320" cy="100" r="60" stroke="currentColor"/><text x="320" y="105" text-anchor="middle">Modelo</text>${BOX(24)}${BOX(504)}`;
    expect(codes(body)).toEqual([]);
  });

  it("un trazo lejos del texto no lo marca", () => {
    const body = `<line x1="0" y1="150" x2="600" y2="150" stroke="currentColor"/><text x="100" y="40">Hola</text>${BOX(24)}${BOX(504)}`;
    expect(codes(body)).toEqual([]);
  });

  it("marca elementos que se salen por abajo", () => {
    expect(codes(`<circle cx="320" cy="190" r="30" stroke="currentColor"/>${BOX(24)}${BOX(184)}${BOX(344)}`)).toEqual(["out_of_bounds"]);
  });

  it("too_sparse con 3 elementos", () => {
    expect(layout(`${BOX(24)}${BOX(184)}${BOX(344)}`)).toEqual([{ code: "too_sparse", drawables: 3 }]);
  });
});

describe("layoutFeedback", () => {
  it("menciona el contenido de los textos y una acción", () => {
    const message = layoutFeedback([
      { code: "text_overlap", texts: ["Entrenar", "Predecir"] },
      { code: "out_of_bounds", element: 'text "Predecir"', box: { x: 580, y: 24, width: 92.8, height: 20 } },
      { code: "text_over_stroke", text: "Modelo IA", element: "line" },
      { code: "too_sparse", drawables: 3 },
    ]);
    const lines = message.split("\n");
    expect(lines).toHaveLength(4);
    expect(lines[0]).toBe('"Entrenar" y "Predecir" se enciman. Sepáralos al menos 24 px o acorta las etiquetas.');
    expect(lines[1]).toBe('"Predecir" se sale del lienzo (x de 580 a 673, el ancho es 640). Muévelo dentro de 24–616.');
    expect(lines[2]).toContain('"Modelo IA"');
    expect(lines[2]).toContain("Mueve la etiqueta");
    expect(lines[3]).toContain("solo 3 elementos");
  });
});
