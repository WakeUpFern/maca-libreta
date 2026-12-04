// @vitest-environment jsdom
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { EditorSelection, EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { afterEach, describe, expect, it } from "vitest";
import { extensionMarkdownLegible } from "../../src/app/(ui)/editor-markdown";

let vista: EditorView | null = null;

afterEach(() => {
  vista?.destroy();
  vista = null;
});

function abrir(doc: string, cursor: number): EditorView {
  vista = new EditorView({
    parent: document.body,
    state: EditorState.create({
      doc,
      selection: EditorSelection.cursor(cursor),
      extensions: [markdown({ base: markdownLanguage }), extensionMarkdownLegible],
    }),
  });
  return vista;
}

const visible = (v: EditorView) => v.contentDOM.textContent;

function mover(v: EditorView, cursor: number) {
  v.dispatch({ selection: EditorSelection.cursor(cursor) });
}

describe("vista en vivo", () => {
  it("con el cursor fuera, **hola** se ve sin asteriscos; con el cursor dentro, se ven", () => {
    const v = abrir("**hola** fin", 12);
    expect(visible(v)).toBe("hola fin");
    mover(v, 4);
    expect(visible(v)).toBe("**hola** fin");
  });

  it("el título oculta # fuera de su línea y lo muestra al entrar", () => {
    const v = abrir("# Título\notra", 13);
    expect(visible(v)).toBe("Títulootra");
    expect(v.contentDOM.querySelector(".cm-md-h1")?.textContent).toBe("Título");
    mover(v, 3);
    expect(visible(v)).toBe("# Títulootra");
  });

  it("al escribir «# » al inicio de línea, la línea ya es título", () => {
    const v = abrir("", 0);
    v.dispatch({ changes: { from: 0, insert: "# " }, selection: EditorSelection.cursor(2) });
    expect(v.contentDOM.querySelector(".cm-line")?.classList.contains("cm-md-h1")).toBe(true);
  });

  it("#Hola sin espacio no es título", () => {
    const v = abrir("#Hola\nx", 7);
    expect(v.contentDOM.querySelector(".cm-md-titulo")).toBeNull();
    expect(visible(v)).toBe("#Holax");
  });

  it("subrayado, color y marcatextos ocultan sus etiquetas y pintan el texto", () => {
    const doc = 'a <u>b</u> <span style="color:#00788a">c</span> ==d== e';
    const v = abrir(doc, doc.length);
    expect(visible(v)).toBe("a b c d e");
    expect(v.contentDOM.querySelector(".cm-md-u")?.textContent).toBe("b");
    const color = v.contentDOM.querySelector<HTMLElement>(".cm-md-color");
    expect(color?.textContent).toBe("c");
    expect(color?.style.color).toBe("rgb(0, 120, 138)");
    expect(v.contentDOM.querySelector(".cm-md-resaltado")?.textContent).toBe("d");
  });

  it("un color fuera de la paleta se queda como texto", () => {
    const doc = '<span style="color:#123456">c</span> x';
    const v = abrir(doc, doc.length);
    expect(visible(v)).toBe(doc);
  });

  it("el enlace muestra solo su texto con el cursor fuera", () => {
    const doc = "ver [docs](https://x.mx) ya";
    const v = abrir(doc, doc.length);
    expect(visible(v)).toBe("ver docs ya");
    mover(v, 6);
    expect(visible(v)).toBe(doc);
  });

  it("no toca lo que está dentro de código", () => {
    const doc = "`**a**` y `<u>b</u>` z";
    const v = abrir(doc, doc.length);
    expect(visible(v)).toBe("**a** y <u>b</u> z");
  });

  it("el texto del documento no cambia", () => {
    const doc = "# T\n**a** <u>b</u>";
    const v = abrir(doc, 0);
    mover(v, doc.length);
    expect(v.state.doc.toString()).toBe(doc);
  });
});
