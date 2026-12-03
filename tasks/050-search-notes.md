# 050 — `searchNotes`

**Estado:** integrado (9f99721)
**Modelo asignado:** haiku (una función con interfaz y criterios dados)
**Historial:** intento 1 con worker-haiku (2026-12-03): aprobado, rama task/050-search-notes (dcaea4f)
**Plan:** `SPEC.md` §17.3

## Objetivo

Buscar texto en todas las notas del vault, sin distinguir mayúsculas ni acentos.

## Contexto

- `SPEC.md` §17.3
- `src/core/notes-repo.ts` (`listNotes`, `readNote`)

## Interfaz exacta

`src/core/search.ts` (nuevo), tal cual §17.3:

```ts
export type SearchHit = { path: string; line: number; snippet: string };
export async function searchNotes(repo: NotesRepo, query: string, opts?: { limit?: number }): Promise<SearchHit[]>;
export function normalizeForSearch(text: string): string; // NFD, sin marcas diacríticas, en minúsculas
```

- `line` empieza en 1.
- `limit` por defecto 30 y se recorta a 100.
- `snippet` es la línea completa si mide hasta 200 caracteres. Si es más larga, se toma una ventana de 200 centrada en la coincidencia, con `…` en los bordes recortados.
- Consulta vacía, solo espacios o de más de 200 caracteres → `[]`.
- Solo notas que devuelve `listNotes` (que ya ignora `.meta/`, `.notes-app/` y `.git/`).

## Criterios de aceptación

`tests/core/search.test.ts` con un repo temporal:

- `"cafe"` encuentra `"Café"` y `"CAFÉ"`.
- No devuelve coincidencias dentro de `.meta/comments.json`.
- Respeta `limit` y el orden por ruta y línea.
- Una línea de 1000 caracteres produce un `snippet` de máximo 202 caracteres (con los `…`) que contiene la coincidencia.
- Consulta vacía → `[]`.
- `pnpm typecheck` y `pnpm test` en verde.

## Fuera de alcance

- Rutas HTTP (051).
