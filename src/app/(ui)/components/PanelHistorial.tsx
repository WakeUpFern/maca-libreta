"use client";

import { Undo2, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { ApiError } from "../api";
import { type Commit, listarHistorial, pedirDiff, type DiffNota, RevertConflict, revertirCommit } from "../historial";
import { esMemoria } from "../contexto";
import { fechaRelativa, parsearPatch, type LineaDiff, type TipoLineaDiff } from "../historial-diff";
import type { Aviso } from "./AvisoFlotante";
import { Boton } from "./Boton";
import { Etiqueta } from "./Etiqueta";
import { EstadoVacio } from "./EstadoVacio";
import styles from "./PanelHistorial.module.css";

type Lista = { fase: "cargando" } | { fase: "error"; mensaje: string } | { fase: "lista"; commits: Commit[] };
type Detalle =
  | { fase: "vacio" }
  | { fase: "cargando" }
  | { fase: "error"; mensaje: string }
  | { fase: "lista"; nota: DiffNota; lineas: LineaDiff[] };
type Conflicto = { patch: string } | null;

const CLASE_LINEA: Record<TipoLineaDiff, string> = {
  cabecera: styles.cabeceraDiff ?? "",
  hunk: styles.hunk ?? "",
  anade: styles.anade ?? "",
  quita: styles.quita ?? "",
  contexto: styles.contexto ?? "",
};

const primeraLinea = (mensaje: string) => mensaje.split("\n")[0] ?? "";

const fechaCompleta = (iso: string) =>
  new Date(iso).toLocaleString("es", { dateStyle: "medium", timeStyle: "short" });

type PanelHistorialProps = {
  abierto: boolean;
  titulo: string;
  path: string;
  alCerrar: () => void;
  alRevertido: () => Promise<void>;
  alAvisar: (aviso: Aviso) => void;
};

export function PanelHistorial({ abierto, titulo, path, alCerrar, alRevertido, alAvisar }: PanelHistorialProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const tituloId = useId();
  const [lista, setLista] = useState<Lista>({ fase: "cargando" });
  const [seleccionado, setSeleccionado] = useState<string | null>(null);
  const [detalle, setDetalle] = useState<Detalle>({ fase: "vacio" });
  const [recarga, setRecarga] = useState(0);
  const [revirtiendo, setRevirtiendo] = useState(false);
  const [conflicto, setConflicto] = useState<Conflicto>(null);

  useEffect(() => {
    const dialogo = ref.current;
    if (!dialogo) return;
    if (abierto && !dialogo.open) dialogo.showModal();
    if (!abierto && dialogo.open) dialogo.close();
  }, [abierto]);

  useEffect(() => {
    if (!abierto) return;
    let vigente = true;
    setLista({ fase: "cargando" });
    listarHistorial(path)
      .then((commits) => {
        if (!vigente) return;
        setLista({ fase: "lista", commits });
        setSeleccionado((actual) =>
          actual !== null && commits.some((commit) => commit.sha === actual) ? actual : (commits[0]?.sha ?? null),
        );
      })
      .catch((error: unknown) => {
        if (!vigente) return;
        setLista({
          fase: "error",
          mensaje: error instanceof ApiError ? error.message : "No pude cargar el historial. Vuelve a intentarlo.",
        });
      });
    return () => {
      vigente = false;
    };
  }, [abierto, path, recarga]);

  useEffect(() => {
    if (!abierto || seleccionado === null) {
      setDetalle({ fase: "vacio" });
      return;
    }
    let vigente = true;
    setDetalle({ fase: "cargando" });
    pedirDiff(path, seleccionado)
      .then((nota) => {
        if (vigente) setDetalle({ fase: "lista", nota, lineas: parsearPatch(nota.patch) });
      })
      .catch((error: unknown) => {
        if (!vigente) return;
        setDetalle({
          fase: "error",
          mensaje: error instanceof ApiError ? error.message : "No pude cargar este cambio. Vuelve a intentarlo.",
        });
      });
    return () => {
      vigente = false;
    };
  }, [abierto, path, seleccionado]);

  const commits = lista.fase === "lista" ? lista.commits : [];
  const commit = commits.find((entrada) => entrada.sha === seleccionado);

  function elegir(sha: string) {
    setConflicto(null);
    setSeleccionado(sha);
  }

  async function revertir() {
    if (!commit) return;
    setRevirtiendo(true);
    setConflicto(null);
    try {
      await revertirCommit(path, commit.sha);
      alAvisar({ texto: `Revertiste el cambio de la IA en «${titulo}».`, tipo: "listo" });
      setSeleccionado(null);
      setRecarga((n) => n + 1);
      await alRevertido();
    } catch (error) {
      if (error instanceof RevertConflict) {
        setConflicto({ patch: error.patch });
      } else {
        alAvisar({
          texto: error instanceof ApiError ? error.message : "No pude revertir el cambio. Vuelve a intentarlo.",
          tipo: "error",
        });
      }
    } finally {
      setRevirtiendo(false);
    }
  }

  return (
    <dialog
      ref={ref}
      className={styles.dialogo}
      aria-labelledby={tituloId}
      onCancel={(evento) => {
        evento.preventDefault();
        alCerrar();
      }}
      onClick={(evento) => {
        if (evento.target === evento.currentTarget) alCerrar();
      }}
    >
      {abierto ? (
        <div className={styles.contenido}>
          <div className={styles.cabecera}>
            <div>
              <h2 id={tituloId} className={styles.titulo}>
                Historial de «{titulo}»
              </h2>
              <p className={styles.descripcion}>
                Cada cambio de la IA, incluido lo que Maca aprende, es un commit. Puedes revertir uno sin perder lo que escribiste después.
              </p>
            </div>
            <Boton
              variante="texto"
              soloIcono
              etiqueta="Cerrar el historial"
              icono={<X size={16} strokeWidth={1.75} aria-hidden="true" />}
              onClick={alCerrar}
            />
          </div>

          <div className={styles.cuerpo}>
            <nav className={styles.lista} aria-label="Commits de la nota">
              <p className="etiqueta-grupo">Cambios</p>
              {lista.fase === "cargando" ? (
                <div aria-hidden="true" data-testid="historial-cargando">
                  <div className="esqueleto" />
                  <div className="esqueleto" />
                  <div className="esqueleto" />
                </div>
              ) : null}
              {lista.fase === "error" ? (
                <div>
                  <p className="mensaje-error" role="alert">
                    {lista.mensaje}
                  </p>
                  <div className={styles.acciones}>
                    <Boton variante="texto" onClick={() => setRecarga((n) => n + 1)}>
                      Reintentar
                    </Boton>
                  </div>
                </div>
              ) : null}
              {lista.fase === "lista" && commits.length === 0 ? (
                <p className={styles.vacio}>Todavía no hay cambios guardados.</p>
              ) : null}
              {commits.length > 0 ? (
                <ol className={styles.listaOrdenada}>
                  {commits.map((entrada) => (
                    <li key={entrada.sha}>
                      <button
                        type="button"
                        className={styles.commit}
                        aria-current={entrada.sha === seleccionado ? "true" : undefined}
                        data-sha={entrada.sha}
                        onClick={() => elegir(entrada.sha)}
                      >
                        <span className={styles.mensaje}>{primeraLinea(entrada.message)}</span>
                        <span className={styles.fila}>
                          {entrada.isAi ? <Etiqueta tono="acento">IA</Etiqueta> : null}
                          {esMemoria(entrada.message) ? <Etiqueta tono="listo">Memoria</Etiqueta> : null}
                          <span className={styles.meta}>
                            {entrada.author.name} · <time dateTime={entrada.at}>{fechaRelativa(entrada.at)}</time>
                          </span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ol>
              ) : null}
            </nav>

            <section className={styles.detalle} aria-label="Cambio seleccionado">
              {commit ? (
                <>
                  <div className={styles.detalleCabecera}>
                    <div>
                      <h3 className={styles.detalleTitulo}>
                        {esMemoria(commit.message) ? "Lo que Maca aprendió" : primeraLinea(commit.message)}
                      </h3>
                      <p className={styles.meta}>
                        {commit.author.name} · <time dateTime={commit.at}>{fechaCompleta(commit.at)}</time>
                      </p>
                    </div>
                    {commit.revertible ? (
                      <Boton
                        variante="principal"
                        icono={<Undo2 size={15} strokeWidth={1.75} aria-hidden="true" />}
                        cargando={revirtiendo}
                        disabled={revirtiendo}
                        onClick={() => void revertir()}
                      >
                        Revertir este cambio
                      </Boton>
                    ) : null}
                  </div>

                  {conflicto ? (
                    <div className={styles.conflicto} role="alert">
                      <p>
                        No pude revertir este cambio: después de la IA editaste las mismas líneas y el revert choca con
                        tu texto. La nota no cambió. Este es el cambio de la IA; si lo necesitas, aplícalo a mano:
                      </p>
                      <pre className={styles.conflictoPatch}>{conflicto.patch || "El cambio no tiene texto que mostrar."}</pre>
                    </div>
                  ) : null}

                  {detalle.fase === "cargando" ? (
                    <div aria-hidden="true">
                      <div className="esqueleto" />
                      <div className="esqueleto" />
                    </div>
                  ) : null}
                  {detalle.fase === "error" ? (
                    <p className="mensaje-error" role="alert">
                      {detalle.mensaje}
                    </p>
                  ) : null}
                  {detalle.fase === "lista" ? (
                    <>
                      {detalle.nota.files.length > 0 ? (
                        <p className={styles.archivos}>Archivos: {detalle.nota.files.join(", ")}</p>
                      ) : null}
                      <pre className={styles.diff} aria-label="Diff del cambio" tabIndex={0}>
                        {detalle.lineas.map((linea, indice) => (
                          <span key={indice} className={`${styles.linea} ${CLASE_LINEA[linea.tipo]}`}>
                            {linea.texto === "" ? " " : linea.texto}
                          </span>
                        ))}
                      </pre>
                    </>
                  ) : null}
                </>
              ) : (
                <EstadoVacio titulo="Elige un cambio" texto="Selecciona un commit de la lista para ver qué cambió." />
              )}
            </section>
          </div>

          <div className={styles.acciones}>
            <Boton variante="texto" onClick={alCerrar}>
              Cerrar
            </Boton>
          </div>
        </div>
      ) : null}
    </dialog>
  );
}
