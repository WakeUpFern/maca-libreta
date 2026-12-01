import { useRef, type KeyboardEvent } from "react";

type Opcion<V extends string> = { valor: V; etiqueta: string };

type PestanasProps<V extends string> = {
  etiqueta: string;
  opciones: readonly Opcion<V>[];
  valor: V;
  alCambiar: (valor: V) => void;
};

export function Pestanas<V extends string>({ etiqueta, opciones, valor, alCambiar }: PestanasProps<V>) {
  const grupo = useRef<HTMLDivElement>(null);

  function alTeclear(evento: KeyboardEvent, indice: number) {
    const delta = evento.key === "ArrowRight" ? 1 : evento.key === "ArrowLeft" ? -1 : 0;
    if (delta === 0) return;
    evento.preventDefault();
    const siguiente = opciones[(indice + delta + opciones.length) % opciones.length];
    if (!siguiente) return;
    alCambiar(siguiente.valor);
    grupo.current?.querySelector<HTMLElement>(`[data-valor="${siguiente.valor}"]`)?.focus();
  }

  return (
    <div ref={grupo} className="pestanas" role="tablist" aria-label={etiqueta}>
      {opciones.map((opcion, indice) => (
        <button
          key={opcion.valor}
          type="button"
          role="tab"
          className="pestana"
          data-valor={opcion.valor}
          aria-selected={opcion.valor === valor}
          tabIndex={opcion.valor === valor ? 0 : -1}
          onClick={() => alCambiar(opcion.valor)}
          onKeyDown={(evento) => alTeclear(evento, indice)}
        >
          {opcion.etiqueta}
        </button>
      ))}
    </div>
  );
}
