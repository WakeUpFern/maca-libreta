# 006 — Almacén de comentarios y dibujos con reanclaje

**Estado:** integrado (aab1bfe)
**Modelo asignado:** sonnet
**Historial:** —

## Objetivo

Implementar `src/core/comments-store.ts` y `src/core/drawings-store.ts`, y conectarlos al hook `beforeUserCommit` del repo para reanclar en cada commit (`SPEC.md` §10.3).

## Contexto

- `CLAUDE.md`
- `SPEC.md` §3, §4 (`Comment`, `CommentsFile`, `Drawing`, `DrawingsFile`, `NoteSettings`, `NoteView`), §10.3, §11.2
- `src/core/schemas.ts`, `src/core/paths.ts`, `src/core/anchoring.ts`, `src/core/notes-repo.ts`, `src/core/svg-sanitize.ts`

## Interfaz exacta

```ts
// comments-store.ts
export function parseCommentsFile(json: string | null, filePath: string): CommentsFile; // null -> vacío; inválido -> RepoError invalid_meta
export function serializeCommentsFile(f: CommentsFile): string;                          // JSON con 2 espacios y salto final
/** Reancla todos los comentarios contra text (§10.3). Devuelve los comentarios actualizados y sus rangos. */
export function reanchorComments(text: string, comments: Comment[]): { comments: Comment[]; ranges: Map<string, Range | null>; changed: boolean };
export function newCommentId(): string; // "c_" + ULID

// drawings-store.ts
export function parseDrawingsFile(json: string | null, filePath: string): DrawingsFile;
export function serializeDrawingsFile(f: DrawingsFile): string;
export function reanchorDrawings(text: string, drawings: Drawing[]): { drawings: Drawing[]; ranges: Map<string, Range | null>; changed: boolean };
export function newDrawingId(): string; // "d_" + ULID

// note-view.ts
/** Arma NoteView leyendo .md, settings.json, comments.json, drawings.json y cada .svg (re-sanitizado al servir). No escribe. */
export async function loadNoteView(repo: NotesRepo, path: string): Promise<NoteView>;
/** Implementación de beforeUserCommit: reancla y devuelve los .json que cambiaron. */
export function makeReanchorHook(repo: NotesRepo): (changedNotes: string[]) => Promise<{ path: string; content: string | null }[]>;
```

Generación de ULID sin dependencias (o `ulid` si prefieres, anotándolo).

## Criterios de aceptación

`tests/core/comments-store.test.ts`, `tests/core/drawings-store.test.ts`, `tests/core/note-view.test.ts`:

- AC4 (núcleo): comentario sobre "el gato negro duerme"; el usuario cambia a "el gato blanco duerme", flush → comentario `open` con `exact` actualizado en el commit; el usuario borra la frase, flush → `orphaned`; la vuelve a escribir → `open`.
- Los `resolved` conservan su estado al reanclar.
- `comments.json` inválido → `invalid_meta` y el archivo no se sobrescribe.
- `loadNoteView` no modifica nada (`git status --porcelain` vacío después) y re-sanitiza un `.svg` con `<script>` escrito a mano en disco (AC9, parte de lectura).
- `pnpm typecheck` y `pnpm test` en verde.

## Fuera de alcance

- No implementes herramientas del agente ni rutas API.

## Reporte y revisión

- worker-sonnet: PASS, rama `task/006-comentarios-y-dibujos` @ 6b85e3f; 213 pruebas en verde, AC4 de núcleo con tres flushes reales.
- Líder: aprobado.
