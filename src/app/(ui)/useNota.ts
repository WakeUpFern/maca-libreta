"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { AiMode } from "../../core/schemas";
import { ApiError, getNote, saveNote, saveNoteOnLeave, type NoteDoc } from "./api";
import type { ComentarioVista } from "./comentarios";
import { type DibujoVista, dibujoDesdeServidor } from "./dibujos";

export const AUTOSAVE_DEBOUNCE_MS = 800;

export type Guardado = "guardado" | "pendiente" | "guardando" | "error";

export type CargaNota =
  | { fase: "cargando" }
  | { fase: "error"; mensaje: string }
  | { fase: "lista"; inicial: string; texto: string; version: number };

type Opciones = {
  path: string;
  alRecargarPorConflicto: () => void;
};

export function useNota({ path, alRecargarPorConflicto }: Opciones) {
  const [carga, setCarga] = useState<CargaNota>({ fase: "cargando" });
  const [guardado, setGuardado] = useState<Guardado>("guardado");
  const [mensajeError, setMensajeError] = useState<string | null>(null);
  const [comentarios, setComentarios] = useState<ComentarioVista[]>([]);
  const [dibujos, setDibujos] = useState<DibujoVista[]>([]);
  const [modo, setModo] = useState<AiMode>("comment");

  const version = useRef(0);
  const hash = useRef("");
  const ultimo = useRef("");
  const guardadoTexto = useRef("");
  const temporizador = useRef<ReturnType<typeof setTimeout> | null>(null);
  const enVuelo = useRef<Promise<void> | null>(null);
  const avisoConflicto = useRef(alRecargarPorConflicto);
  avisoConflicto.current = alRecargarPorConflicto;

  const cargar = useCallback(async () => {
    const nota = await getNote(path);
    hash.current = nota.hash;
    ultimo.current = nota.content;
    guardadoTexto.current = nota.content;
    setCarga({ fase: "lista", inicial: nota.content, texto: nota.content, version: ++version.current });
    setComentarios(nota.comments);
    setDibujos(nota.drawings.map(dibujoDesdeServidor));
    setModo(nota.settings.mode);
    setGuardado("guardado");
    setMensajeError(null);
  }, [path]);

  const sincronizar = useCallback(
    (nota: NoteDoc) => {
      setModo(nota.settings.mode);
      if (nota.content === ultimo.current) {
        setComentarios(nota.comments);
        setDibujos(nota.drawings.map(dibujoDesdeServidor));
      }
    },
    [],
  );

  /**
   * Trae la nota del servidor. Los rangos de los comentarios solo se aplican si el texto del servidor
   * es el del editor; si la IA escribió la nota y no hay cambios sin guardar, el editor toma el texto nuevo.
   */
  const refrescar = useCallback(async () => {
    const nota = await getNote(path);
    if (nota.hash !== hash.current && ultimo.current === guardadoTexto.current) {
      hash.current = nota.hash;
      ultimo.current = nota.content;
      guardadoTexto.current = nota.content;
      setCarga({ fase: "lista", inicial: nota.content, texto: nota.content, version: ++version.current });
      setComentarios(nota.comments);
      setDibujos(nota.drawings.map(dibujoDesdeServidor));
      setModo(nota.settings.mode);
      return;
    }
    sincronizar(nota);
  }, [path, sincronizar]);

  useEffect(() => {
    let vigente = true;
    setCarga({ fase: "cargando" });
    cargar().catch((error: unknown) => {
      if (!vigente) return;
      setCarga({
        fase: "error",
        mensaje: error instanceof ApiError ? error.message : "No pude abrir la nota. Vuelve a intentarlo.",
      });
    });
    return () => {
      vigente = false;
    };
  }, [cargar]);

  const guardarAhora = useCallback((): Promise<void> => {
    if (temporizador.current) {
      clearTimeout(temporizador.current);
      temporizador.current = null;
    }
    if (enVuelo.current) return enVuelo.current;
    if (ultimo.current === guardadoTexto.current) return Promise.resolve();

    const ciclo = (async () => {
      setGuardado("guardando");
      try {
        while (ultimo.current !== guardadoTexto.current) {
          const texto = ultimo.current;
          hash.current = await saveNote(path, texto, hash.current);
          guardadoTexto.current = texto;
        }
        setGuardado("guardado");
        setMensajeError(null);
        void getNote(path).then(sincronizar, () => undefined);
      } catch (error) {
        if (error instanceof ApiError && error.status === 409 && error.code === "hash_mismatch") {
          await cargar();
          avisoConflicto.current();
        } else {
          setGuardado("error");
          setMensajeError(
            error instanceof ApiError ? error.message : "No pude guardar la nota. Sigue escribiendo y lo intento de nuevo.",
          );
        }
      } finally {
        enVuelo.current = null;
      }
    })();
    enVuelo.current = ciclo;
    return ciclo;
  }, [path, cargar, sincronizar]);

  const alCambiar = useCallback(
    (texto: string) => {
      ultimo.current = texto;
      setCarga((actual) => (actual.fase === "lista" ? { ...actual, texto } : actual));
      setGuardado("pendiente");
      if (temporizador.current) clearTimeout(temporizador.current);
      temporizador.current = setTimeout(() => void guardarAhora(), AUTOSAVE_DEBOUNCE_MS);
    },
    [guardarAhora],
  );

  useEffect(() => {
    const alSalir = () => {
      if (ultimo.current !== guardadoTexto.current && !enVuelo.current) {
        saveNoteOnLeave(path, ultimo.current, hash.current);
      }
    };
    window.addEventListener("pagehide", alSalir);
    return () => {
      window.removeEventListener("pagehide", alSalir);
      void guardarAhora();
    };
  }, [path, guardarAhora]);

  return { carga, guardado, mensajeError, comentarios, setComentarios, dibujos, setDibujos, modo, alCambiar, guardarAhora, refrescar };
}
