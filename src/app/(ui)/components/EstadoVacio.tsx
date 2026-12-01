import type { ReactNode } from "react";
import { Marca } from "./Marca";

type EstadoVacioProps = {
  titulo: string;
  texto: string;
  accion?: ReactNode;
  icono?: ReactNode;
};

export function EstadoVacio({ titulo, texto, accion, icono }: EstadoVacioProps) {
  return (
    <div className="vacio">
      <span className="vacio-icono" aria-hidden="true">
        {icono ?? <Marca tamano={20} />}
      </span>
      <h2 className="vacio-titulo">{titulo}</h2>
      <p className="vacio-texto">{texto}</p>
      {accion}
    </div>
  );
}
