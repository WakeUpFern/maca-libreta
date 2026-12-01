"use client";

import { Layers, Lightbulb, MessageCircleQuestionMark, PenTool, Scale } from "lucide-react";
import { type FormEvent, useState } from "react";
import { Boton } from "./Boton";
import { Campo } from "./Campo";
import type { SeleccionEditor } from "./Editor";

export type AccionSeleccion = "explain" | "challenge" | "deepen" | "draw";

const ACCIONES: { accion: AccionSeleccion; etiqueta: string; icono: typeof Lightbulb }[] = [
  { accion: "explain", etiqueta: "Explicar", icono: Lightbulb },
  { accion: "challenge", etiqueta: "Cuestionar", icono: Scale },
  { accion: "deepen", etiqueta: "Profundizar", icono: Layers },
  { accion: "draw", etiqueta: "Dibujar", icono: PenTool },
];

const ANCHO_MENU = 540;

type MenuSeleccionProps = {
  seleccion: SeleccionEditor;
  ocupado: boolean;
  alAccion: (accion: AccionSeleccion, seleccion: SeleccionEditor) => void;
  alPreguntar: (pregunta: string, seleccion: SeleccionEditor) => void;
};

export function MenuSeleccion({ seleccion, ocupado, alAccion, alPreguntar }: MenuSeleccionProps) {
  const [preguntando, setPreguntando] = useState(false);
  const [pregunta, setPregunta] = useState("");

  const encima = seleccion.arriba > 96;
  const posicion = encima ? { bottom: seleccion.alto - seleccion.arriba + 8 } : { top: seleccion.abajo + 8 };
  const izquierda = Math.max(8, Math.min(seleccion.izquierda, seleccion.ancho - ANCHO_MENU));

  function enviar(evento: FormEvent) {
    evento.preventDefault();
    const texto = pregunta.trim();
    if (texto === "") return;
    alPreguntar(texto, seleccion);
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
      onKeyDown={(evento) => {
        if (evento.key === "Escape") setPreguntando(false);
      }}
    >
      {preguntando ? (
        <form className="menu-seleccion-pregunta" onSubmit={enviar}>
          <Campo
            etiqueta="Tu pregunta sobre el pasaje"
            ocultarEtiqueta
            value={pregunta}
            onChange={(evento) => setPregunta(evento.target.value)}
            placeholder="¿Qué quieres preguntar sobre este pasaje?"
            autoComplete="off"
            autoFocus
          />
          <Boton variante="solido" type="submit" disabled={ocupado || pregunta.trim() === ""}>
            Preguntar
          </Boton>
        </form>
      ) : (
        <>
          {ACCIONES.map(({ accion, etiqueta, icono: Icono }) => (
            <Boton
              key={accion}
              variante="texto"
              disabled={ocupado}
              icono={<Icono size={15} strokeWidth={1.75} aria-hidden="true" />}
              onClick={() => alAccion(accion, seleccion)}
            >
              {etiqueta}
            </Boton>
          ))}
          <Boton
            variante="texto"
            disabled={ocupado}
            icono={<MessageCircleQuestionMark size={15} strokeWidth={1.75} aria-hidden="true" />}
            onClick={() => setPreguntando(true)}
          >
            Preguntar
          </Boton>
        </>
      )}
    </div>
  );
}
