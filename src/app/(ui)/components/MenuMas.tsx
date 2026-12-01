"use client";

import { Ellipsis } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Boton } from "./Boton";

export type AccionMenu = {
  etiqueta: string;
  icono: ReactNode;
  onClick: () => void;
  disabled?: boolean;
};

type MenuMasProps = {
  acciones: readonly AccionMenu[];
};

/** Agrupa acciones secundarias de la cabecera en un desplegable «Más». */
export function MenuMas({ acciones }: MenuMasProps) {
  const [abierto, setAbierto] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);
  const listaId = useId();

  useEffect(() => {
    if (!abierto) return;
    function alPresionar(evento: MouseEvent) {
      if (!raiz.current?.contains(evento.target as Node)) setAbierto(false);
    }
    function alTeclear(evento: KeyboardEvent) {
      if (evento.key !== "Escape") return;
      setAbierto(false);
    }
    document.addEventListener("mousedown", alPresionar);
    document.addEventListener("keydown", alTeclear);
    return () => {
      document.removeEventListener("mousedown", alPresionar);
      document.removeEventListener("keydown", alTeclear);
    };
  }, [abierto]);

  return (
    <div ref={raiz} className="menu-mas">
      <Boton
        aria-expanded={abierto}
        aria-controls={listaId}
        icono={<Ellipsis size={15} strokeWidth={1.75} aria-hidden="true" />}
        onClick={() => setAbierto((actual) => !actual)}
      >
        Más
      </Boton>
      {abierto ? (
        <div id={listaId} className="menu-mas-lista aparece" role="group" aria-label="Más acciones de la nota">
          {acciones.map((accion) => (
            <button
              key={accion.etiqueta}
              type="button"
              className="menu-mas-item"
              disabled={accion.disabled}
              onClick={() => {
                setAbierto(false);
                accion.onClick();
              }}
            >
              {accion.icono}
              <span>{accion.etiqueta}</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
