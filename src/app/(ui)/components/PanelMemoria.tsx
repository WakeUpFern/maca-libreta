"use client";

import { Pencil } from "lucide-react";
import { useEffect, useState } from "react";
import { ApiError, getMemory, type MemoryDoc, saveMemory } from "../api";
import type { Aviso } from "./AvisoFlotante";
import { Boton } from "./Boton";
import { AreaCampo } from "./Campo";
import { Dialogo } from "./Dialogo";
import { VistaPrevia } from "./VistaPrevia";

type Tipo = "memory" | "persona";

type Carga = { fase: "cargando" } | { fase: "error"; mensaje: string } | { fase: "lista"; doc: MemoryDoc };

type BloqueProps = {
  titulo: string;
  vacio: string;
  texto: string | null;
  editando: boolean;
  borrador: string;
  guardando: boolean;
  alEditar: () => void;
  alCambiar: (texto: string) => void;
  alGuardar: () => void;
  alCancelar: () => void;
};

function Bloque({ titulo, vacio, texto, editando, borrador, guardando, alEditar, alCambiar, alGuardar, alCancelar }: BloqueProps) {
  return (
    <section className="memoria-bloque" aria-label={titulo}>
      <div className="memoria-cabecera">
        <p className="etiqueta-grupo">{titulo}</p>
        {editando ? null : (
          <Boton
            variante="texto"
            icono={<Pencil size={14} strokeWidth={1.75} aria-hidden="true" />}
            aria-label={`Editar: ${titulo}`}
            onClick={alEditar}
          >
            Editar
          </Boton>
        )}
      </div>
      {editando ? (
        <>
          <AreaCampo
            etiqueta={`Texto de «${titulo}»`}
            ocultarEtiqueta
            rows={10}
            value={borrador}
            onChange={(evento) => alCambiar(evento.target.value)}
            ayuda="Es un archivo Markdown. Maca lo lee en cada turno."
          />
          <div className="memoria-cabecera">
            <Boton variante="texto" onClick={alCancelar}>
              Cancelar
            </Boton>
            <Boton variante="principal" cargando={guardando} onClick={alGuardar}>
              Guardar
            </Boton>
          </div>
        </>
      ) : texto === null || texto.trim() === "" ? (
        <p className="campo-ayuda">{vacio}</p>
      ) : (
        <VistaPrevia texto={texto} />
      )}
    </section>
  );
}

type PanelMemoriaProps = {
  abierto: boolean;
  carpeta: string;
  alCerrar: () => void;
  alAvisar: (aviso: Aviso) => void;
};

export function PanelMemoria({ abierto, carpeta, alCerrar, alAvisar }: PanelMemoriaProps) {
  const [carga, setCarga] = useState<Carga>({ fase: "cargando" });
  const [editando, setEditando] = useState<Tipo | null>(null);
  const [borrador, setBorrador] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [recarga, setRecarga] = useState(0);

  useEffect(() => {
    if (!abierto) return;
    let vigente = true;
    setCarga({ fase: "cargando" });
    setEditando(null);
    getMemory(carpeta)
      .then((doc) => {
        if (vigente) setCarga({ fase: "lista", doc });
      })
      .catch((error: unknown) => {
        if (!vigente) return;
        setCarga({
          fase: "error",
          mensaje: error instanceof ApiError ? error.message : "No pude cargar lo que Maca recuerda. Vuelve a intentarlo.",
        });
      });
    return () => {
      vigente = false;
    };
  }, [abierto, carpeta, recarga]);

  const doc = carga.fase === "lista" ? carga.doc : null;
  const nombre = carpeta === "" ? "la carpeta raíz" : `«${carpeta}»`;

  function editar(tipo: Tipo) {
    if (!doc) return;
    setBorrador((tipo === "memory" ? doc.memory : doc.persona) ?? "");
    setEditando(tipo);
  }

  async function guardar() {
    if (editando === null) return;
    setGuardando(true);
    try {
      await saveMemory(editando, carpeta, borrador);
      alAvisar({ texto: editando === "memory" ? `Guardaste lo que Maca recuerda de ${nombre}.` : "Guardaste tu perfil.", tipo: "listo" });
      setEditando(null);
      setRecarga((n) => n + 1);
    } catch (error) {
      alAvisar({
        texto: error instanceof ApiError ? error.message : "No pude guardar los cambios. Vuelve a intentarlo.",
        tipo: "error",
      });
    } finally {
      setGuardando(false);
    }
  }

  function bloque(tipo: Tipo, titulo: string, vacio: string, texto: string | null) {
    return (
      <Bloque
        titulo={titulo}
        vacio={vacio}
        texto={texto}
        editando={editando === tipo}
        borrador={borrador}
        guardando={guardando}
        alEditar={() => editar(tipo)}
        alCambiar={setBorrador}
        alGuardar={() => void guardar()}
        alCancelar={() => setEditando(null)}
      />
    );
  }

  return (
    <Dialogo
      abierto={abierto}
      titulo="Lo que Maca recuerda"
      descripcion={`Lo que aprendió en ${nombre} y lo que sabe de ti. Lo lee antes de cada turno.`}
      alCerrar={alCerrar}
      acciones={
        <Boton variante="texto" onClick={alCerrar}>
          Cerrar
        </Boton>
      }
    >
      <div className="memoria-panel">
        {carga.fase === "cargando" ? <div className="esqueleto" aria-hidden="true" /> : null}
        {carga.fase === "error" ? (
          <p className="mensaje-error" role="alert">
            {carga.mensaje}
          </p>
        ) : null}
        {doc ? (
          <>
            {bloque("memory", "En esta carpeta", "Maca todavía no recuerda nada de esta carpeta. Se llena sola después de cada turno.", doc.memory)}
            {bloque("persona", "Sobre ti", "Maca todavía no sabe cómo prefieres trabajar. Lo irá anotando.", doc.persona)}
          </>
        ) : null}
      </div>
    </Dialogo>
  );
}
