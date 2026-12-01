import { type Extension, StateEffect, StateField } from "@codemirror/state";
import { Decoration, type DecorationSet, EditorView, WidgetType } from "@codemirror/view";
import { clasificarDibujos, type DibujoVista, finDeParrafo } from "./dibujos";
import { Lienzo, lienzoDe, type Registro } from "./lienzo-dibujo";

export const fijarDibujos = StateEffect.define<readonly DibujoVista[]>();

class DibujoWidget extends WidgetType {
  constructor(
    private readonly dibujo: DibujoVista,
    private readonly registro: Registro,
  ) {
    super();
  }

  eq(otro: DibujoWidget): boolean {
    return otro.dibujo === this.dibujo;
  }

  toDOM(): HTMLElement {
    return new Lienzo(this.registro, this.dibujo).raiz;
  }

  updateDOM(dom: HTMLElement): boolean {
    const lienzo = lienzoDe(dom);
    if (!lienzo || lienzo.id !== this.dibujo.id) return false;
    lienzo.actualizar(this.dibujo);
    return true;
  }

  get estimatedHeight(): number {
    return 200;
  }

  ignoreEvent(): boolean {
    return true;
  }
}

function construir(dibujos: readonly DibujoVista[], texto: string, registro: Registro): DecorationSet {
  const widgets = clasificarDibujos(dibujos).conLugar.flatMap((dibujo) =>
    dibujo.range
      ? [
          Decoration.widget({ widget: new DibujoWidget(dibujo, registro), block: true, side: 1 }).range(
            finDeParrafo(texto, dibujo.range.to),
          ),
        ]
      : [],
  );
  return Decoration.set(widgets, true);
}

/** Dibujos como widgets de bloque debajo de su párrafo; siguen el texto mientras se escribe. */
export function extensionDibujos(registro: Registro): Extension {
  return StateField.define<DecorationSet>({
    create: () => Decoration.none,
    update(decoraciones, transaccion) {
      let actuales = decoraciones.map(transaccion.changes);
      for (const efecto of transaccion.effects) {
        if (efecto.is(fijarDibujos)) actuales = construir(efecto.value, transaccion.state.doc.toString(), registro);
      }
      return actuales;
    },
    provide: (f) => EditorView.decorations.from(f),
  });
}
