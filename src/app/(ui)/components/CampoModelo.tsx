"use client";

import { useId } from "react";
import type { ProveedorCatalogo } from "../modelos";
import { avisoDeProveedor, etiquetaProveedor as nombreProveedor, proveedorElegible } from "../claude-code";
import { Campo } from "./Campo";

function conCodigo(texto: string) {
  return texto.split("`").map((trozo, indice) => (indice % 2 === 1 ? <code key={indice}>{trozo}</code> : trozo));
}

type CampoModeloProps = {
  proveedores: readonly ProveedorCatalogo[];
  proveedor: string;
  alCambiarProveedor: (id: string) => void;
  modelo: string;
  alCambiarModelo: (texto: string) => void;
  etiquetaProveedor: string;
  /** Si se pasa, la primera opción es "heredar" (proveedor vacío) con este texto. */
  opcionHeredar?: string;
};

/** Proveedor y nombre del modelo. Los proveedores sin key aparecen deshabilitados con su motivo. */
export function CampoModelo({
  proveedores,
  proveedor,
  alCambiarProveedor,
  modelo,
  alCambiarModelo,
  etiquetaProveedor,
  opcionHeredar,
}: CampoModeloProps) {
  const id = useId();
  const listaId = `${id}-modelos`;
  const elegido = proveedores.find((entrada) => entrada.id === proveedor);
  const aviso = avisoDeProveedor(elegido);
  return (
    <div className="campo-modelo">
      <div className="campo">
        <label htmlFor={`${id}-proveedor`} className="campo-etiqueta">
          {etiquetaProveedor}
        </label>
        <select
          id={`${id}-proveedor`}
          className="campo-control campo-select"
          value={proveedor}
          onChange={(evento) => alCambiarProveedor(evento.target.value)}
        >
          {opcionHeredar !== undefined ? <option value="">{opcionHeredar}</option> : null}
          {proveedores.map((entrada) => (
            <option key={entrada.id} value={entrada.id} disabled={!proveedorElegible(entrada)}>
              {entrada.motivo ? `${nombreProveedor(entrada)} (${entrada.motivo})` : nombreProveedor(entrada)}
            </option>
          ))}
        </select>
        {aviso ? (
          <p className="barra-aviso barra-aviso-atencion" role="status">
            {conCodigo(aviso)}
          </p>
        ) : null}
      </div>
      {proveedor !== "" ? (
        <>
          <Campo
            etiqueta="Modelo"
            value={modelo}
            onChange={(evento) => alCambiarModelo(evento.target.value)}
            list={listaId}
            placeholder="Elige de la lista o escribe el ID del modelo"
            autoComplete="off"
          />
          <datalist id={listaId}>
            {(elegido?.modelos ?? []).map((nombre) => (
              <option key={nombre} value={nombre} />
            ))}
          </datalist>
        </>
      ) : null}
    </div>
  );
}
