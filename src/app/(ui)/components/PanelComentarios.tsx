"use client";

import { Square } from "lucide-react";
import { clasificar, type ComentarioVista } from "../comentarios";
import type { EstadoTurno } from "../useTurno";
import { Boton } from "./Boton";
import { HiloComentario } from "./HiloComentario";
import { HiloRespuesta, type RespuestaMaca } from "./HiloRespuesta";
import { PedirAMaca } from "./PedirAMaca";
import { Trabajando } from "./Trabajando";

type PanelComentariosProps = {
  comentarios: readonly ComentarioVista[];
  seleccionado: string | null;
  turno: EstadoTurno;
  enVuelo: readonly string[];
  respuestas: readonly RespuestaMaca[];
  alSeleccionar: (id: string | null) => void;
  alResolver: (id: string) => void;
  alReabrir: (id: string) => void;
  alResponder: (id: string, cuerpo: string) => Promise<boolean>;
  alAplicar: (id: string) => void;
  alPedir: (mensaje: string) => void;
  alDetener: () => void;
};

export function PanelComentarios({
  comentarios,
  seleccionado,
  turno,
  enVuelo,
  respuestas,
  alSeleccionar,
  alResolver,
  alReabrir,
  alResponder,
  alAplicar,
  alPedir,
  alDetener,
}: PanelComentariosProps) {
  const { activos, huerfanos, resueltos } = clasificar(comentarios);
  const respondiendo = turno.activo && turno.accion === "ask" && turno.texto !== "";

  function hilo(comentario: ComentarioVista) {
    return (
      <li key={comentario.id}>
        <HiloComentario
          comentario={comentario}
          abierto={seleccionado === comentario.id}
          ocupado={turno.activo}
          enVuelo={enVuelo.includes(comentario.id)}
          alAbrir={() => alSeleccionar(seleccionado === comentario.id ? null : comentario.id)}
          alResolver={() => alResolver(comentario.id)}
          alReabrir={() => alReabrir(comentario.id)}
          alResponder={(cuerpo) => alResponder(comentario.id, cuerpo)}
          alAplicar={() => alAplicar(comentario.id)}
        />
      </li>
    );
  }

  return (
    <div className="panel-contenido">
      <div className="panel-cuerpo" data-testid="lista-comentarios">
        {turno.activo ? (
          <div className="trabajo-fila">
            <Trabajando turno={turno} />
            <Boton variante="solido" icono={<Square size={14} strokeWidth={1.75} aria-hidden="true" />} onClick={alDetener}>
              Detener
            </Boton>
          </div>
        ) : null}

        {activos.length > 0 || respuestas.length > 0 || respondiendo ? (
          <ul className="hilos">
            {activos.map(hilo)}
            {respuestas.map((respuesta) => (
              <li key={respuesta.id}>
                <HiloRespuesta respuesta={respuesta} />
              </li>
            ))}
            {respondiendo ? (
              <li>
                <HiloRespuesta respuesta={{ id: "en-curso", texto: turno.texto }} />
              </li>
            ) : null}
          </ul>
        ) : null}

        {huerfanos.length > 0 ? (
          <section className="panel-seccion" aria-labelledby="titulo-huerfanos">
            <h3 id="titulo-huerfanos" className="etiqueta-grupo">
              Sin lugar en la nota
            </h3>
            <ul className="hilos">{huerfanos.map(hilo)}</ul>
          </section>
        ) : null}

        {resueltos.length > 0 ? (
          <details className="panel-seccion">
            <summary className="etiqueta-grupo">Resueltos ({resueltos.length})</summary>
            <ul className="hilos">{resueltos.map(hilo)}</ul>
          </details>
        ) : null}
      </div>

      <PedirAMaca ocupado={turno.activo} alEnviar={alPedir} alDetener={alDetener} />
    </div>
  );
}
