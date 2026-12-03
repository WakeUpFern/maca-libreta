"use client";

import { useEffect, useId, useState } from "react";
import type { AiMode, ModelRef, NoteSettings } from "../../../core/schemas";
import { ApiError, getNote, saveNoteSettings, type NoteSettingsPatch } from "../api";
import { proveedorElegible } from "../claude-code";
import { cargarCatalogo, mismoModelo, type Catalogo } from "../modelos";
import type { Aviso } from "./AvisoFlotante";
import { AreaCampo } from "./Campo";
import { Boton } from "./Boton";
import { CampoModelo } from "./CampoModelo";
import { Dialogo } from "./Dialogo";

const INSTRUCCIONES_MAX = 4000;

type Carga =
  | { fase: "cargando" }
  | { fase: "error"; mensaje: string }
  | { fase: "lista"; catalogo: Catalogo; base: NoteSettings };

type AjustesNotaProps = {
  path: string;
  titulo: string;
  alCerrar: () => void;
  alGuardado: (settings: NoteSettings) => void;
  alAvisar: (aviso: Aviso) => void;
};

/** Diálogo "Ajustes de la nota". Se monta al abrirlo y se desmonta al cerrarlo. */
export function AjustesNota({ path, titulo, alCerrar, alGuardado, alAvisar }: AjustesNotaProps) {
  const [carga, setCarga] = useState<Carga>({ fase: "cargando" });
  const [modo, setModo] = useState<AiMode>("comment");
  const [instrucciones, setInstrucciones] = useState("");
  const [proveedor, setProveedor] = useState("");
  const [modelo, setModelo] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const modoId = useId();

  useEffect(() => {
    let vigente = true;
    Promise.all([getNote(path), cargarCatalogo()])
      .then(([nota, catalogo]) => {
        if (!vigente) return;
        const { settings } = nota;
        setModo(settings.mode);
        setInstrucciones(settings.instructions);
        setProveedor(settings.model?.provider ?? "");
        setModelo(settings.model?.model ?? "");
        setCarga({ fase: "lista", catalogo, base: settings });
      })
      .catch((fallo: unknown) => {
        if (!vigente) return;
        setCarga({
          fase: "error",
          mensaje: fallo instanceof ApiError ? fallo.message : "No pude cargar los ajustes. Vuelve a intentarlo.",
        });
      });
    return () => {
      vigente = false;
    };
  }, [path]);

  async function guardar() {
    if (carga.fase !== "lista") return;
    const { base, catalogo } = carga;
    const eleccion: ModelRef | null = proveedor === "" ? null : { provider: proveedor, model: modelo.trim() };
    setError(null);
    if (eleccion) {
      const elegido = catalogo.proveedores.find((entrada) => entrada.id === proveedor);
      if (elegido && !proveedorElegible(elegido)) {
        setError(`${elegido.motivo ?? "Ese proveedor no está listo."} Elige otro o agrégala al entorno.`);
        return;
      }
      if (eleccion.model === "") {
        setError("Escribe el nombre del modelo.");
        return;
      }
    }

    const patch: NoteSettingsPatch = {};
    if (modo !== base.mode) patch.mode = modo;
    if (instrucciones !== base.instructions) patch.instructions = instrucciones;
    if (!mismoModelo(eleccion, base.model)) patch.model = eleccion;
    if (Object.keys(patch).length === 0) {
      alCerrar();
      return;
    }

    setGuardando(true);
    try {
      const guardados = await saveNoteSettings(path, patch);
      alGuardado(guardados);
      alAvisar({ texto: `Guardaste los ajustes de «${titulo}».`, tipo: "listo" });
      alCerrar();
    } catch (fallo) {
      setError(fallo instanceof ApiError ? fallo.message : "No pude guardar los ajustes. Vuelve a intentarlo.");
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Dialogo
      abierto
      titulo="Ajustes de la nota"
      descripcion={`Cómo trabaja la IA con «${titulo}».`}
      alCerrar={alCerrar}
      alEnviar={() => void guardar()}
      acciones={
        <>
          <Boton variante="texto" onClick={alCerrar}>
            Cancelar
          </Boton>
          <Boton variante="principal" type="submit" cargando={guardando} disabled={carga.fase !== "lista"}>
            Guardar ajustes
          </Boton>
        </>
      }
    >
      {carga.fase === "cargando" ? (
        <div className="bloque-carga" aria-hidden="true" />
      ) : null}
      {carga.fase === "error" ? (
        <p className="mensaje-error" role="alert">
          {carga.mensaje}
        </p>
      ) : null}
      {carga.fase === "lista" ? (
        <div className="ajustes">
          <fieldset className="ajustes-modo">
            <legend className="campo-etiqueta">Modo de la IA</legend>
            <label className="ajustes-opcion">
              <input
                type="radio"
                name={`${modoId}-modo`}
                value="comment"
                checked={modo === "comment"}
                onChange={() => setModo("comment")}
              />
              <span>
                <strong>Comentar</strong>
                <span className="campo-ayuda">La IA deja comentarios y nunca cambia el texto.</span>
              </span>
            </label>
            <label className="ajustes-opcion">
              <input
                type="radio"
                name={`${modoId}-modo`}
                value="write"
                checked={modo === "write"}
                onChange={() => setModo("write")}
              />
              <span>
                <strong>Escribir</strong>
                <span className="campo-ayuda">La IA puede escribir directo en la nota y responder en el chat.</span>
              </span>
            </label>
          </fieldset>

          <AreaCampo
            etiqueta="Instrucciones para la IA"
            ayuda="Se suman a las reglas generales. Ejemplo: responde en tono breve."
            value={instrucciones}
            maxLength={INSTRUCCIONES_MAX}
            rows={4}
            onChange={(evento) => setInstrucciones(evento.target.value)}
          />

          <CampoModelo
            proveedores={carga.catalogo.proveedores}
            proveedor={proveedor}
            alCambiarProveedor={(id) => {
              setProveedor(id);
              setModelo(id === carga.base.model?.provider ? carga.base.model.model : "");
            }}
            modelo={modelo}
            alCambiarModelo={setModelo}
            etiquetaProveedor="Modelo de esta nota"
            opcionHeredar={`Heredar el global (${carga.catalogo.config.defaultModel.provider} / ${carga.catalogo.config.defaultModel.model})`}
          />
          {error ? (
            <p className="mensaje-error" role="alert">
              {error}
            </p>
          ) : null}
        </div>
      ) : null}
    </Dialogo>
  );
}
