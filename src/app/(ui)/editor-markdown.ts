import { HighlightStyle, syntaxTree } from "@codemirror/language";
import type { EditorState, Extension, Line, SelectionRange } from "@codemirror/state";
import { Decoration, type DecorationSet, type EditorView, ViewPlugin, type ViewUpdate } from "@codemirror/view";
import { tags } from "@lezer/highlight";
import { enPaleta, FONDO_MARCATEXTOS } from "./paleta-texto";

export const estiloMarkdown = HighlightStyle.define([
  { tag: tags.heading, fontWeight: "800", letterSpacing: "-0.01em" },
  { tag: tags.strong, fontWeight: "800" },
  { tag: tags.emphasis, fontStyle: "italic" },
  { tag: tags.strikethrough, textDecoration: "line-through" },
  { tag: tags.link, color: "var(--maca-acento-texto)" },
  { tag: tags.url, color: "var(--maca-acento-texto)" },
  { tag: tags.monospace, fontFamily: "var(--maca-mono)", fontSize: "12.5px", background: "var(--maca-superficie-2)" },
  { tag: tags.quote, color: "var(--maca-tinta-2)" },
  { tag: tags.processingInstruction, color: "var(--maca-tinta-3)" },
]);

type Rango = { from: number; to: number };
type Nodo = ReturnType<ReturnType<typeof syntaxTree>["resolveInner"]>;

/** Lo que la vista en vivo pinta: marcadores ocultos, tramos con estilo y líneas de título o cita. */
export type VistaEnVivo = {
  ocultos: Rango[];
  tramos: (Rango & { clase: string; estilo?: string })[];
  lineas: { pos: number; clase: string }[];
};

const MARCAS_EN_LINEA: Record<string, string> = {
  Emphasis: "EmphasisMark",
  StrongEmphasis: "EmphasisMark",
  Strikethrough: "StrikethroughMark",
  InlineCode: "CodeMark",
};

const TITULOS: Record<string, string> = {
  ATXHeading1: "cm-md-titulo cm-md-h1",
  ATXHeading2: "cm-md-titulo cm-md-h2",
  ATXHeading3: "cm-md-titulo cm-md-h3",
};

const SIN_HTML = new Set(["InlineCode", "FencedCode", "CodeBlock", "CodeText"]);

type Patron = {
  regexp: RegExp;
  tramo: (coincidencia: RegExpMatchArray) => { clase: string; estilo?: string } | null;
};

const PATRONES: readonly Patron[] = [
  { regexp: /<u>(?<c>.*?)<\/u>/dg, tramo: () => ({ clase: "cm-md-u" }) },
  {
    regexp: /<span style="color:(?<color>#[0-9a-fA-F]{6})">(?<c>.*?)<\/span>/dg,
    tramo: (m) => colorPermitido("letra", m, (color) => `color:${color}`, "cm-md-color"),
  },
  {
    regexp: /<mark style="background-color:(?<color>#[0-9a-fA-F]{6})">(?<c>.*?)<\/mark>/dg,
    tramo: (m) => colorPermitido("fondo", m, (color) => `background-color:${color}`, "cm-md-resaltado"),
  },
  {
    regexp: /==(?<c>[^=](?:.*?[^=])?)==/dg,
    tramo: () => ({ clase: "cm-md-resaltado", estilo: `background-color:${FONDO_MARCATEXTOS}` }),
  },
];

function colorPermitido(
  tipo: "letra" | "fondo",
  coincidencia: RegExpMatchArray,
  estilo: (color: string) => string,
  clase: string,
): { clase: string; estilo: string } | null {
  const color = coincidencia.groups?.color?.toLowerCase();
  if (!color || !enPaleta(tipo, color)) return null;
  return { clase, estilo: estilo(color) };
}

function toca(seleccion: readonly SelectionRange[], from: number, to: number): boolean {
  return seleccion.some((r) => r.from <= to && r.to >= from);
}

function enLinea(seleccion: readonly SelectionRange[], linea: Line): boolean {
  return toca(seleccion, linea.from, linea.to);
}

/**
 * Calcula la vista en vivo de `visibles`: los marcadores de markdown se ocultan cuando ninguna
 * selección toca su tramo (o su línea, en los títulos). El texto del documento no cambia.
 */
export function vistaEnVivo(state: EditorState, visibles: readonly Rango[]): VistaEnVivo {
  const seleccion = state.selection.ranges;
  const arbol = syntaxTree(state);
  const resultado: VistaEnVivo = { ocultos: [], tramos: [], lineas: [] };

  const ocultarMarcas = (nodo: Nodo, marca: string) => {
    for (let hijo = nodo.firstChild; hijo; hijo = hijo.nextSibling) {
      if (hijo.name === marca) resultado.ocultos.push({ from: hijo.from, to: hijo.to });
    }
  };

  for (const { from, to } of visibles) {
    arbol.iterate({
      from,
      to,
      enter(nodo) {
        const titulo = TITULOS[nodo.name];
        if (titulo) {
          const linea = state.doc.lineAt(nodo.from);
          resultado.lineas.push({ pos: linea.from, clase: titulo });
          if (!enLinea(seleccion, linea)) {
            for (let hijo = nodo.node.firstChild; hijo; hijo = hijo.nextSibling) {
              if (hijo.name !== "HeaderMark") continue;
              const espacio = state.sliceDoc(hijo.to, hijo.to + 1) === " " ? 1 : 0;
              resultado.ocultos.push({ from: hijo.from, to: Math.min(hijo.to + espacio, linea.to) });
            }
          }
          return;
        }
        const marca = MARCAS_EN_LINEA[nodo.name];
        if (marca) {
          if (!toca(seleccion, nodo.from, nodo.to)) ocultarMarcas(nodo.node, marca);
          return nodo.name !== "InlineCode";
        }
        if (nodo.name === "Link") {
          const url = nodo.node.getChild("URL");
          const marcas = nodo.node.getChildren("LinkMark");
          const abre = marcas[0];
          const cierra = marcas[1];
          if (url && abre && cierra && !toca(seleccion, nodo.from, nodo.to)) {
            resultado.ocultos.push({ from: abre.from, to: abre.to }, { from: cierra.from, to: nodo.to });
          }
        }
        return undefined;
      },
    });

    for (let pos = from; pos <= to; ) {
      const linea = state.doc.lineAt(pos);
      if (!SIN_HTML.has(arbol.resolveInner(linea.from, 1).name)) htmlDeLinea(state, linea, seleccion, resultado);
      pos = linea.to + 1;
    }
  }
  return resultado;
}

function htmlDeLinea(state: EditorState, linea: Line, seleccion: readonly SelectionRange[], resultado: VistaEnVivo) {
  const arbol = syntaxTree(state);
  for (const { regexp, tramo } of PATRONES) {
    for (const coincidencia of linea.text.matchAll(regexp)) {
      const contenido = coincidencia.indices?.groups?.c;
      if (!contenido) continue;
      const inicio = linea.from + coincidencia.index;
      if (SIN_HTML.has(arbol.resolveInner(inicio, 1).name)) continue;
      const fin = inicio + coincidencia[0].length;
      const desde = linea.from + contenido[0];
      const hasta = linea.from + contenido[1];
      const estilo = tramo(coincidencia);
      if (estilo === null) continue;
      if (hasta > desde) resultado.tramos.push({ from: desde, to: hasta, ...estilo });
      if (!toca(seleccion, inicio, fin)) resultado.ocultos.push({ from: inicio, to: desde }, { from: hasta, to: fin });
    }
  }
}

const oculto = Decoration.replace({});

function decorar(vista: EditorView): DecorationSet {
  const { ocultos, tramos, lineas } = vistaEnVivo(vista.state, vista.visibleRanges);
  return Decoration.set(
    [
      ...lineas.map(({ pos, clase }) => Decoration.line({ class: clase }).range(pos)),
      ...tramos.map(({ from, to, clase, estilo }) =>
        Decoration.mark({ class: clase, attributes: estilo ? { style: estilo } : undefined }).range(from, to),
      ),
      ...ocultos.filter(({ from, to }) => to > from).map(({ from, to }) => oculto.range(from, to)),
    ],
    true,
  );
}

const pluginEnVivo = ViewPlugin.fromClass(
  class {
    decoraciones: DecorationSet;
    constructor(vista: EditorView) {
      this.decoraciones = decorar(vista);
    }
    update(cambio: ViewUpdate) {
      if (
        cambio.docChanged ||
        cambio.selectionSet ||
        cambio.viewportChanged ||
        syntaxTree(cambio.state) !== syntaxTree(cambio.startState)
      ) {
        this.decoraciones = decorar(cambio.view);
      }
    }
  },
  { decorations: (p) => p.decoraciones },
);

const lineaCita = Decoration.line({ class: "cm-md-cita" });

function lineasDeCita(vista: EditorView): DecorationSet {
  const lineas: ReturnType<typeof lineaCita.range>[] = [];
  let ultima = -1;
  for (const { from, to } of vista.visibleRanges) {
    for (let pos = from; pos <= to; ) {
      const linea = vista.state.doc.lineAt(pos);
      if (linea.from > ultima && linea.text.startsWith(">")) lineas.push(lineaCita.range(linea.from));
      ultima = Math.max(ultima, linea.from);
      pos = linea.to + 1;
    }
  }
  return Decoration.set(lineas);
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

export const extensionMarkdownLegible: Extension = [pluginEnVivo, pluginCita];
