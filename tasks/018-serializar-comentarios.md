# 018 — Acciones de comentario sin carreras

**Estado:** pendiente
**Modelo asignado:** haiku
**Historial:** —

## Objetivo

Que resolver, reabrir y responder un comentario nunca fallen con `turn_in_progress` por pulsar dos acciones seguidas.

## Contexto

- `CLAUDE.md`
- `tasks/016-e2e.md` (sección Reporte y revisión: causa raíz)
- `src/app/(ui)/components/NotaVista.tsx` (`cambiarEstado` y respuestas), `src/app/(ui)/components/HiloComentario.tsx`, `src/app/(ui)/components/PanelComentarios.tsx`

## Interfaz exacta

- En el cliente, las operaciones de comentario (`resolve`, `reopen`, `reply` sin IA) se encolan: cada una espera a que termine la anterior antes de enviar su POST. La actualización optimista se mantiene.
- Mientras una operación de un comentario está en vuelo, sus botones muestran el estado de carga de la guía (no se deshabilita todo el panel).
- Sin cambios en el servidor ni en la API.

## Criterios de aceptación

- E2E nuevo en `tests/e2e/comentarios.spec.ts`: con dos comentarios sembrados, resolver uno y de inmediato el otro, sin esperar avisos → ambos quedan resueltos en `comments.json` y no aparece ningún aviso de error. Correrlo con `--repeat-each=10`: 10/10.
- `pnpm typecheck`, `pnpm test` y `pnpm e2e` en verde.

## Fuera de alcance

- Turnos de IA (siguen respondiendo 409 si ya hay uno; la interfaz ya bloquea acciones de IA durante un turno).
