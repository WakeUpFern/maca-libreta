# 055 — Buddy siempre activo, router opcional

**Estado:** integrado (7839634)
**Modelo asignado:** sonnet (cambia la decisión del buddy y borra rutas y config)
**Historial:** sonnet, intento 1: PASS con un desvío de SPEC §9.4; feedback abajo. Sonnet, ronda 1 (1bcdda0): PASS, aprobado.
**Plan:** `/mnt/project-files/maca/propuesta-simplificar-riddled.md`. Fernando eligió el 2026-12-03 conservar el router Laya como portero opcional, sin opciones en la interfaz.

## Objetivo

Que Maca esté siempre leyendo: sin router configurado, el modelo decide si comenta; con router configurado, el router filtra antes.

## Contexto

- `src/server/buddy.ts`, `src/server/buddy-status.ts`, `src/server/decisions.ts`, `src/core/router/index.ts`
- `src/core/schemas.ts` (`AppConfig.router`, `AppConfig.buddy`)
- `src/app/api/buddy/decisions/`, `src/app/api/comment/unhelpful/`, `src/app/api/config/route.ts`
- `tests/server/buddy.test.ts`, `tests/api/decisiones.test.ts`

## Interfaz exacta

- `AppConfig` pierde `buddy` (`enabled` y `cooldownMinutes`). El enfriamiento pasa a una constante de 10 minutos por nota. Un `config.json` viejo con `buddy` se lee y el campo se ignora.
- `AppConfig.router` se queda igual (`kind` default `off`, `threshold`, `timeoutMs`), con `MACA_ROUTER_URL` y `MACA_ROUTER_KEY`. Solo se edita en `config.json`, no en la interfaz.
- `startBuddy` recibe `router: () => DecisionRouter | null` y la llama en cada aviso. `ensureBuddy` le pasa `() => routerFromConfig(context.config, process.env)`. `AppConfig` es `.strict()`: al leer `config.json` se descarta la llave `buddy` antes de validar; `PUT /api/config` sigue rechazando llaves extra.
- `decide(trigger)` calla por: turno en curso, menos de 40 caracteres cambiados o enfriamiento. Si no calla:
  - sin router: corre `think` sin `hint` y no registra decisión;
  - con router: igual que hoy (calla si el router dice que no; si dice que sí, `think` con `hint`) y registra la decisión.
- Se borran `/api/buddy/decisions` y `/api/comment/unhelpful`. El registro de decisiones y `/api/router/dataset` se quedan para afinar a Laya.

## Criterios de aceptación

- `tests/server/buddy.test.ts`: con la config por defecto (router `off`), un cambio de 40 caracteres o más corre un `think` sin `hint`; uno menor no; un segundo cambio en la misma nota antes de 10 minutos no.
- Con un router falso que dice que no, no corre `think`; que dice que sí, corre `think` con `hint` y registra la decisión.
- Si el modelo no llama herramientas, la nota y los comentarios no cambian.
- `pnpm typecheck` y `pnpm test` en verde.

## Fuera de alcance

- La interfaz (056). Pasar el buddy a una sesión viva de Claude Code.

## Feedback del líder (ronda 1)

Intento 1 (sonnet, rama `task/055-sin-router` @ 945f723): casi listo. Un cambio:

- Sin router, `decide` devuelve una decisión inventada (`how: "sugerir"`, `confidence: 1`) y se publica como `buddy.decision`. SPEC §9.4 dice que `buddy.decision` se publica solo con router. Sin router: ningún aviso publica `buddy.decision` (tampoco los que callan por turno en curso, cambio pequeño o enfriamiento), se corre `think` sin `hint` y no se registra decisión. Quita el relleno de `how`; modela el veredicto sin router de forma que el tipo no obligue a inventar campos. Agrega una prueba: sin router, `publish` no recibe ningún `buddy.decision`.
