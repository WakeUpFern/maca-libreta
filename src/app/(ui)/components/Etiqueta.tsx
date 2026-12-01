import type { ReactNode } from "react";

type EtiquetaProps = {
  tono?: "neutro" | "acento" | "listo" | "atencion" | "error";
  forma?: "estado" | "chip";
  children: ReactNode;
};

export function Etiqueta({ tono = "neutro", forma = "chip", children }: EtiquetaProps) {
  return (
    <span className={`etiqueta etiqueta-${forma}`} data-tono={tono}>
      {forma === "estado" ? <span className="etiqueta-punto" aria-hidden="true" /> : null}
      {children}
    </span>
  );
}
