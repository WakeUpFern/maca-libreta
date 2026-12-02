"use client";

import { Square } from "lucide-react";
import { useEffect, useState } from "react";
import type { AiMode } from "../../../core/schemas";
import { clasificar, type ComentarioVista } from "../comentarios";
import type { DecisionLista } from "../proactividad";
import type { EstadoTurno } from "../useTurno";
import { Boton } from "./Boton";
import { ChatNota, type MensajeChat } from "./ChatNota";
import { EstadoVacio } from "./EstadoVacio";
import { HiloComentario } from "./HiloComentario";
import { PanelPorQue } from "./PanelPorQue";
import { Pestanas } from "./Pestanas";
import { Trabajando } from "./Trabajando";

type Vista = "comentarios" | "chat";

const VISTAS = [
  { valor: "comentarios", etiqueta: "Comentarios" },
  { valor: "chat", etiqueta: "Chat" },
] as const;

type PanelComentariosProps = {
  comentarios: readonly ComentarioVista[];
  seleccionado: string | null;
  modo: AiMode;
  turno: EstadoTurno;
  enVuelo: readonly string[];
  mensajesChat: readonly MensajeChat[];
  proactivos: ReadonlySet<string>;
  /** null con la proactividad apagada: no se muestra el panel «¿Por qué?». */
  decisiones: readonly DecisionLista[] | null;
  alSeleccionar: (id: string | null) => void;
  alResolver: (id: string) => void;
  alReabrir: (id: string) => void;
  alResponder: (id: string, cuerpo: string, pedirIa: boolean) => Promise<boolean>;
  alAplicar: (id: string) => void;
  alNoAyudo: (id: string) => void;
  alChatear: (mensaje: string) => void;
  alDetener: () => void;
};

export function PanelComentarios({
  comentarios,
  seleccionado,
  modo,
  turno,
  enVuelo,
  mensajesChat,
  proactivos,
  decisiones,
  alSeleccionar,
  alResolver,
  alReabrir,
  alResponder,
  alAplicar,
  alNoAyudo,
  alChatear,
  alDetener,
}: PanelComentariosProps) {
  const [vistaElegida, setVista] = useState<Vista>("comentarios");
  useEffect(() => {
    if (seleccionado !== null) setVista("comentarios");
  }, [seleccionado]);
  const vista: Vista = modo === "write" ? vistaElegida : "comentarios";
  const { activos, huerfanos, resueltos } = clasificar(comentarios);

  function hilo(comentario: ComentarioVista) {
    return (
      <li key={comentario.id}>
        <HiloComentario
          comentario={comentario}
          abierto={seleccionado === comentario.id}
          ocupado={turno.activo}
          enVuelo={enVuelo.includes(comentario.id)}
          proactivo={proactivos.has(comentario.id)}
          alAbrir={() => alSeleccionar(seleccionado === comentario.id ? null : comentario.id)}
          alResolver={() => alResolver(comentario.id)}
          alReabrir={() => alReabrir(comentario.id)}
          alResponder={(cuerpo, pedirIa) => alResponder(comentario.id, cuerpo, pedirIa)}
          alAplicar={() => alAplicar(comentario.id)}
          alNoAyudo={() => alNoAyudo(comentario.id)}
        />
      </li>
    );
  }

  return (
    <div className="panel-contenido">
      {modo === "write" ? (
        <div className="panel-pestanas">
          <Pestanas etiqueta="Vista del panel" opciones={VISTAS} valor={vista} alCambiar={setVista} />
        </div>
      ) : null}

      {vista === "chat" ? (
        <ChatNota mensajes={mensajesChat} turno={turno} alEnviar={alChatear} alDetener={alDetener} />
      ) : (
        <div className="panel-cuerpo" data-testid="lista-comentarios">
          {turno.activo ? (
            <div className="trabajo-fila">
              <Trabajando turno={turno} />
              <Boton
                variante="solido"
                icono={<Square size={14} strokeWidth={1.75} aria-hidden="true" />}
                onClick={alDetener}
              >
                Detener
              </Boton>
            </div>
          ) : null}

          {comentarios.length === 0 ? (
            <EstadoVacio
              titulo="Aún no hay comentarios"
              texto="Pide a la IA que revise la nota o selecciona un pasaje y elige qué hacer con él."
            />
          ) : null}

          {activos.length > 0 ? <ul className="hilos">{activos.map(hilo)}</ul> : null}

          {huerfanos.length > 0 ? (
            <section className="panel-seccion" aria-labelledby="titulo-huerfanos">
              <h3 id="titulo-huerfanos" className="etiqueta-grupo">
                Sin lugar en la nota
              </h3>
              <p className="panel-seccion-texto">
                Estos comentarios ya no encuentran su texto. Puedes responderlos o resolverlos.
              </p>
              <ul className="hilos">{huerfanos.map(hilo)}</ul>
            </section>
          ) : null}

          {resueltos.length > 0 ? (
            <details className="panel-seccion">
              <summary className="etiqueta-grupo">Resueltos ({resueltos.length})</summary>
              <ul className="hilos">{resueltos.map(hilo)}</ul>
            </details>
          ) : null}

          {decisiones !== null ? <PanelPorQue decisiones={decisiones} /> : null}
        </div>
      )}
    </div>
  );
}
