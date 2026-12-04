"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { BuddyDecisionEventSchema, type TurnEvent, TurnEventSchema } from "../../core/agent/events";
import type { Range } from "../../core/schemas";
import { rangoCambiado } from "./rango";

/** Lo que dura como mínimo «Maca está leyendo…» para que un turno rápido no parpadee. */
export const LECTURA_MINIMA_MS = 1500;
/** Si el turno nunca avisa que terminó (por ejemplo, otro turno ocupaba la nota), la marca se quita sola. */
export const LECTURA_MAXIMA_MS = 60_000;

const TIPOS_TURNO: readonly string[] = TurnEventSchema.options.map((opcion) => opcion.shape.type.value);

type Opciones = {
  path: string;
  leerTexto: () => string;
  alEventoTurno: (evento: TurnEvent) => void;
  alTerminarTurno: () => void;
};

export type EstadoBuddy = {
  leyendo: boolean;
  rango: Range | null;
};

/** Escucha `GET /api/buddy/events?path=`: los turnos que Maca lanza por su cuenta tras un cambio guardado. */
export function useBuddy({ path, leerTexto, alEventoTurno, alTerminarTurno }: Opciones): EstadoBuddy {
  const [leyendo, setLeyendo] = useState(false);
  const [rango, setRango] = useState<Range | null>(null);

  const callbacks = useRef({ leerTexto, alEventoTurno, alTerminarTurno });
  callbacks.current = { leerTexto, alEventoTurno, alTerminarTurno };
  const base = useRef<string | null>(null);
  const desde = useRef(0);
  const temporizador = useRef<ReturnType<typeof setTimeout> | null>(null);

  const limpiarTemporizador = useCallback(() => {
    if (temporizador.current) clearTimeout(temporizador.current);
    temporizador.current = null;
  }, []);

  const dejarDeLeer = useCallback(() => {
    limpiarTemporizador();
    setLeyendo(false);
    setRango(null);
  }, [limpiarTemporizador]);

  useEffect(() => {
    dejarDeLeer();
    base.current = callbacks.current.leerTexto();
    const fuente = new EventSource(`/api/buddy/events?path=${encodeURIComponent(path)}`);

    const empezarALeer = (actualizarBase: boolean) => {
      const actual = callbacks.current.leerTexto();
      const cambio = base.current === null ? null : rangoCambiado(base.current, actual);
      if (actualizarBase) base.current = actual;
      limpiarTemporizador();
      desde.current = Date.now();
      setRango(cambio);
      setLeyendo(true);
      temporizador.current = setTimeout(dejarDeLeer, LECTURA_MAXIMA_MS);
    };

    const alLeer = () => empezarALeer(false);

    const alDecidir = (crudo: MessageEvent<string>) => {
      const analizado = BuddyDecisionEventSchema.safeParse(JSON.parse(crudo.data));
      if (analizado.success && !analizado.data.intervene) dejarDeLeer();
    };

    const alTurno = (crudo: MessageEvent<string>) => {
      const analizado = TurnEventSchema.safeParse(JSON.parse(crudo.data));
      if (!analizado.success) return;
      const evento = analizado.data;
      if (evento.type === "turn.start") {
        empezarALeer(true);
      }
      callbacks.current.alEventoTurno(evento);
      if (evento.type !== "turn.end") return;
      callbacks.current.alTerminarTurno();
      limpiarTemporizador();
      temporizador.current = setTimeout(dejarDeLeer, Math.max(0, LECTURA_MINIMA_MS - (Date.now() - desde.current)));
    };

    for (const tipo of TIPOS_TURNO) fuente.addEventListener(tipo, alTurno as EventListener);
    fuente.addEventListener("buddy.reading", alLeer);
    fuente.addEventListener("buddy.decision", alDecidir as EventListener);
    return () => {
      fuente.close();
      limpiarTemporizador();
    };
  }, [path, dejarDeLeer, limpiarTemporizador]);

  return { leyendo, rango };
}
