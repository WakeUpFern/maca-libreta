"use client";

import { useEffect, useId, useState } from "react";
import { type BuddyStatus, getBuddyStatus } from "../api";
import { AVISO_JEV, avisoRouter, type CamposProactividad, type RouterElegido, textoUmbral, UMBRAL_MAX, UMBRAL_MIN } from "../proactividad";
import { Campo } from "./Campo";

type SeccionProactivaProps = {
  campos: CamposProactividad;
  alCambiar: (patch: Partial<CamposProactividad>) => void;
};

const ROUTERS: readonly { valor: RouterElegido; etiqueta: string }[] = [
  { valor: "laya", etiqueta: "Laya (local, en tu computadora)" },
  { valor: "jev", etiqueta: "Jev (servicio externo)" },
];

/** Pestaña «Maca proactiva» de Ajustes: interruptor, router, umbral y enfriamiento. */
export function SeccionProactiva({ campos, alCambiar }: SeccionProactivaProps) {
  const id = useId();
  const [estado, setEstado] = useState<BuddyStatus | null>(null);

  useEffect(() => {
    let vigente = true;
    setEstado(null);
    getBuddyStatus(campos.router).then(
      (respuesta) => {
        if (vigente) setEstado(respuesta);
      },
      () => undefined,
    );
    return () => {
      vigente = false;
    };
  }, [campos.router]);

  const aviso = campos.enabled ? avisoRouter(campos.router, estado) : null;

  return (
    <>
      <label className="ajuste-casilla">
        <input type="checkbox" checked={campos.enabled} onChange={(evento) => alCambiar({ enabled: evento.target.checked })} />
        <span>Que Maca intervenga cuando guardo un cambio</span>
      </label>
      <span className="campo-ayuda">
        Viene apagado. Encendido, Maca lee cada cambio guardado y decide si comenta o se calla. Si comenta, lo marca como suyo.
      </span>
      <fieldset className="ajuste-grupo" disabled={!campos.enabled}>
        <div className="campo">
          <label htmlFor={`${id}-router`} className="campo-etiqueta">
            Quién decide cuándo hablar
          </label>
          <select
            id={`${id}-router`}
            className="campo-control campo-select"
            value={campos.router}
            onChange={(evento) => alCambiar({ router: evento.target.value as RouterElegido })}
          >
            {ROUTERS.map((opcion) => (
              <option key={opcion.valor} value={opcion.valor}>
                {opcion.etiqueta}
              </option>
            ))}
          </select>
        </div>
        <div className="campo">
          <label htmlFor={`${id}-umbral`} className="campo-etiqueta">
            Cuánto habla Maca: <span data-testid="texto-umbral">{textoUmbral(campos.umbral)}</span>
          </label>
          <input
            id={`${id}-umbral`}
            className="ajuste-rango"
            type="range"
            min={UMBRAL_MIN}
            max={UMBRAL_MAX}
            step={0.01}
            value={campos.umbral}
            onChange={(evento) => alCambiar({ umbral: Number(evento.target.value) })}
          />
          <span className="ajuste-rango-extremos" aria-hidden="true">
            <span>Habla más</span>
            <span>Habla menos</span>
          </span>
        </div>
        <Campo
          etiqueta="Enfriamiento (minutos)"
          type="number"
          inputMode="numeric"
          min={0}
          max={1440}
          step={1}
          value={campos.enfriamiento}
          onChange={(evento) => alCambiar({ enfriamiento: evento.target.value })}
          ayuda="Lo mínimo que espera Maca entre dos intervenciones en la misma nota."
        />
      </fieldset>
      {campos.router === "jev" ? (
        <p className="barra-aviso barra-aviso-atencion" role="note" data-testid="aviso-jev">
          {AVISO_JEV}
        </p>
      ) : null}
      {aviso ? (
        <p className="barra-aviso barra-aviso-atencion" role="status" data-testid="aviso-router">
          {aviso}
        </p>
      ) : null}
    </>
  );
}
