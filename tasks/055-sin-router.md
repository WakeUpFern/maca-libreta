# 055 — Buddy sin router

**Estado:** pendiente (espera aprobación de Fernando)
**Modelo asignado:** sonnet (borra un módulo entero y cambia la decisión del buddy)
**Historial:** —
**Plan:** `/mnt/project-files/maca/propuesta-simplificar-riddled.md`

## Objetivo

Que Maca esté siempre leyendo y que el modelo decida si comenta, sin router ni interruptor.

## Contexto

- `src/server/buddy.ts`, `src/server/buddy-status.ts`, `src/server/decisions.ts`, `src/core/router/`
- `src/core/schemas.ts` (`AppConfig.router`, `AppConfig.buddy`)
- `src/app/api/buddy/`, `src/app/api/router/dataset/`, `src/app/api/comment/unhelpful/`
- `docker-compose.yml` y `docker/` (servicio de Laya, si existe)

## Interfaz exacta

- Se borran `src/core/router/`, `src/server/decisions.ts`, `/api/router/dataset`, `/api/buddy/decisions`, `/api/comment/unhelpful` y el servicio de Laya en compose.
- `AppConfig` pierde `router` y `buddy`. Un `config.json` viejo con esos campos se lee y se ignoran.
- `decide(trigger)` calla solo por: turno en curso, menos de 40 caracteres cambiados o enfriamiento de 10 minutos por nota (constante). Si no calla, corre `think` sin `hint`.
- Se quitan `MACA_ROUTER_URL` y `MACA_ROUTER_KEY`.
- El evento `buddy.decision` por SSE se queda solo para «Maca está leyendo…»; sin `confidence` ni `how`.

## Criterios de aceptación

- `tests/server/buddy.test.ts`: con la config por defecto, un cambio de 40 caracteres o más dispara un `think`; uno menor no; un segundo cambio antes de 10 minutos no.
- Si el modelo no llama herramientas, la nota y los comentarios no cambian.
- `pnpm typecheck` y `pnpm test` en verde; se borran las pruebas del router y de decisiones.

## Fuera de alcance

- Pasar el buddy a una sesión viva de Claude Code.
