"use client";

import { Check, RotateCcw, WandSparkles } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ETIQUETA_KIND, type ComentarioVista } from "../comentarios";
import { Boton } from "./Boton";
import { AreaCampo } from "./Campo";
import { Etiqueta } from "./Etiqueta";
import { MarkdownSeguro } from "./VistaPrevia";

type HiloComentarioProps = {
  comentario: ComentarioVista;
  abierto: boolean;
  ocupado: boolean;
  enVuelo: boolean;
  alAbrir: () => void;
  alResolver: () => void;
  alReabrir: () => void;
  alResponder: (cuerpo: string) => Promise<boolean>;
  alAplicar: () => void;
};

const fecha = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

function formatear(iso: string): string {
  const valor = new Date(iso);
  return Number.isNaN(valor.getTime()) ? "" : fecha.format(valor);
}

export function HiloComentario({
  comentario,
  abierto,
  ocupado,
  enVuelo,
  alAbrir,
  alResolver,
  alReabrir,
  alResponder,
  alAplicar,
}: HiloComentarioProps) {
  const [borrador, setBorrador] = useState("");
  const raiz = useRef<HTMLElement>(null);
  useEffect(() => {
    if (abierto) raiz.current?.scrollIntoView({ block: "nearest" });
  }, [abierto]);
  const resuelto = comentario.status === "resolved";
  const primero = comentario.thread[0];

  async function responder() {
    const cuerpo = borrador.trim();
    if (cuerpo === "") return;
    setBorrador("");
    if (!(await alResponder(cuerpo))) setBorrador(cuerpo);
  }

  return (
    <article
      ref={raiz}
      className="hilo"
      data-testid="comentario"
      data-kind={comentario.kind}
      data-estado={comentario.status}
      data-abierto={abierto}
    >
      <button type="button" className="hilo-cabecera" aria-expanded={abierto} onClick={alAbrir}>
        <span className="hilo-metadatos">
          <Etiqueta tono={comentario.kind === "challenge" ? "atencion" : "acento"}>{ETIQUETA_KIND[comentario.kind]}</Etiqueta>
          {resuelto ? <Etiqueta tono="listo">Resuelto</Etiqueta> : null}
        </span>
        <span className="hilo-cita">«{comentario.anchor.exact}»</span>
        {!abierto && primero ? <span className="hilo-vista-previa">{primero.body}</span> : null}
      </button>

      {abierto ? (
        <div className="hilo-cuerpo aparece" role="region" aria-label="Hilo del comentario" data-testid="hilo">
          <ol className="hilo-mensajes">
            {comentario.thread.map((mensaje, indice) => (
              <li key={`${mensaje.at}-${indice}`} className="hilo-mensaje">
                <p className="hilo-autor">
                  <span>{mensaje.author}</span>
                  <time dateTime={mensaje.at}>{formatear(mensaje.at)}</time>
                </p>
                <div className="hilo-texto">
                  <MarkdownSeguro texto={mensaje.body} />
                </div>
              </li>
            ))}
          </ol>

          {comentario.suggestion !== undefined ? (
            <div className="hilo-sugerencia">
              <p className="etiqueta-grupo">Cambio propuesto</p>
              <p className="hilo-texto">{comentario.suggestion}</p>
            </div>
          ) : null}

          {resuelto ? (
            <div className="hilo-acciones">
              <Boton
                variante="texto"
                disabled={ocupado}
                cargando={enVuelo}
                icono={<RotateCcw size={15} strokeWidth={1.75} aria-hidden="true" />}
                onClick={alReabrir}
              >
                Reabrir
              </Boton>
            </div>
          ) : (
            <>
              <AreaCampo
                etiqueta="Tu respuesta"
                value={borrador}
                onChange={(evento) => setBorrador(evento.target.value)}
                placeholder="Escribe tu respuesta"
                disabled={ocupado}
              />
              <div className="hilo-acciones">
                <Boton variante="contorno" disabled={ocupado || borrador.trim() === ""} onClick={() => void responder()}>
                  Responder
                </Boton>
                {comentario.kind === "suggestion" ? (
                  <Boton
                    variante="solido"
                    disabled={ocupado}
                    icono={<WandSparkles size={15} strokeWidth={1.75} aria-hidden="true" />}
                    onClick={alAplicar}
                  >
                    Aplicar
                  </Boton>
                ) : null}
                <Boton
                  variante="texto"
                  disabled={ocupado}
                  cargando={enVuelo}
                  icono={<Check size={15} strokeWidth={2} aria-hidden="true" />}
                  onClick={alResolver}
                >
                  Resolver
                </Boton>
              </div>
            </>
          )}
        </div>
      ) : null}
    </article>
  );
}
