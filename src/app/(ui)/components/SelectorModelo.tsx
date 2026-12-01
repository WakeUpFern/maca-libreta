"use client";

import { useEffect, useState, type FormEvent } from "react";
import type { ModelRef } from "../../../core/schemas";
import { ApiError, putConfig } from "../api";
import { cargarCatalogo, type Catalogo } from "../modelos";
import type { Aviso } from "./AvisoFlotante";
import { Boton } from "./Boton";
import { CampoModelo } from "./CampoModelo";

type Carga =
  | { fase: "cargando" }
  | { fase: "error"; mensaje: string }
  | { fase: "lista"; catalogo: Catalogo };

type SelectorModeloProps = {
  alAvisar: (aviso: Aviso) => void;
};

/** Modelo global: el que usan las notas que no tienen modelo propio. */
export function SelectorModelo({ alAvisar }: SelectorModeloProps) {
  const [carga, setCarga] = useState<Carga>({ fase: "cargando" });
  const [proveedor, setProveedor] = useState("");
  const [modelo, setModelo] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let vigente = true;
    cargarCatalogo()
      .then((catalogo) => {
        if (!vigente) return;
        setProveedor(catalogo.config.defaultModel.provider);
        setModelo(catalogo.config.defaultModel.model);
        setCarga({ fase: "lista", catalogo });
      })
      .catch((fallo: unknown) => {
        if (!vigente) return;
        setCarga({
          fase: "error",
          mensaje: fallo instanceof ApiError ? fallo.message : "No pude cargar los modelos. Vuelve a intentarlo.",
        });
      });
    return () => {
      vigente = false;
    };
  }, []);

  async function guardar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (carga.fase !== "lista") return;
    const { catalogo } = carga;
    const elegido = catalogo.proveedores.find((entrada) => entrada.id === proveedor);
    if (!elegido || !elegido.configurado) {
      setError(elegido?.motivo ?? "Elige un proveedor.");
      return;
    }
    if (modelo.trim() === "") {
      setError("Escribe el nombre del modelo.");
      return;
    }
    const defaultModel: ModelRef = { provider: proveedor, model: modelo.trim() };
    setGuardando(true);
    setError(null);
    try {
      const guardada = await putConfig({ ...catalogo.config, defaultModel });
      setCarga({ fase: "lista", catalogo: { ...catalogo, config: guardada } });
      alAvisar({ texto: `Modelo global: ${guardada.defaultModel.provider} / ${guardada.defaultModel.model}.`, tipo: "listo" });
    } catch (fallo) {
      setError(fallo instanceof ApiError ? fallo.message : "No pude guardar el modelo. Vuelve a intentarlo.");
    } finally {
      setGuardando(false);
    }
  }

  return (
    <section className="selector-modelo" aria-labelledby="selector-modelo-titulo">
      <p id="selector-modelo-titulo" className="etiqueta-grupo">
        Modelo global
      </p>
      {carga.fase === "cargando" ? <div className="esqueleto" aria-hidden="true" /> : null}
      {carga.fase === "error" ? (
        <p className="barra-aviso barra-aviso-error" role="alert">
          {carga.mensaje}
        </p>
      ) : null}
      {carga.fase === "lista" ? (
        <form className="selector-modelo-form" onSubmit={(evento) => void guardar(evento)}>
          <CampoModelo
            proveedores={carga.catalogo.proveedores}
            proveedor={proveedor}
            alCambiarProveedor={(id) => {
              setProveedor(id);
              setModelo(id === carga.catalogo.config.defaultModel.provider ? carga.catalogo.config.defaultModel.model : "");
            }}
            modelo={modelo}
            alCambiarModelo={setModelo}
            etiquetaProveedor="Proveedor"
          />
          {error ? (
            <p className="mensaje-error" role="alert">
              {error}
            </p>
          ) : null}
          <Boton variante="contorno" type="submit" cargando={guardando}>
            Guardar modelo
          </Boton>
        </form>
      ) : null}
    </section>
  );
}
