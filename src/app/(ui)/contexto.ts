import type { TurnEvent } from "../../core/agent/events";

export const ARCHIVO_CONTEXTO = "AGENTS.md";

export const PLANTILLA_CONTEXTO = `# Contexto de la carpeta

## Objetivo

## Público

## Estilo

## No tocar
`;

export type ContextoLeido = { rutas: string[]; recortado: boolean };

type EventoContexto = Extract<TurnEvent, { type: "context.loaded" }>;

export function contextoLeido(evento: EventoContexto): ContextoLeido {
  return { rutas: evento.sources.map((fuente) => fuente.path), recortado: evento.sources.some((fuente) => fuente.truncated) };
}

export function textoContextoLeido(cantidad: number): string {
  return cantidad === 1 ? "Leyó 1 archivo de contexto" : `Leyó ${cantidad} archivos de contexto`;
}

export function rutaContexto(carpeta: string): string {
  return carpeta === "" ? ARCHIVO_CONTEXTO : `${carpeta}/${ARCHIVO_CONTEXTO}`;
}

export function carpetaDe(path: string): string {
  return path.split("/").slice(0, -1).join("/");
}

export function esMemoria(mensaje: string): boolean {
  return mensaje.split("\n")[0]?.trim() === "maca: memoria";
}
