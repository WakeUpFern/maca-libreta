import { lstat, realpath } from "node:fs/promises";
import { dirname, join, resolve, sep } from "node:path";
import { InvalidPathError, normalizeNotePath } from "./note-path";

export { InvalidPathError, isNotePath, metaDirOf, normalizeNotePath } from "./note-path";

function invalid(reason: string): InvalidPathError {
  return new InvalidPathError(`ruta de nota inválida: ${reason}`);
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
