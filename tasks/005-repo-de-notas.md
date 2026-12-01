# 005 — Repo de notas: disco, git, mutex y autosave

**Estado:** integrado (de87315)
**Modelo asignado:** sonnet (varias piezas conectadas: fs, git, temporizador, mutex)
**Historial:** —

## Objetivo

Implementar `src/core/notes-repo.ts`: operaciones de notas sobre el vault con git real, según `SPEC.md` §3, §9.1, §9.2, §9.4, §9.5 y §9.6.

## Contexto

- `CLAUDE.md`
- `SPEC.md` §3, §4 (`AppConfig`, `CommitInfo`), §9 completo
- `src/core/schemas.ts`, `src/core/paths.ts`

## Interfaz exacta

```ts
export type Person = { name: string; email: string };
export const AI_EMAIL = "ai@local";

export class RepoError extends Error {
  constructor(readonly code: "not_found" | "already_exists" | "hash_mismatch" | "turn_in_progress" | "repo_busy" | "revert_conflict" | "invalid_meta", message: string, readonly detail?: unknown);
}

export interface NotesRepo {
  readonly dir: string;
  listNotes(): Promise<{ path: string; updatedAt: string }[]>;
  readNote(path: string): Promise<{ content: string; hash: string }>;
  createNote(path: string, content: string): Promise<{ hash: string; sha: string }>; // commit del usuario
  saveNote(path: string, content: string, baseHash: string): Promise<{ hash: string }>; // sin commit; agenda autosave
  renameNote(from: string, to: string): Promise<{ sha: string }>;  // mueve .md y .meta/
  deleteNote(path: string): Promise<{ sha: string }>;              // borra .md y .meta/
  readFile(relPath: string): Promise<string | null>;               // cualquier archivo del vault (para .meta)
  /** Escribe los archivos dados y hace UN commit solo con esas rutas. */
  commitFiles(files: { path: string; content: string | null }[], author: Person, message: string): Promise<{ sha: string } | { sha: null }>;
  /** Commit del usuario "docs: autosave" con todo lo pendiente; no-op si no hay cambios. Llama a beforeUserCommit antes. */
  flushUserChanges(): Promise<{ sha: string | null }>;
  history(path: string, limit?: number): Promise<CommitInfo[]>;
  diff(sha: string, path: string): Promise<{ sha: string; patch: string; files: string[] }>;
  /** git revert de un commit de IA; vacía cambios del usuario antes. Conflicto -> abort + RepoError revert_conflict con el patch en detail. */
  revert(sha: string, path: string, beforeCommit?: (paths: string[]) => Promise<{ path: string; content: string | null }[]>): Promise<{ sha: string }>;
  /** Ejecuta fn con el mutex del repo; si está tomado lanza turn_in_progress. */
  withLock<T>(fn: () => Promise<T>): Promise<T>;
  close(): Promise<void>; // vacía el autosave pendiente y cancela temporizadores
}

export function sha256(text: string): string;
export async function openNotesRepo(opts: {
  dir: string;
  user: Person;
  autosaveCommitSeconds: number;
  /** Hook para reanclar antes de cada commit del usuario (lo conecta el ticket 006). Devuelve archivos extra a incluir. */
  beforeUserCommit?: (changedNotes: string[]) => Promise<{ path: string; content: string | null }[]>;
}): Promise<NotesRepo>;
```

- Usa `simple-git` (versión fija) y siempre pasa `-c user.name=… -c user.email=…`; no dependas del git global.
- `openNotesRepo` hace `git init` + commit inicial si la carpeta no es repo, y crea `.notes-app/config.json` solo si no existe (con `AppConfig` por defecto de §4).
- Los commits de IA los hace `commitFiles` con autor y committer `<modelo> <ai@local>`; el mensaje lo arma quien llama.
- Escritura atómica de archivos (escribir a temporal y `rename`).
- `repo_busy` si existe `.git/MERGE_HEAD`, `.git/REVERT_HEAD` o `.git/CHERRY_PICK_HEAD`.

## Criterios de aceptación

Pruebas en `tests/core/notes-repo.test.ts` con repos temporales reales (sin mocks de git):

- AC1: `createNote` crea el `.md` y un commit cuyo autor es el usuario y que solo toca ese archivo.
- `saveNote` con `baseHash` viejo → `hash_mismatch`; con el correcto escribe sin commit; tras `autosaveCommitSeconds` (usa fake timers o 1 s) hay un commit `docs: autosave`.
- `renameNote` y `deleteNote` mueven/borran `.meta/` en el mismo commit.
- `commitFiles` con autor IA → `git log -1 --format=%ae` es `ai@local` y `git show --stat` lista solo esas rutas.
- AC6: commit IA que cambia el párrafo A, luego el usuario cambia el párrafo C y hace flush, `revert` del commit IA → A vuelve al original y C se conserva. Variante con conflicto (el usuario cambió la misma línea) → `revert_conflict`, repo sin `REVERT_HEAD` y árbol limpio.
- `withLock` concurrente → el segundo lanza `turn_in_progress`.
- `pnpm typecheck` y `pnpm test` en verde.

## Fuera de alcance

- No leas ni modifiques `comments.json`/`drawings.json` (ticket 006); solo expón el hook `beforeUserCommit`.
- Nada de agente ni API.

## Reporte y revisión

- worker-sonnet: PASS, rama `task/005-repo-de-notas` @ f42f15d; 30 pruebas nuevas, 193 en total.
- Líder: aprobado. `reset --hard` solo ocurre tras un revert fallido, con el árbol ya vaciado por el flush previo. Pendiente para 010: validar `config.json` con Zod al leerlo (aquí se crea sin validar).
