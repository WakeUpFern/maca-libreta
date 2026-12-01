import { lstat, realpath } from "node:fs/promises";
import { dirname, join, resolve, sep } from "node:path";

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
  if (Buffer.byteLength(path, "utf8") > MAX_BYTES) {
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

function isErrno(error: unknown, code: string): boolean {
  return error instanceof Error && "code" in error && error.code === code;
}

/** Realpath del primer ancestro (o de la propia ruta) que exista. Rechaza symlinks colgantes. */
async function nearestRealpath(path: string): Promise<string> {
  let current = path;
  for (;;) {
    try {
      return await realpath(current);
    } catch (error) {
      if (!isErrno(error, "ENOENT") && !isErrno(error, "ENOTDIR")) throw error;
      const entry = await lstat(current).catch(() => undefined);
      if (entry?.isSymbolicLink()) throw invalid("symlink sin destino");
      const parent = dirname(current);
      if (parent === current) throw error;
      current = parent;
    }
  }
}

/** Ruta absoluta dentro del vault; resuelve realpath del padre existente más cercano y lanza InvalidPathError si sale de vaultDir. */
export async function resolveInVault(vaultDir: string, notePath: string): Promise<string> {
  const normalized = normalizeNotePath(notePath);
  const root = await realpath(resolve(vaultDir));
  const existing = await nearestRealpath(join(root, normalized));
  if (existing !== root && !existing.startsWith(root + sep)) {
    throw invalid("la ruta sale del vault");
  }
  return join(resolve(vaultDir), normalized);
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
