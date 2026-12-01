"use client";

import { useCallback, useRef, useState } from "react";
import type { TurnAction, TurnEvent, TurnStatus } from "../../core/agent/events";
import { postTurn, TurnError } from "../../lib/turn-client";

export type EstadoTurno = {
  activo: boolean;
  accion: TurnAction | null;
  pasos: number;
  texto: string;
  razonamiento: string;
  inicio: number | null;
  /** Instante en que termina la espera pedida por el proveedor (rate.wait), o null. */
  esperaHasta: number | null;
};

export type ResultadoTurno = {
  accion: TurnAction;
  status: TurnStatus | null;
  error: string | null;
  texto: string;
  pasos: number;
  segundos: number;
};

export const SIN_TURNO: EstadoTurno = { activo: false, accion: null, pasos: 0, texto: "", razonamiento: "", inicio: null, esperaHasta: null };

type Opciones = {
  /** Se espera antes de abrir el turno (guardar la nota para que el servidor vea el mismo texto). */
  antes: () => Promise<void>;
  alEvento: (evento: TurnEvent) => void;
  /** Se espera antes de volver a habilitar la interfaz (aquí se refresca la nota). */
  alTerminar: (resultado: ResultadoTurno) => Promise<void>;
};

const MENSAJE_GENERICO = "El turno falló. Vuelve a intentarlo.";

export function useTurno(opciones: Opciones) {
  const [estado, setEstado] = useState<EstadoTurno>(SIN_TURNO);
  const actuales = useRef(opciones);
  actuales.current = opciones;
  const corriendo = useRef(false);
  const control = useRef<AbortController | null>(null);

  const lanzar = useCallback(async (url: string, cuerpo: unknown, accion: TurnAction): Promise<ResultadoTurno | null> => {
    if (corriendo.current) return null;
    corriendo.current = true;
    const inicio = Date.now();
    let texto = "";
    let razonamiento = "";
    let pasos = 0;
    let error: string | null = null;
    let status: TurnStatus | null = null;
    setEstado({ activo: true, accion, pasos: 0, texto: "", razonamiento: "", inicio, esperaHasta: null });
    try {
      await actuales.current.antes();
      const abort = new AbortController();
      control.current = abort;
      status = await postTurn(url, cuerpo, {
        signal: abort.signal,
        onEvent(evento) {
          if (evento.type === "rate.wait") {
            const esperaHasta = Date.now() + evento.seconds * 1000;
            setEstado((actual) => ({ ...actual, esperaHasta }));
          } else if (evento.type === "text.delta") {
            texto += evento.text;
            setEstado((actual) => ({ ...actual, texto, esperaHasta: null }));
          } else if (evento.type === "reasoning.delta") {
            razonamiento += evento.text;
            setEstado((actual) => ({ ...actual, razonamiento, esperaHasta: null }));
          } else if (evento.type === "tool.call") {
            pasos += 1;
            setEstado((actual) => ({ ...actual, pasos, esperaHasta: null }));
          } else if (evento.type === "error") {
            error = evento.message;
          }
          actuales.current.alEvento(evento);
        },
      });
    } catch (fallo) {
      error = fallo instanceof TurnError ? fallo.message : MENSAJE_GENERICO;
    } finally {
      control.current = null;
    }
    const resultado: ResultadoTurno = { accion, status, error, texto, pasos, segundos: (Date.now() - inicio) / 1000 };
    try {
      await actuales.current.alTerminar(resultado);
    } finally {
      corriendo.current = false;
      setEstado(SIN_TURNO);
    }
    return resultado;
  }, []);

  const detener = useCallback(() => control.current?.abort(), []);

  return { estado, lanzar, detener };
}
