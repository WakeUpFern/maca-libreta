# 018 — Acciones de comentario sin carreras

**Estado:** integrado (2601281)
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

## Historial

- Intento 1 (worker-sonnet): PASS. Rama `task/018-serializar-comentarios` @ 5ae0669. Cola serial por nota en `NotaVista.tsx`, prop `enVuelo` con estado de carga por comentario. E2E nuevo 10/10 con `--repeat-each=10`; typecheck, 295 pruebas unitarias y e2e completo (21 pasan, 2 condicionadas) en verde.

## Revisión del líder

Aprobado. Leí el diff contra los criterios.

- La cola y el estado `enVuelo` cumplen la interfaz: un POST a la vez, actualización optimista intacta, botones con carga por comentario.
- Cambio de comportamiento aceptado: reabrir ya no llama a `refrescar()`, fusiona el `Comment` que devuelve `/api/comment/reopen` (incluye `status` "open" u "orphaned"). `refrescar()` pisaba el estado optimista de operaciones en cola. El `range` lo sigue calculando el cliente con el mismo anclaje.
- El revert en error ahora es por comentario, no una foto de toda la lista. Mejor.
- No se lanzó thermo-nuclear-review (no está disponible como tipo de agente en esta sesión).
