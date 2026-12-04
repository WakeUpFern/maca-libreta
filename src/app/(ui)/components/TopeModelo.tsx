"use client";

import { useId } from "react";
import type { RouterConfig } from "../../../core/schemas";
import estilos from "./TopeModelo.module.css";

type Tope = RouterConfig["maxModel"];

const NIVELES: readonly { valor: Tope; etiqueta: string }[] = [
  { valor: "haiku", etiqueta: "Haiku" },
  { valor: "sonnet", etiqueta: "Sonnet" },
  { valor: "opus", etiqueta: "Opus" },
];

const ADVERTENCIA = "Opus gasta mucha más cuota de tu suscripción. Maca solo lo usará cuando la tarea de verdad lo amerite.";

type Props = { valor: Tope; alCambiar: (valor: Tope) => void };

/** Control deslizante de tres niveles que muestra el tope de modelo como un termómetro. */
export function TopeModelo({ valor, alCambiar }: Props) {
  const id = useId();
  const nivel = NIVELES.findIndex((opcion) => opcion.valor === valor);
  return (
    <div className="campo">
      <label htmlFor={id} className="campo-etiqueta">
        Modelo más inteligente que Maca puede usar sola
      </label>
      <div className={estilos.termometro} data-nivel={valor}>
        <div className={estilos.tubo} aria-hidden="true">
          <div className={estilos.mercurio} style={{ width: `${(nivel / (NIVELES.length - 1)) * 100}%` }} />
        </div>
        <input
          id={id}
          className={estilos.control}
          type="range"
          min={0}
          max={NIVELES.length - 1}
          step={1}
          value={nivel}
          aria-valuetext={NIVELES[nivel]?.etiqueta}
          onChange={(evento) => alCambiar(NIVELES[Number(evento.target.value)]?.valor ?? "sonnet")}
        />
        <div className={estilos.marcas} aria-hidden="true">
          {NIVELES.map((opcion, indice) => (
            <span key={opcion.valor} className={indice <= nivel ? estilos.marcaActiva : undefined}>
              {opcion.etiqueta}
            </span>
          ))}
        </div>
      </div>
      {valor === "opus" ? (
        <p className="campo-ayuda" role="note">
          {ADVERTENCIA}
        </p>
      ) : null}
    </div>
  );
}
