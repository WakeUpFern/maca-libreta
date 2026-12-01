"use client";

import { MessageSquare, Pencil, Trash2 } from "lucide-react";
import { useState } from "react";
import { ApiError, deleteNote, renameNote } from "../api";
import { noteTitle, toNotePath } from "../tree";
import { useNota, type Guardado } from "../useNota";
import type { Aviso } from "./AvisoFlotante";
import { Boton } from "./Boton";
import { Campo } from "./Campo";
import { Dialogo } from "./Dialogo";
import { Editor } from "./Editor";
import { EncabezadoVista } from "./EncabezadoVista";
import { EstadoVacio } from "./EstadoVacio";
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

type NotaVistaProps = {
  path: string;
  alAvisar: (aviso: Aviso) => void;
  alRenombrar: (nuevoPath: string) => void;
  alBorrar: () => void;
  alAlternarPanel: () => void;
  panelAbierto: boolean;
};

export function NotaVista({ path, alAvisar, alRenombrar, alBorrar, alAlternarPanel, panelAbierto }: NotaVistaProps) {
  const [modo, setModo] = useState<Modo>("editar");
  const [dialogo, setDialogo] = useState<"renombrar" | "borrar" | null>(null);
  const [nombre, setNombre] = useState("");
  const [errorDialogo, setErrorDialogo] = useState<string | null>(null);
  const [trabajando, setTrabajando] = useState(false);

  const titulo = noteTitle(path);
  const { carga, guardado, mensajeError, alCambiar, guardarAhora } = useNota({
    path,
    alRecargarPorConflicto: () =>
      alAvisar({ texto: `«${titulo}» cambió en tu carpeta. Cargué la versión nueva.`, tipo: "error" }),
  });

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
    </>
  );

  return (
    <>
      <EncabezadoVista
        titulo={titulo}
        apoyo={apoyo}
        acciones={
          <>
            <Pestanas etiqueta="Modo de la nota" opciones={MODOS} valor={modo} alCambiar={setModo} />
            <Boton icono={<Pencil size={15} strokeWidth={1.75} aria-hidden="true" />} onClick={() => abrirDialogo("renombrar")}>
              Renombrar
            </Boton>
            <Boton icono={<Trash2 size={15} strokeWidth={1.75} aria-hidden="true" />} onClick={() => abrirDialogo("borrar")}>
              Borrar
            </Boton>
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
            <Editor inicial={carga.inicial} alCambiar={alCambiar} />
          ) : (
            <VistaPrevia texto={carga.texto} />
          )}
        </div>
      ) : null}
      {mensajeError ? (
        <p className="mensaje-error" role="alert">
          {mensajeError}
        </p>
      ) : null}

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
