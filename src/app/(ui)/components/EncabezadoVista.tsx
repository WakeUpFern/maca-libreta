import type { ReactNode } from "react";

type EncabezadoVistaProps = {
  titulo: string;
  apoyo?: ReactNode;
  acciones?: ReactNode;
};

export function EncabezadoVista({ titulo, apoyo, acciones }: EncabezadoVistaProps) {
  return (
    <header className="encabezado">
      <div className="encabezado-texto">
        <h1 className="encabezado-titulo">{titulo}</h1>
        {apoyo ? <p className="encabezado-apoyo">{apoyo}</p> : null}
      </div>
      {acciones ? <div className="encabezado-acciones">{acciones}</div> : null}
    </header>
  );
}
