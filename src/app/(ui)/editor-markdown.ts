import { HighlightStyle } from "@codemirror/language";
import { type Extension, RangeSetBuilder } from "@codemirror/state";
import { Decoration, type DecorationSet, type EditorView, MatchDecorator, ViewPlugin, type ViewUpdate } from "@codemirror/view";
import { tags } from "@lezer/highlight";

export const estiloMarkdown = HighlightStyle.define([
  { tag: tags.heading, fontWeight: "800", letterSpacing: "-0.01em" },
  { tag: tags.heading1, fontSize: "22px" },
  { tag: tags.heading2, fontSize: "18px" },
  { tag: tags.heading3, fontSize: "15.5px" },
  { tag: tags.strong, fontWeight: "800" },
  { tag: tags.emphasis, fontStyle: "italic" },
  { tag: tags.strikethrough, textDecoration: "line-through" },
  { tag: tags.link, color: "var(--maca-acento-texto)" },
  { tag: tags.url, color: "var(--maca-acento-texto)" },
  { tag: tags.monospace, fontFamily: "var(--maca-mono)", fontSize: "12.5px", background: "var(--maca-superficie-2)" },
  { tag: tags.quote, color: "var(--maca-tinta-2)" },
  { tag: tags.processingInstruction, color: "var(--maca-tinta-3)" },
]);

const marcaU = Decoration.mark({ class: "cm-md-u" });
const marcaEtiqueta = Decoration.mark({ class: "cm-md-marca" });

const subrayadoU = new MatchDecorator({
  regexp: /<u>(.*?)<\/u>/g,
  decorate(add, desde, hasta, coincidencia) {
    const contenido = coincidencia[1] ?? "";
    add(desde, desde + 3, marcaEtiqueta);
    if (contenido.length > 0) add(desde + 3, desde + 3 + contenido.length, marcaU);
    add(hasta - 4, hasta, marcaEtiqueta);
  },
});

const pluginU = ViewPlugin.fromClass(
  class {
    decoraciones: DecorationSet;
    constructor(vista: EditorView) {
      this.decoraciones = subrayadoU.createDeco(vista);
    }
    update(cambio: ViewUpdate) {
      this.decoraciones = subrayadoU.updateDeco(cambio, this.decoraciones);
    }
  },
  { decorations: (p) => p.decoraciones },
);

const lineaCita = Decoration.line({ class: "cm-md-cita" });

function lineasDeCita(vista: EditorView): DecorationSet {
  const constructor = new RangeSetBuilder<Decoration>();
  let ultima = -1;
  for (const { from, to } of vista.visibleRanges) {
    for (let pos = from; pos <= to; ) {
      const linea = vista.state.doc.lineAt(pos);
      if (linea.from > ultima && linea.text.startsWith(">")) constructor.add(linea.from, linea.from, lineaCita);
      ultima = Math.max(ultima, linea.from);
      pos = linea.to + 1;
    }
  }
  return constructor.finish();
}

const pluginCita = ViewPlugin.fromClass(
  class {
    decoraciones: DecorationSet;
    constructor(vista: EditorView) {
      this.decoraciones = lineasDeCita(vista);
    }
    update(cambio: ViewUpdate) {
      if (cambio.docChanged || cambio.viewportChanged) this.decoraciones = lineasDeCita(cambio.view);
    }
  },
  { decorations: (p) => p.decoraciones },
);

export const extensionMarkdownLegible: Extension = [pluginU, pluginCita];
