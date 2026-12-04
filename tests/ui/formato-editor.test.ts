import { EditorSelection, EditorState } from "@codemirror/state";
import { describe, expect, it } from "vitest";
import { type OrdenColor, type OrdenFormato, transaccionDeOrden } from "../../src/app/(ui)/formato-editor";
import { colorActivo } from "../../src/app/(ui)/formato-md";
import { FONDO_MARCATEXTOS, PALETA } from "../../src/app/(ui)/paleta-texto";

const CIAN = PALETA.find((c) => c.id === "cian")!;
const CORAL = PALETA.find((c) => c.id === "coral")!;

/** `[...]` marca la selección y `|` el cursor, como en formato-md.test.ts. */
function leer(marcado: string): EditorState {
  const desde = marcado.search(/[[|]/);
  const sinInicio = marcado.slice(0, desde) + marcado.slice(desde + 1);
  const hasta = marcado[desde] === "|" ? desde : sinInicio.indexOf("]");
  const doc = marcado[desde] === "|" ? sinInicio : sinInicio.slice(0, hasta) + sinInicio.slice(hasta + 1);
  return EditorState.create({ doc, selection: EditorSelection.single(desde, hasta) });
}

function marcar(estado: EditorState): string {
  const { from, to } = estado.selection.main;
  const doc = estado.doc.toString();
  if (from === to) return `${doc.slice(0, from)}|${doc.slice(from)}`;
  return `${doc.slice(0, from)}[${doc.slice(from, to)}]${doc.slice(to)}`;
}

function aplicar(marcado: string, ...ordenes: (OrdenFormato | OrdenColor)[]): string {
  let estado = leer(marcado);
  for (const orden of ordenes) estado = estado.update(transaccionDeOrden(estado, orden)).state;
  return marcar(estado);
}

const letra = (color: string | null): OrdenColor => ({ tipo: "letra", color });
const fondo = (color: string | null): OrdenColor => ({ tipo: "fondo", color });

describe("aplicar y quitar cada formato", () => {
  const casos: [OrdenFormato, string][] = [
    ["negrita", "a **[b]** c"],
    ["cursiva", "a *[b]* c"],
    ["subrayado", "a <u>[b]</u> c"],
    ["tachado", "a ~~[b]~~ c"],
    ["codigo", "a `[b]` c"],
    ["marcatextos", "a ==[b]== c"],
  ];
  for (const [orden, esperado] of casos) {
    it(`${orden} envuelve y, aplicado otra vez, se quita`, () => {
      expect(aplicar("a [b] c", orden)).toBe(esperado);
      expect(aplicar("a [b] c", orden, orden)).toBe("a [b] c");
    });
  }

  it("título 1 a 3 y texto normal", () => {
    expect(aplicar("ho|la", "titulo1")).toBe("# ho|la");
    expect(aplicar("ho|la", "titulo2")).toBe("## ho|la");
    expect(aplicar("ho|la", "titulo3")).toBe("### ho|la");
    expect(aplicar("## ho|la", "parrafo")).toBe("ho|la");
  });

  it("enlace", () => {
    expect(aplicar("ver [docs]", "enlace")).toBe("ver [docs]([url])");
  });

  it("quitar negrita a una palabra dentro de un tramo en negrita la deja fuera sin romper el resto", () => {
    expect(aplicar("**uno [dos] tres**", "negrita")).toBe("**uno **[dos]** tres**");
  });

  it("negrita sobre un texto que ya tiene negrita dentro no anida", () => {
    expect(aplicar("[a **b** c]", "negrita")).toBe("**[a b c]**");
  });

  it("el subrayado se quita con la selección que incluye las etiquetas", () => {
    expect(aplicar("[<u>b</u>]", "subrayado")).toBe("[b]");
  });
});

describe("color de letra", () => {
  it("envuelve con un span de la paleta", () => {
    expect(aplicar("a [b] c", letra(CIAN.letra))).toBe(`a <span style="color:${CIAN.letra}">[b]</span> c`);
  });

  it("aplicar color dos veces reemplaza el color, no anida", () => {
    expect(aplicar("a [b] c", letra(CIAN.letra), letra(CORAL.letra))).toBe(
      `a <span style="color:${CORAL.letra}">[b]</span> c`,
    );
  });

  it("reemplaza también si la selección incluye las etiquetas", () => {
    const doc = `[<span style="color:${CIAN.letra}">b</span>]`;
    expect(aplicar(doc, letra(CORAL.letra))).toBe(`<span style="color:${CORAL.letra}">[b]</span>`);
  });

  it("colorear parte de un tramo lo parte en tres sin anidar", () => {
    const doc = `<span style="color:${CIAN.letra}">uno [dos] tres</span>`;
    expect(aplicar(doc, letra(CORAL.letra))).toBe(
      `<span style="color:${CIAN.letra}">uno </span><span style="color:${CORAL.letra}">[dos]</span><span style="color:${CIAN.letra}"> tres</span>`,
    );
  });

  it("colorear un texto con colores dentro los reemplaza por uno", () => {
    const doc = `[a <span style="color:${CIAN.letra}">b</span> c]`;
    expect(aplicar(doc, letra(CORAL.letra))).toBe(`<span style="color:${CORAL.letra}">[a b c]</span>`);
  });

  it("sin color lo quita", () => {
    expect(aplicar("a [b] c", letra(CIAN.letra), letra(null))).toBe("a [b] c");
  });

  it("colorActivo lee el color del tramo", () => {
    expect(colorActivo(leer(`<span style="color:${CIAN.letra}">a[b]c</span>`), "letra")).toBe(CIAN.letra);
    expect(colorActivo(leer("a[b]c"), "letra")).toBeNull();
  });
});

describe("marcatextos", () => {
  it("amarillo se guarda como ==", () => {
    expect(aplicar("a [b] c", fondo(FONDO_MARCATEXTOS))).toBe("a ==[b]== c");
  });

  it("otro color de la paleta se guarda como mark con style", () => {
    expect(aplicar("a [b] c", fondo(CIAN.fondo))).toBe(`a <mark style="background-color:${CIAN.fondo}">[b]</mark> c`);
  });

  it("cambiar de amarillo a otro color reemplaza el ==", () => {
    expect(aplicar("a [b] c", fondo(FONDO_MARCATEXTOS), fondo(CIAN.fondo))).toBe(
      `a <mark style="background-color:${CIAN.fondo}">[b]</mark> c`,
    );
  });

  it("el atajo quita un marcatextos de color", () => {
    expect(aplicar("a [b] c", fondo(CIAN.fondo), "marcatextos")).toBe("a [b] c");
  });

  it("no confunde el color de letra con el marcatextos", () => {
    expect(aplicar("a [b] c", letra(CIAN.letra), fondo(FONDO_MARCATEXTOS))).toBe(
      `a <span style="color:${CIAN.letra}">==[b]==</span> c`,
    );
  });
});
