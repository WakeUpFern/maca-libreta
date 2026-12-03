export const ARCHIVO_CONTEXTO = "AGENTS.md";

export const PLANTILLA_CONTEXTO = `# Contexto de la carpeta

## Objetivo

## Público

## Estilo

## No tocar
`;

export function rutaContexto(carpeta: string): string {
  return carpeta === "" ? ARCHIVO_CONTEXTO : `${carpeta}/${ARCHIVO_CONTEXTO}`;
}

export function carpetaDe(path: string): string {
  return path.split("/").slice(0, -1).join("/");
}

export function esMemoria(mensaje: string): boolean {
  return mensaje.split("\n")[0]?.trim() === "maca: memoria";
}
