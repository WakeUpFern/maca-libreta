"use client";

import { useId } from "react";
import type { ProveedorCatalogo } from "../modelos";
import { Campo } from "./Campo";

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
            <option key={entrada.id} value={entrada.id} disabled={!entrada.configurado}>
              {entrada.motivo ? `${entrada.id} (${entrada.motivo})` : entrada.id}
            </option>
          ))}
        </select>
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
