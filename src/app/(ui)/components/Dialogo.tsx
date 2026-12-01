import { X } from "lucide-react";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { Boton } from "./Boton";

type DialogoProps = {
  abierto: boolean;
  titulo: string;
  descripcion?: string;
  acciones: ReactNode;
  alCerrar: () => void;
  alEnviar?: () => void;
  sinValidacionNativa?: boolean;
  children?: ReactNode;
};

export function Dialogo({ abierto, titulo, descripcion, acciones, alCerrar, alEnviar, sinValidacionNativa, children }: DialogoProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const tituloId = useId();

  useEffect(() => {
    const dialogo = ref.current;
    if (!dialogo) return;
    if (abierto && !dialogo.open) dialogo.showModal();
    if (!abierto && dialogo.open) dialogo.close();
  }, [abierto]);

  return (
    <dialog
      ref={ref}
      className="dialogo"
      aria-labelledby={tituloId}
      onCancel={(evento) => {
        evento.preventDefault();
        alCerrar();
      }}
      onClick={(evento) => {
        if (evento.target === evento.currentTarget) alCerrar();
      }}
    >
      {abierto ? (
        <form
          method="dialog"
          noValidate={sinValidacionNativa}
          onSubmit={(evento) => {
            evento.preventDefault();
            alEnviar?.();
          }}
        >
          <div className="dialogo-cabecera">
            <div>
              <h2 id={tituloId} className="dialogo-titulo">
                {titulo}
              </h2>
              {descripcion ? <p className="dialogo-descripcion">{descripcion}</p> : null}
            </div>
            <Boton
              variante="texto"
              soloIcono
              etiqueta="Cerrar"
              icono={<X size={16} strokeWidth={1.75} aria-hidden="true" />}
              onClick={alCerrar}
            />
          </div>
          <div className="dialogo-cuerpo">{children}</div>
          <div className="dialogo-acciones">{acciones}</div>
        </form>
      ) : null}
    </dialog>
  );
}
