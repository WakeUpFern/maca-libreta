"use client";

import { ArrowUp, Square } from "lucide-react";
import { type KeyboardEvent, useState } from "react";
import { Boton } from "./Boton";
import { AreaCampo } from "./Campo";

type PedirAMacaProps = {
  ocupado: boolean;
  alEnviar: (mensaje: string) => void;
  alDetener: () => void;
};

/** El campo «Pídele a Maca» del panel: lanza `ask` sin selección. */
export function PedirAMaca({ ocupado, alEnviar, alDetener }: PedirAMacaProps) {
  const [borrador, setBorrador] = useState("");

  function enviar() {
    const texto = borrador.trim();
    if (texto === "" || ocupado) return;
    setBorrador("");
    alEnviar(texto);
  }

  function alTeclear(evento: KeyboardEvent<HTMLTextAreaElement>) {
    if (evento.key === "Enter" && !evento.shiftKey && !evento.nativeEvent.isComposing) {
      evento.preventDefault();
      enviar();
    }
  }

  return (
    <div className="compositor">
      <AreaCampo
        etiqueta="Pídele a Maca"
        ocultarEtiqueta
        value={borrador}
        onChange={(evento) => setBorrador(evento.target.value)}
        onKeyDown={alTeclear}
        placeholder="Pídele a Maca"
      />
      {ocupado ? (
        <Boton variante="solido" soloIcono etiqueta="Detener" icono={<Square size={15} strokeWidth={1.75} aria-hidden="true" />} onClick={alDetener} />
      ) : (
        <Boton
          variante="principal"
          soloIcono
          etiqueta="Enviar"
          disabled={borrador.trim() === ""}
          icono={<ArrowUp size={16} strokeWidth={2.25} aria-hidden="true" />}
          onClick={enviar}
        />
      )}
    </div>
  );
}
