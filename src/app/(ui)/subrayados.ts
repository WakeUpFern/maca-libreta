import { type Extension, StateEffect, StateField } from "@codemirror/state";
import { Decoration, type DecorationSet, EditorView } from "@codemirror/view";
import type { Subrayado } from "./comentarios";

export type EstadoSubrayados = { items: readonly Subrayado[]; activo: string | null };

export const fijarSubrayados = StateEffect.define<EstadoSubrayados>();

function construir({ items, activo }: EstadoSubrayados, largo: number): DecorationSet {
  const marcas = items
    .map((item) => ({ ...item, from: Math.max(0, item.from), to: Math.min(largo, item.to) }))
    .filter((item) => item.to > item.from)
    .map((item) =>
      Decoration.mark({
        class: `cm-comentario cm-comentario-${item.kind}${item.id === activo ? " cm-comentario-activo" : ""}`,
        attributes: { "data-comentario": item.id },
      }).range(item.from, item.to),
    );
  return Decoration.set(marcas, true);
}

const campo = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(decoraciones, transaccion) {
    let actuales = decoraciones.map(transaccion.changes);
    for (const efecto of transaccion.effects) {
      if (efecto.is(fijarSubrayados)) actuales = construir(efecto.value, transaccion.state.doc.length);
    }
    return actuales;
  },
  provide: (f) => EditorView.decorations.from(f),
});

/** Subrayados por tipo; siguen el texto mientras se escribe y se reemplazan con `fijarSubrayados`. */
export function extensionSubrayados(alClic: (id: string) => void): Extension {
  return [
    campo,
    EditorView.domEventHandlers({
      click(evento, vista) {
        if (!vista.state.selection.main.empty) return false;
        const destino = evento.target instanceof Element ? evento.target.closest("[data-comentario]") : null;
        const id = destino?.getAttribute("data-comentario");
        if (!id) return false;
        alClic(id);
        return false;
      },
    }),
  ];
}
