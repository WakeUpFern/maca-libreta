import { type Extension, StateEffect, StateField } from "@codemirror/state";
import { Decoration, type DecorationSet, EditorView, WidgetType } from "@codemirror/view";
import { clasificarDibujos, type DibujoVista, finDeParrafo } from "./dibujos";
import { Lienzo, lienzoDe } from "./lienzo-dibujo";

export const fijarDibujos = StateEffect.define<readonly DibujoVista[]>();

class DibujoWidget extends WidgetType {
  constructor(private readonly dibujo: DibujoVista) {
    super();
  }

  eq(otro: DibujoWidget): boolean {
    return otro.dibujo === this.dibujo;
  }

  toDOM(): HTMLElement {
    return new Lienzo(this.dibujo).raiz;
  }

  updateDOM(dom: HTMLElement): boolean {
    const lienzo = lienzoDe(dom);
    if (!lienzo || lienzo.id !== this.dibujo.id) return false;
    lienzo.actualizar(this.dibujo);
    return true;
  }

  destroy(dom: HTMLElement): void {
    lienzoDe(dom)?.destruir();
  }

  get estimatedHeight(): number {
    return 200;
  }

  ignoreEvent(): boolean {
    return true;
  }
}

function construir(dibujos: readonly DibujoVista[], texto: string): DecorationSet {
  const widgets = clasificarDibujos(dibujos).conLugar.flatMap((dibujo) =>
    dibujo.range
      ? [
          Decoration.widget({ widget: new DibujoWidget(dibujo), block: true, side: 1 }).range(
            finDeParrafo(texto, dibujo.range.to),
          ),
        ]
      : [],
  );
  return Decoration.set(widgets, true);
}

/** Dibujos como widgets de bloque debajo de su párrafo; siguen el texto mientras se escribe. */
export function extensionDibujos(): Extension {
  return StateField.define<DecorationSet>({
    create: () => Decoration.none,
    update(decoraciones, transaccion) {
      let actuales = decoraciones.map(transaccion.changes);
      for (const efecto of transaccion.effects) {
        if (efecto.is(fijarDibujos)) actuales = construir(efecto.value, transaccion.state.doc.toString());
      }
      return actuales;
    },
    provide: (f) => EditorView.decorations.from(f),
  });
}
