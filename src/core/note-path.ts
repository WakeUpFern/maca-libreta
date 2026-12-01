// Parte pura de paths.ts (sin node:fs): la importan los esquemas, que también viajan al cliente.

export class InvalidPathError extends Error {
  readonly code = "invalid_path";
}

const MAX_BYTES = 255;

function invalid(reason: string): InvalidPathError {
  return new InvalidPathError(`ruta de nota inválida: ${reason}`);
}

/** Valida y normaliza (NFC) una ruta de nota relativa. Lanza InvalidPathError. */
export function normalizeNotePath(input: string): string {
  const path = input.normalize("NFC");
  if (new TextEncoder().encode(path).length > MAX_BYTES) {
    throw invalid("más de 255 bytes");
  }
  for (const segment of path.split("/")) {
    if (segment === "") throw invalid("segmento vacío o ruta absoluta");
    if (segment === "." || segment === "..") throw invalid("segmento . o ..");
    if (segment.startsWith(".")) throw invalid("segmento oculto");
    if (segment.endsWith(".md.meta")) throw invalid("dentro de una carpeta .meta");
  }
  if (!path.endsWith(".md")) throw invalid("debe terminar en .md");
  return path;
}

/** Carpeta .meta de una nota: "a/b.md" -> "a/b.md.meta" */
export function metaDirOf(notePath: string): string {
  return `${notePath}.meta`;
}

/** true si la ruta relativa es una nota (no está en .notes-app/ ni dentro de *.md.meta/) */
export function isNotePath(relPath: string): boolean {
  try {
    normalizeNotePath(relPath);
    return true;
  } catch (error) {
    if (error instanceof InvalidPathError) return false;
    throw error;
  }
}
