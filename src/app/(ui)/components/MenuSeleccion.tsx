"use client";

import { type FormEvent, useState } from "react";
import { Boton } from "./Boton";
import { Campo } from "./Campo";
import type { SeleccionEditor } from "./Editor";

const ANCHO_MENU = 540;

type MenuSeleccionProps = {
  seleccion: SeleccionEditor;
  ocupado: boolean;
  alPedir: (mensaje: string, seleccion: SeleccionEditor) => void;
};

export function MenuSeleccion({ seleccion, ocupado, alPedir }: MenuSeleccionProps) {
  const [mensaje, setMensaje] = useState("");

  const encima = seleccion.arriba > 96;
  const posicion = encima ? { bottom: seleccion.alto - seleccion.arriba + 8 } : { top: seleccion.abajo + 8 };
  const izquierda = Math.max(8, Math.min(seleccion.izquierda, seleccion.ancho - ANCHO_MENU));

  function enviar(evento: FormEvent) {
    evento.preventDefault();
    const texto = mensaje.trim();
    if (texto === "") return;
    alPedir(texto, seleccion);
  }

  return (
    <div
      className="menu-seleccion"
      role="toolbar"
      aria-label="Acciones sobre el texto seleccionado"
      style={{ ...posicion, left: izquierda, maxWidth: seleccion.ancho - izquierda - 8 }}
      onMouseDown={(evento) => {
        if (!(evento.target instanceof Element && evento.target.closest("input"))) evento.preventDefault();
      }}
    >
      <form className="menu-seleccion-pregunta" onSubmit={enviar}>
        <Campo
          etiqueta="Pídele a Maca"
          ocultarEtiqueta
          value={mensaje}
          onChange={(evento) => setMensaje(evento.target.value)}
          placeholder="Pídele a Maca"
          autoComplete="off"
        />
        <Boton variante="solido" type="submit" disabled={ocupado || mensaje.trim() === ""}>
          Enviar
        </Boton>
      </form>
    </div>
  );
}
