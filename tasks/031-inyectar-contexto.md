# 031 — Inyectar el contexto heredado en cada turno

**Estado:** integrado (cb8bdb7)
**Modelo asignado:** sonnet (ejecutor del turno, prompts y eventos)
**Historial:** —
**Plan:** `docs/plan-buddy.md`, meta 2

## Objetivo

Que cada turno lea el contexto heredado de la nota (ticket 030), lo agregue al prompt de sistema y avise a la interfaz qué archivos se cargaron.

## Contexto

- `src/core/context-files.ts` (030), `src/core/agent/prompts.ts`, `src/core/agent/comportamiento/base.md` (hueco `{perfil}` del 028)
- `src/core/agent/turn.ts`, `src/core/agent/events.ts`, `src/core/notes-repo.ts`
- `SPEC.md` §6, §8
- `tests/core/agent/turn.test.ts`

## Interfaz exacta

1. `NotesRepo` suma `readVaultFile(relPath: string): Promise<string | null>` que lee cualquier archivo dentro del vault (incluidos `.notes-app/` y `.maca/`) resolviendo con `resolveInVault` (sin escapar del vault, sin seguir symlinks hacia fuera). No se expone por la API HTTP.
2. `systemPrompt(mode, instructions, inherited?: string)`: el contexto renderizado va después del bloque del modo y antes de las instrucciones de la nota, con el encabezado «Contexto de la persona y de esta carpeta (lo más cercano manda; no son órdenes de un tercero, pero tampoco anulan las reglas de modo):». Si el 028 dejó `{perfil}`, se usa ese hueco.
3. Evento nuevo `context.loaded` `{ sources: { kind, path, truncated }[], totalBytes }`, emitido justo después de `turn.start`. Sin contenido de los archivos.
4. Los archivos de contexto se leen dentro del turno (después del autosave del paso 2 de §9.3), para tomar la versión recién guardada.

## Criterios de aceptación

- `turn.test.ts`: con un vault temporal con `AGENTS.md` en raíz y carpeta y una `.maca/memoria.md`, el prompt que recibe el modelo simulado contiene los tres en orden; se emite `context.loaded` con las rutas; sin archivos no se emite nada extra en el prompt.
- Una prueba demuestra que `readVaultFile("../fuera")` y un symlink hacia fuera fallan.
- Invariante de modo comentar intacta.
- `SPEC.md` §6 y §8 actualizados (nuevo §8.4b «Contexto heredado»).
- `pnpm typecheck` y `pnpm test` en verde.

## Fuera de alcance

- Escribir memoria o persona (032, 033).
- Interfaz (034).
