"use client";

import { ArrowUp, Square } from "lucide-react";
import { type KeyboardEvent, useState } from "react";
import type { EstadoTurno } from "../useTurno";
import { Boton } from "./Boton";
import { AreaCampo } from "./Campo";
import { Marca } from "./Marca";
import { Trabajando } from "./Trabajando";

export type MensajeChat =
  | { rol: "persona"; texto: string }
  | { rol: "ia"; texto: string; pasos: number; segundos: number; error?: string };

type ChatNotaProps = {
  mensajes: readonly MensajeChat[];
  turno: EstadoTurno;
  alEnviar: (mensaje: string) => void;
  alDetener: () => void;
};

export function ChatNota({ mensajes, turno, alEnviar, alDetener }: ChatNotaProps) {
  const [borrador, setBorrador] = useState("");
  const escribiendoChat = turno.activo && turno.accion === "chat";

  function enviar() {
    const texto = borrador.trim();
    if (texto === "" || turno.activo) return;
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
    <div className="chat">
      <div className="chat-conversacion" data-testid="chat-conversacion">
        {mensajes.length === 0 && !escribiendoChat ? (
          <div className="chat-vacio">
            <Marca tamano={26} />
            <p className="chat-vacio-titulo">¿En qué trabajo ahora?</p>
            <p className="chat-vacio-texto">Pídeme un cambio en la nota y lo hago directo sobre el texto.</p>
          </div>
        ) : null}
        {mensajes.map((mensaje, indice) =>
          mensaje.rol === "persona" ? (
            <p key={indice} className="chat-persona">
              {mensaje.texto}
            </p>
          ) : (
            <div key={indice} className="chat-ia">
              <p className="chat-ia-pasos">
                Trabajó {mensaje.pasos} {mensaje.pasos === 1 ? "paso" : "pasos"} · {mensaje.segundos.toFixed(0)} s
              </p>
              {mensaje.texto !== "" ? <p className="chat-ia-texto">{mensaje.texto}</p> : null}
              {mensaje.error ? (
                <p className="mensaje-error" role="alert">
                  {mensaje.error}
                </p>
              ) : null}
            </div>
          ),
        )}
        {escribiendoChat ? (
          <div className="chat-ia">
            <Trabajando turno={turno} />
            {turno.texto !== "" ? <p className="chat-ia-texto">{turno.texto}</p> : null}
          </div>
        ) : null}
      </div>

      <div className="compositor">
        <AreaCampo
          etiqueta="Mensaje para la IA"
          ocultarEtiqueta
          value={borrador}
          onChange={(evento) => setBorrador(evento.target.value)}
          onKeyDown={alTeclear}
          placeholder="Pide un cambio en la nota"
          ayuda="Enter envía y Shift+Enter agrega una línea."
        />
        {turno.activo ? (
          <Boton variante="solido" soloIcono etiqueta="Detener" icono={<Square size={15} strokeWidth={1.75} aria-hidden="true" />} onClick={alDetener} />
        ) : (
          <Boton
            variante="principal"
            soloIcono
            etiqueta="Enviar al chat"
            disabled={borrador.trim() === ""}
            icono={<ArrowUp size={16} strokeWidth={2.25} aria-hidden="true" />}
            onClick={enviar}
          />
        )}
      </div>
    </div>
  );
}
