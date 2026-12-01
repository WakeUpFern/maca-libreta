import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Marca } from "./Marca";

type BotonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "className" | "style" | "children"> & {
  variante?: "principal" | "solido" | "contorno" | "texto";
  tamano?: "app" | "portada";
  icono?: ReactNode;
  cargando?: boolean;
  ancho?: boolean;
  claseExtra?: string;
  etiqueta?: string;
  soloIcono?: boolean;
  children?: ReactNode;
};

export function Boton({
  variante = "contorno",
  tamano = "app",
  icono,
  soloIcono = false,
  etiqueta,
  cargando = false,
  ancho = false,
  claseExtra,
  children,
  type = "button",
  disabled,
  ...resto
}: BotonProps) {
  const clases = [
    "boton",
    `boton-${variante}`,
    tamano === "portada" ? "boton-portada" : "",
    soloIcono ? "boton-icono" : "",
    ancho ? "boton-ancho" : "",
    claseExtra ?? "",
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <button
      {...resto}
      type={type}
      className={clases}
      disabled={disabled || cargando}
      aria-busy={cargando || undefined}
      aria-label={soloIcono ? etiqueta : resto["aria-label"]}
    >
      <span className="boton-contenido">
        {icono}
        {soloIcono ? null : children}
      </span>
      {cargando ? (
        <span className="boton-cargando">
          <Marca tamano={16} trabajando />
        </span>
      ) : null}
    </button>
  );
}
