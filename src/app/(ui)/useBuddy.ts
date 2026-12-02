"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { BuddyDecisionEventSchema, type TurnEvent, TurnEventSchema } from "../../core/agent/events";
import type { Range } from "../../core/schemas";
import { getBuddyDecisions, getConfig } from "./api";
import { agregarDecision, type DecisionLista, EVENTO_CONFIG, rangoCambiado } from "./proactividad";

/** Lo que dura como mínimo «Maca está leyendo…» para que un turno rápido no parpadee. */
export const LECTURA_MINIMA_MS = 1500;
/** Si el turno nunca avisa que terminó (por ejemplo, otro turno ocupaba la nota), la marca se quita sola. */
export const LECTURA_MAXIMA_MS = 60_000;

const TIPOS_TURNO: readonly string[] = TurnEventSchema.options.map((opcion) => opcion.shape.type.value);

type Opciones = {
  path: string;
  /** `AppConfig.buddy.enabled`: con false no se abre el canal ni se muestra nada. */
  activo: boolean;
  leerTexto: () => string;
  alEventoTurno: (evento: TurnEvent) => void;
  alTerminarTurno: () => void;
};

export type EstadoBuddy = {
  leyendo: boolean;
  rango: Range | null;
  decisiones: readonly DecisionLista[];
  /** Comentarios que Maca dejó por su cuenta, también los de sesiones anteriores. */
  proactivos: ReadonlySet<string>;
};

/** Escucha `GET /api/buddy/events?path=` mientras la proactividad esté encendida. */
export function useBuddy({ path, activo, leerTexto, alEventoTurno, alTerminarTurno }: Opciones): EstadoBuddy {
  const [leyendo, setLeyendo] = useState(false);
  const [rango, setRango] = useState<Range | null>(null);
  const [decisiones, setDecisiones] = useState<readonly DecisionLista[]>([]);
  const [proactivos, setProactivos] = useState<ReadonlySet<string>>(new Set());

  const callbacks = useRef({ leerTexto, alEventoTurno, alTerminarTurno });
  callbacks.current = { leerTexto, alEventoTurno, alTerminarTurno };
  const base = useRef<string | null>(null);
  const desde = useRef(0);
  const temporizador = useRef<ReturnType<typeof setTimeout> | null>(null);
  const contador = useRef(0);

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
    let vigente = true;
    setProactivos(new Set());
    getBuddyDecisions(path).then(
      (historial) => {
        if (!vigente) return;
        setProactivos((actuales) => new Set([...actuales, ...historial.flatMap((registro) => registro.commentIds)]));
      },
      () => undefined,
    );
    return () => {
      vigente = false;
    };
  }, [path]);

  useEffect(() => {
    setDecisiones([]);
    dejarDeLeer();
    base.current = null;
    if (!activo) return;
    base.current = callbacks.current.leerTexto();
    const fuente = new EventSource(`/api/buddy/events?path=${encodeURIComponent(path)}`);

    const alDecidir = (crudo: MessageEvent<string>) => {
      const analizado = BuddyDecisionEventSchema.safeParse(JSON.parse(crudo.data));
      if (!analizado.success) return;
      const decision = analizado.data;
      const actual = callbacks.current.leerTexto();
      const cambio = base.current === null ? null : rangoCambiado(base.current, actual);
      base.current = actual;
      contador.current += 1;
      setDecisiones((lista) =>
        agregarDecision(lista, {
          id: `${Date.now()}-${contador.current}`,
          at: new Date().toISOString(),
          intervene: decision.intervene,
          how: decision.how,
          confidence: decision.confidence,
          reason: decision.reason,
        }),
      );
      if (!decision.intervene || decision.how === "callar") return;
      limpiarTemporizador();
      desde.current = Date.now();
      setRango(cambio);
      setLeyendo(true);
      temporizador.current = setTimeout(dejarDeLeer, LECTURA_MAXIMA_MS);
    };

    const alTurno = (crudo: MessageEvent<string>) => {
      const analizado = TurnEventSchema.safeParse(JSON.parse(crudo.data));
      if (!analizado.success) return;
      const evento = analizado.data;
      if (evento.type === "comment.created") {
        setProactivos((actuales) => new Set(actuales).add(evento.comment.id));
      }
      callbacks.current.alEventoTurno(evento);
      if (evento.type !== "turn.end") return;
      callbacks.current.alTerminarTurno();
      limpiarTemporizador();
      temporizador.current = setTimeout(dejarDeLeer, Math.max(0, LECTURA_MINIMA_MS - (Date.now() - desde.current)));
    };

    fuente.addEventListener("buddy.decision", alDecidir as EventListener);
    for (const tipo of TIPOS_TURNO) fuente.addEventListener(tipo, alTurno as EventListener);
    return () => {
      fuente.close();
      limpiarTemporizador();
    };
  }, [path, activo, dejarDeLeer, limpiarTemporizador]);

  return { leyendo: activo && leyendo, rango: activo ? rango : null, decisiones: activo ? decisiones : [], proactivos };
}

/** `AppConfig.buddy.enabled`, releído cuando Ajustes guarda. Mientras carga, o si falla, la proactividad cuenta como apagada. */
export function useProactividadActiva(): boolean {
  const [activa, setActiva] = useState(false);
  useEffect(() => {
    let vigente = true;
    const leer = () => {
      getConfig().then(
        (config) => {
          if (vigente) setActiva(config.buddy.enabled);
        },
        () => undefined,
      );
    };
    leer();
    window.addEventListener(EVENTO_CONFIG, leer);
    return () => {
      vigente = false;
      window.removeEventListener(EVENTO_CONFIG, leer);
    };
  }, []);
  return activa;
}
