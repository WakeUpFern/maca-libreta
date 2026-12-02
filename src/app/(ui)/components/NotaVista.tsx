"use client";

import { Brain, History, MessageSquare, Pencil, Sparkles, SlidersHorizontal, Trash2 } from "lucide-react";
import { useCallback, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { TurnEvent } from "../../../core/agent/events";
import { textoPeticiones } from "../../../lib/peticiones";
import {
  ApiError,
  applyUrl,
  deleteNote,
  markUnhelpful,
  renameNote,
  reopenComment,
  replyComment,
  replyWithAiUrl,
  resolveComment,
} from "../api";
import { aplicarEvento, subrayados as calcularSubrayados, type Subrayado } from "../comentarios";
import { aplicarEventoDibujo, clasificarDibujos } from "../dibujos";
import type { Registro } from "../lienzo-dibujo";
import { carpetaDe, contextoLeido, type ContextoLeido, textoContextoLeido } from "../contexto";
import { noteTitle, toNotePath } from "../tree";
import { useNota, type Guardado } from "../useNota";
import { useBuddy, useProactividadActiva } from "../useBuddy";
import { useTurno, type ResultadoTurno } from "../useTurno";
import type { Aviso } from "./AvisoFlotante";
import { AjustesNota } from "./AjustesNota";
import { Boton } from "./Boton";
import { Campo } from "./Campo";
import type { MensajeChat } from "./ChatNota";
import { DibujosHuerfanos } from "./DibujosHuerfanos";
import { Dialogo } from "./Dialogo";
import { Editor } from "./Editor";
import { EncabezadoVista } from "./EncabezadoVista";
import { EstadoVacio } from "./EstadoVacio";
import { MenuMas } from "./MenuMas";
import { PanelHistorial } from "./PanelHistorial";
import { MenuSeleccion, type AccionSeleccion } from "./MenuSeleccion";
import { PanelComentarios } from "./PanelComentarios";
import { Marca } from "./Marca";
import { Pestanas } from "./Pestanas";
import { VistaPrevia } from "./VistaPrevia";

type Modo = "editar" | "previa";

const MODOS = [
  { valor: "editar", etiqueta: "Editar" },
  { valor: "previa", etiqueta: "Vista previa" },
] as const;

const TEXTO_GUARDADO: Record<Guardado, string> = {
  guardado: "Guardado",
  pendiente: "Sin guardar",
  guardando: "Guardando…",
  error: "No se pudo guardar",
};

function quitarUna(ids: readonly string[], id: string): readonly string[] {
  const indice = ids.indexOf(id);
  return indice < 0 ? ids : [...ids.slice(0, indice), ...ids.slice(indice + 1)];
}

type NotaVistaProps = {
  path: string;
  alAvisar: (aviso: Aviso) => void;
  alRenombrar: (nuevoPath: string) => void;
  alBorrar: () => void;
  alAlternarPanel: () => void;
  alAbrirPanel: () => void;
  alVerMemoria: (carpeta: string) => void;
  panelAbierto: boolean;
  anfitrionPanel: HTMLElement | null;
};

export function NotaVista({
  path,
  alAvisar,
  alRenombrar,
  alBorrar,
  alAlternarPanel,
  alAbrirPanel,
  alVerMemoria,
  panelAbierto,
  anfitrionPanel,
}: NotaVistaProps) {
  const [modo, setModo] = useState<Modo>("editar");
  const [dialogo, setDialogo] = useState<"renombrar" | "borrar" | null>(null);
  const [nombre, setNombre] = useState("");
  const [errorDialogo, setErrorDialogo] = useState<string | null>(null);
  const [trabajando, setTrabajando] = useState(false);
  const [seleccionado, setSeleccionado] = useState<string | null>(null);
  const [irA, setIrA] = useState<{ from: number; nonce: number } | null>(null);
  const [vistaEnVivo, setVistaEnVivo] = useState<string | null>(null);
  const [claveMenu, setClaveMenu] = useState(0);
  const [mensajesChat, setMensajesChat] = useState<MensajeChat[]>([]);
  const [historialAbierto, setHistorialAbierto] = useState(false);
  const registroDibujos = useRef<Registro>(new Map());
  const [ajustesAbierto, setAjustesAbierto] = useState(false);
  const [uso, setUso] = useState<{ entrada: number | null; salida: number | null; peticiones: number | null } | null>(null);
  const [contexto, setContexto] = useState<ContextoLeido | null>(null);
  const [enVuelo, setEnVuelo] = useState<readonly string[]>([]);
  const colaComentarios = useRef<Promise<unknown>>(Promise.resolve());

  const titulo = noteTitle(path);
  const { carga, guardado, mensajeError, comentarios, setComentarios, dibujos, setDibujos, modo: modoNota, alCambiar, guardarAhora, refrescar } = useNota({
    path,
    alRecargarPorConflicto: () =>
      alAvisar({ texto: `«${titulo}» cambió en tu carpeta. Cargué la versión nueva.`, tipo: "error" }),
  });

  const alEvento = useCallback(
    (evento: TurnEvent) => {
      if (evento.type === "comment.created" || evento.type === "comment.replied") {
        setComentarios((actuales) => aplicarEvento(actuales, evento));
      } else if (evento.type === "drawing.start" || evento.type === "drawing.element") {
        setDibujos((actuales) => aplicarEventoDibujo(actuales, evento));
      } else if (evento.type === "note.preview") {
        setVistaEnVivo(evento.content);
      } else if (evento.type === "turn.start") {
        setUso(null);
        setContexto(null);
      } else if (evento.type === "context.loaded") {
        setContexto(contextoLeido(evento));
      } else if (evento.type === "memory.updated") {
        alAvisar({ texto: "Maca actualizó lo que recuerda de esta carpeta.", tipo: "listo" });
      } else if (evento.type === "usage") {
        setUso({ entrada: evento.inputTokens, salida: evento.outputTokens, peticiones: null });
      } else if (evento.type === "turn.end" && evento.requests !== undefined) {
        const peticiones = evento.requests;
        setUso((actual) => ({ entrada: actual?.entrada ?? null, salida: actual?.salida ?? null, peticiones }));
      }
    },
    [setComentarios, setDibujos, alAvisar],
  );

  const alTerminar = useCallback(
    async ({ accion, status, error, texto, pasos, segundos }: ResultadoTurno) => {
      try {
        await refrescar();
      } catch {
        alAvisar({ texto: "No pude actualizar la nota después del turno. Recarga la página.", tipo: "error" });
      }
      setVistaEnVivo(null);
      if (accion === "chat") {
        setMensajesChat((actuales) => [...actuales, { rol: "ia", texto, pasos, segundos, ...(error ? { error } : {}) }]);
      } else if (error) {
        alAvisar({ texto: error, tipo: "error" });
      }
      if (status === "aborted") alAvisar({ texto: "Detuviste el turno. No se guardó ningún cambio de la IA.", tipo: "listo" });
      else if (status === "noop" && !error) {
        alAvisar({ texto: accion === "think" ? "Maca leyó y no tiene nada que agregar." : "La IA no cambió nada en la nota.", tipo: "listo" });
      }
    },
    [refrescar, alAvisar],
  );

  const turno = useTurno({ antes: guardarAhora, alEvento, alTerminar });
  const soloLectura =
    turno.estado.activo && (modoNota === "write" || turno.estado.accion === "apply" || turno.estado.accion === "chat");
  const textoActual = useRef("");
  textoActual.current = carga.fase === "lista" ? carga.texto : "";
  const proactivaActiva = useProactividadActiva();
  const buddy = useBuddy({
    path,
    activo: proactivaActiva,
    leerTexto: () => textoActual.current,
    alEventoTurno: alEvento,
    alTerminarTurno: () => {
      refrescar().catch(() => alAvisar({ texto: "No pude actualizar la nota después de que Maca comentó. Recarga la página.", tipo: "error" }));
    },
  });
  const subrayadosActuales = useMemo<Subrayado[]>(
    () => [
      ...calcularSubrayados(comentarios),
      ...(buddy.rango ? [{ id: "lectura", kind: "lectura" as const, from: buddy.rango.from, to: buddy.rango.to }] : []),
    ],
    [comentarios, buddy.rango],
  );
  const huerfanosDibujo = useMemo(() => clasificarDibujos(dibujos).huerfanos, [dibujos]);

  function revisar() {
    alAbrirPanel();
    void turno.lanzar("/api/turn", { action: "review", path }, "review");
  }

  function lanzarSeleccion(accion: AccionSeleccion, seleccion: { texto: string; from: number; to: number }) {
    alAbrirPanel();
    setClaveMenu((clave) => clave + 1);
    void turno.lanzar(
      "/api/turn",
      { action: accion, path, selection: { text: seleccion.texto, range: { from: seleccion.from, to: seleccion.to } } },
      accion,
    );
  }

  function preguntar(pregunta: string, seleccion: { texto: string; from: number; to: number }) {
    alAbrirPanel();
    setClaveMenu((clave) => clave + 1);
    void turno.lanzar(
      "/api/turn",
      {
        action: "ask",
        path,
        selection: { text: seleccion.texto, range: { from: seleccion.from, to: seleccion.to } },
        question: pregunta,
      },
      "ask",
    );
  }

  function chatear(mensaje: string) {
    setMensajesChat((actuales) => [...actuales, { rol: "persona", texto: mensaje }]);
    void turno.lanzar("/api/turn", { action: "chat", path, message: mensaje }, "chat");
  }

  function elegirDesdePanel(id: string | null) {
    setSeleccionado(id);
    const rango = id ? comentarios.find((c) => c.id === id)?.range : null;
    if (rango) setIrA({ from: rango.from, nonce: Date.now() });
  }

  function elegirDesdeEditor(id: string) {
    setSeleccionado(id);
    alAbrirPanel();
  }

  // Una operación de comentario a la vez: el servidor rechaza la segunda con turn_in_progress.
  function encolarComentario<T>(id: string, operacion: () => Promise<T>): Promise<T> {
    setEnVuelo((actuales) => [...actuales, id]);
    const resultado = colaComentarios.current.then(operacion);
    colaComentarios.current = resultado
      .catch(() => undefined)
      .then(() => setEnVuelo((actuales) => quitarUna(actuales, id)));
    return resultado;
  }

  async function responder(id: string, cuerpo: string, pedirIa: boolean): Promise<boolean> {
    if (!pedirIa) {
      return encolarComentario(id, async () => {
        try {
          const actualizado = await replyComment(path, id, cuerpo);
          setComentarios((actuales) => actuales.map((c) => (c.id === id ? { ...c, thread: actualizado.thread } : c)));
          return true;
        } catch (error) {
          alAvisar({
            texto: error instanceof ApiError ? error.message : "No pude guardar tu respuesta. Vuelve a intentarlo.",
            tipo: "error",
          });
          return false;
        }
      });
    }
    const propio = { author: "Tú", body: cuerpo, at: new Date().toISOString() };
    setComentarios((actuales) => actuales.map((c) => (c.id === id ? { ...c, thread: [...c.thread, propio] } : c)));
    const resultado = await turno.lanzar(replyWithAiUrl(path, id), { body: cuerpo, askAi: true }, "reply");
    return resultado !== null && resultado.error === null;
  }

  function aplicar(id: string) {
    void turno.lanzar(applyUrl(path, id), {}, "apply");
  }

  async function noAyudo(id: string) {
    try {
      await markUnhelpful(path, id);
    } catch (error) {
      alAvisar({ texto: error instanceof ApiError ? error.message : "No pude registrar que no te ayudó. Vuelve a intentarlo.", tipo: "error" });
      return;
    }
    await cambiarEstado(id, "resolver");
  }

  function cambiarEstado(id: string, accion: "resolver" | "reabrir"): Promise<void> {
    const previo = comentarios.find((c) => c.id === id)?.status;
    if (previo === undefined) return Promise.resolve();
    const ponerEstado = (status: NonNullable<typeof previo>) =>
      setComentarios((actuales) => actuales.map((c) => (c.id === id ? { ...c, status } : c)));
    ponerEstado(accion === "resolver" ? "resolved" : "open");
    return encolarComentario(id, async () => {
      try {
        if (accion === "resolver") await resolveComment(path, id);
        else {
          const actualizado = await reopenComment(path, id);
          setComentarios((actuales) => actuales.map((c) => (c.id === id ? { ...c, ...actualizado } : c)));
        }
        alAvisar({ texto: accion === "resolver" ? "Resolviste el comentario." : "Reabriste el comentario.", tipo: "listo" });
      } catch (error) {
        ponerEstado(previo);
        alAvisar({
          texto: error instanceof ApiError ? error.message : "No pude cambiar el comentario. Vuelve a intentarlo.",
          tipo: "error",
        });
      }
    });
  }

  function abrirDialogo(cual: "renombrar" | "borrar") {
    setNombre(path.replace(/\.md$/, ""));
    setErrorDialogo(null);
    setDialogo(cual);
  }

  async function confirmarRenombrar() {
    const nuevo = toNotePath(nombre);
    if (nuevo === path) {
      setDialogo(null);
      return;
    }
    setTrabajando(true);
    setErrorDialogo(null);
    try {
      await guardarAhora();
      await renameNote(path, nuevo);
      setDialogo(null);
      alAvisar({ texto: `Renombraste «${titulo}» a «${noteTitle(nuevo)}».`, tipo: "listo" });
      alRenombrar(nuevo);
    } catch (error) {
      setErrorDialogo(error instanceof ApiError ? error.message : "No pude renombrar la nota. Vuelve a intentarlo.");
    } finally {
      setTrabajando(false);
    }
  }

  async function confirmarBorrar() {
    setTrabajando(true);
    setErrorDialogo(null);
    try {
      await guardarAhora();
      await deleteNote(path);
      setDialogo(null);
      alAvisar({ texto: `Borraste «${titulo}».`, tipo: "listo" });
      alBorrar();
    } catch (error) {
      setErrorDialogo(error instanceof ApiError ? error.message : "No pude borrar la nota. Vuelve a intentarlo.");
    } finally {
      setTrabajando(false);
    }
  }

  const apoyo = (
    <>
      {path.includes("/") ? <span>{path}</span> : null}
      {carga.fase === "lista" ? (
        <span
          className="estado-guardado"
          role="status"
          data-testid="estado-guardado"
          data-estado={guardado}
        >
          {TEXTO_GUARDADO[guardado]}
        </span>
      ) : null}
      {buddy.leyendo ? (
        <span className="maca-leyendo" role="status" data-testid="maca-leyendo">
          <Marca tamano={13} trabajando />
          Maca está leyendo…
        </span>
      ) : null}
    </>
  );

  return (
    <>
      <EncabezadoVista
        titulo={titulo}
        apoyo={apoyo}
        acciones={
          <>
            <Boton
              variante="principal"
              icono={<Sparkles size={15} strokeWidth={1.75} aria-hidden="true" />}
              disabled={carga.fase !== "lista" || turno.estado.activo}
              cargando={turno.estado.activo && turno.estado.accion === "review"}
              onClick={revisar}
            >
              Revisar la nota
            </Boton>
            <Pestanas etiqueta="Modo de la nota" opciones={MODOS} valor={modo} alCambiar={setModo} />
            {uso || contexto ? (
              <div className="uso-turno" data-testid="uso-turno">
                <span>Último turno</span>
                {uso ? <span className="uso-cifra">{uso.entrada ?? "—"} entrada</span> : null}
                {uso ? <span className="uso-cifra">{uso.salida ?? "—"} salida</span> : null}
                {uso && uso.peticiones !== null ? <span className="uso-cifra">{textoPeticiones(uso.peticiones)}</span> : null}
                {contexto && contexto.rutas.length > 0 ? (
                  <details className="uso-contexto" data-testid="uso-contexto">
                    <summary>
                      {textoContextoLeido(contexto.rutas.length)}
                      {contexto.recortado ? " (recortado)" : ""}
                    </summary>
                    <ul aria-label="Archivos de contexto leídos">
                      {contexto.rutas.map((ruta) => (
                        <li key={ruta}>{ruta}</li>
                      ))}
                    </ul>
                  </details>
                ) : null}
              </div>
            ) : null}
            <MenuMas
              acciones={[
                {
                  etiqueta: "Ajustes",
                  icono: <SlidersHorizontal size={15} strokeWidth={1.75} aria-hidden="true" />,
                  disabled: turno.estado.activo,
                  onClick: () => setAjustesAbierto(true),
                },
                {
                  etiqueta: "Lo que Maca recuerda",
                  icono: <Brain size={15} strokeWidth={1.75} aria-hidden="true" />,
                  onClick: () => alVerMemoria(carpetaDe(path)),
                },
                {
                  etiqueta: "Historial",
                  icono: <History size={15} strokeWidth={1.75} aria-hidden="true" />,
                  disabled: carga.fase !== "lista" || turno.estado.activo,
                  onClick: () => setHistorialAbierto(true),
                },
                {
                  etiqueta: "Renombrar",
                  icono: <Pencil size={15} strokeWidth={1.75} aria-hidden="true" />,
                  onClick: () => abrirDialogo("renombrar"),
                },
                {
                  etiqueta: "Borrar",
                  icono: <Trash2 size={15} strokeWidth={1.75} aria-hidden="true" />,
                  onClick: () => abrirDialogo("borrar"),
                },
              ]}
            />
            <Boton
              soloIcono
              etiqueta={panelAbierto ? "Cerrar comentarios" : "Abrir comentarios"}
              aria-expanded={panelAbierto}
              aria-controls="panel-comentarios"
              icono={<MessageSquare size={16} strokeWidth={1.75} aria-hidden="true" />}
              onClick={alAlternarPanel}
            />
          </>
        }
      />

      {carga.fase === "cargando" ? <div className="bloque-carga" aria-hidden="true" /> : null}
      {carga.fase === "error" ? (
        <EstadoVacio titulo="No pude abrir la nota" texto={carga.mensaje} />
      ) : null}
      {carga.fase === "lista" ? (
        <div className="hoja aparece">
          {modo === "editar" ? (
            <Editor
              inicial={carga.texto}
              version={carga.version}
              alCambiar={alCambiar}
              subrayados={subrayadosActuales}
              dibujos={dibujos}
              registroDibujos={registroDibujos.current}
              activo={seleccionado}
              soloLectura={soloLectura}
              reemplazo={vistaEnVivo}
              irA={irA}
              alClicSubrayado={elegirDesdeEditor}
              menu={(seleccion) => (
                <MenuSeleccion
                  key={`${claveMenu}-${seleccion.from}-${seleccion.to}`}
                  seleccion={seleccion}
                  ocupado={turno.estado.activo}
                  alAccion={lanzarSeleccion}
                  alPreguntar={preguntar}
                />
              )}
            />
          ) : (
            <VistaPrevia texto={carga.texto} />
          )}
          <DibujosHuerfanos dibujos={huerfanosDibujo} registro={registroDibujos.current} />
        </div>
      ) : null}
      {mensajeError ? (
        <p className="mensaje-error" role="alert">
          {mensajeError}
        </p>
      ) : null}

      {anfitrionPanel
        ? createPortal(
            <PanelComentarios
              comentarios={comentarios}
              seleccionado={seleccionado}
              modo={modoNota}
              turno={turno.estado}
              enVuelo={enVuelo}
              mensajesChat={mensajesChat}
              proactivos={buddy.proactivos}
              decisiones={proactivaActiva ? buddy.decisiones : null}
              alSeleccionar={elegirDesdePanel}
              alResolver={(id) => void cambiarEstado(id, "resolver")}
              alReabrir={(id) => void cambiarEstado(id, "reabrir")}
              alResponder={responder}
              alAplicar={aplicar}
              alNoAyudo={(id) => void noAyudo(id)}
              alChatear={chatear}
              alDetener={turno.detener}
            />,
            anfitrionPanel,
          )
        : null}

      {ajustesAbierto ? (
        <AjustesNota
          path={path}
          titulo={titulo}
          alCerrar={() => setAjustesAbierto(false)}
          alGuardado={() => {
            void refrescar().catch(() =>
              alAvisar({ texto: "Guardé los ajustes, pero no pude actualizar la nota. Recarga la página.", tipo: "error" }),
            );
          }}
          alAvisar={alAvisar}
        />
      ) : null}

      <PanelHistorial
        abierto={historialAbierto}
        titulo={titulo}
        path={path}
        alCerrar={() => setHistorialAbierto(false)}
        alRevertido={async () => {
          try {
            await refrescar();
          } catch {
            alAvisar({ texto: "Revertí el cambio, pero no pude actualizar la nota. Recarga la página.", tipo: "error" });
          }
        }}
        alAvisar={alAvisar}
      />

      <Dialogo
        abierto={dialogo === "renombrar"}
        titulo="Renombrar la nota"
        descripcion="Usa / para moverla a una carpeta. Ejemplo: ideas/pendientes."
        alCerrar={() => setDialogo(null)}
        alEnviar={() => void confirmarRenombrar()}
        acciones={
          <>
            <Boton variante="texto" onClick={() => setDialogo(null)}>
              Cancelar
            </Boton>
            <Boton variante="principal" type="submit" cargando={trabajando}>
              Renombrar
            </Boton>
          </>
        }
      >
        <Campo etiqueta="Nombre de la nota" value={nombre} onChange={(e) => setNombre(e.target.value)} error={errorDialogo} autoFocus />
      </Dialogo>

      <Dialogo
        abierto={dialogo === "borrar"}
        titulo={`¿Borrar «${titulo}»?`}
        descripcion="Se borra la nota con sus comentarios y dibujos."
        alCerrar={() => setDialogo(null)}
        alEnviar={() => void confirmarBorrar()}
        acciones={
          <>
            <Boton variante="texto" onClick={() => setDialogo(null)}>
              Cancelar
            </Boton>
            <Boton variante="solido" type="submit" cargando={trabajando}>
              Borrar la nota
            </Boton>
          </>
        }
      >
        {errorDialogo ? (
          <p className="mensaje-error" role="alert">
            {errorDialogo}
          </p>
        ) : null}
      </Dialogo>
    </>
  );
}
