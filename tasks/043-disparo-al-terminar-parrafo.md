# 043 — Disparar el buddy al terminar un párrafo

**Estado:** pendiente
**Modelo asignado:** opus (cambia el disparador del buddy entre cliente, servidor y autosave; transversal)
**Historial:** —
**Plan:** `docs/plan-buddy.md`, meta 3, adenda 2026-12-02 (reemplaza el disparo por commit de autosave del 038)

## Objetivo

Que Maca lea cuando la persona termina un párrafo y hace una pausa corta, no 30 segundos después cuando el autosave hace commit.

## Contexto

- `src/server/buddy.ts` (`startBuddy`, `onUserCommit`, reglas de corte), `src/core/notes-repo.ts` (gancho `onUserCommit`, autosave §9.4)
- `src/app/(ui)/useNota.ts` (`AUTOSAVE_DEBOUNCE_MS = 800`), `src/app/(ui)/components/Editor.tsx`
- `src/app/api/note/route.ts` (`PUT`)
- `SPEC.md` §9.4, §16

## Interfaz exacta

1. **Qué es «terminar un párrafo».** Se dispara cuando se cumplen las dos:
   - el párrafo donde estaba el cursor quedó cerrado: la persona escribió un salto de línea doble (o un salto simple seguido de otra línea en blanco) o movió el cursor a otro párrafo, y el párrafo que deja termina en `.`, `?`, `!`, `:` o es un ítem de lista;
   - pasó una pausa de `buddy.pauseMs` (default 2500 ms) sin escribir.
   Párrafos de código (bloques con ``` ) y títulos solos no disparan.
2. **Dónde se detecta.** En el cliente, función pura `src/app/(ui)/parrafo-terminado.ts`:
   ```ts
   export function closedParagraph(prev: { doc: string; cursor: number }, next: { doc: string; cursor: number }): { from: number; to: number; text: string } | null;
   ```
   El editor la llama en cada cambio; si devuelve un párrafo, espera la pausa y llama `POST /api/buddy/paragraph` `{ path, from, to, text, baseHash }`.
3. **Servidor.** `startBuddy` suma `onParagraph(trigger: { notePath; from; to; text; baseHash })`. Antes de preguntar al router: guarda el texto pendiente (sin esperar el commit de autosave; usa el mismo camino que `PUT /api/note`), arma el diff del párrafo como líneas `+` y aplica las reglas de corte existentes (proactividad, turno en curso, mínimo de 40 caracteres, enfriamiento). Si el router dice sí, `think` con `selection` = ese párrafo.
4. **Autosave.** El disparo por `onUserCommit` queda detrás de `buddy.trigger: "paragraph" | "autosave"` (default `"paragraph"`) para comparar; no se borra todavía.
5. **Sin repetir.** Un párrafo cuyo texto ya pasó por el router (hash del texto normalizado) no vuelve a enviarse aunque el cursor entre y salga.
6. La interfaz muestra «Maca está leyendo…» desde que se envía el párrafo (040 ya tiene el indicador).

## Criterios de aceptación

- `tests/ui/parrafo-terminado.test.ts` (o donde viven las pruebas puras de la UI): doble salto, cambio de párrafo con el cursor, párrafo sin puntuación final, ítem de lista, bloque de código, título, edición en medio de un párrafo (no dispara).
- `tests/server/buddy.test.ts`: `onParagraph` respeta cada regla de corte, no repite el mismo párrafo y lanza `think` con la selección correcta; con `trigger: "autosave"` se comporta como antes.
- E2E con router falso: escribir un párrafo, Enter dos veces, esperar la pausa y ver el comentario, sin esperar 30 s.
- `SPEC.md` §9.4 y §16 actualizados.
- `pnpm typecheck`, `pnpm test` y `pnpm e2e` en verde.

## Fuera de alcance

- Cambiar `autosaveCommitSeconds` o el flujo de commits del usuario.
- El router en sí (042, 044).
