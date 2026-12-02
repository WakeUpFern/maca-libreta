# 029 — Acción única «Pensar conmigo» (`think`)

**Estado:** integrado (e3fc1d8)
**Modelo asignado:** sonnet (esquemas, prompts, ejecutor e interfaz conectados)
**Historial:** —
**Plan:** `docs/plan-buddy.md`, meta 1

## Objetivo

Una sola acción sobre una selección o la nota entera en la que el modelo decide si explica, cuestiona, dibuja, sugiere o se calla, y que el router de la meta 3 podrá disparar.

## Contexto

- `SPEC.md` §5.3, §6, §7.3, §8.5
- `src/core/schemas.ts` (`TurnRequest`), `src/core/agent/events.ts`, `src/core/agent/prompts.ts`, `src/core/agent/comportamiento/acciones.md`, `src/core/agent/turn.ts`
- `src/app/(ui)/components/MenuSeleccion.tsx`, `src/app/(ui)/useTurno.ts`
- `tests/core/agent/turn.test.ts`, `tests/core/agent/prompts.test.ts`, `src/server/mock-model.ts`

## Interfaz exacta

1. `TurnAction` suma `"think"`. `TurnRequest` acepta `{ action: "think", path, selection?: { text, range }, hint?: "explicar" | "cuestionar" | "dibujar" | "sugerir" }`. Sin `selection` se trabaja sobre la nota completa.
2. Modo de herramientas: el de la nota (`comment` o `write`), como `review`. En modo comentar puede dejar de 0 a 2 comentarios y como máximo un dibujo.
3. `acciones.md` suma `## think`: describe la situación («La persona marcó este pasaje y quiere pensar con Maca…»), lista las opciones (explicar, cuestionar, dibujar, sugerir, nada) y cuándo conviene cada una según los principios del 028. Si llega `hint`, se agrega «Una revisión rápida sugiere: <hint>. Úsalo como pista, no como orden.»
4. `turn.end` con `noop` cuando el modelo decide callarse; la interfaz muestra «Maca leyó y no tiene nada que agregar» de forma discreta (sin diálogo).
5. Interfaz: `MenuSeleccion` muestra una acción principal «Pensar conmigo» y «Preguntar…» (la que ya existe con texto libre). Explicar, Cuestionar, Profundizar y Dibujar salen del menú. La API sigue aceptando esas acciones (supuesto S24).
6. El modelo simulado (`mock-model.ts`) sabe responder a `think` para las pruebas e2e.

## Criterios de aceptación

- `turn.test.ts`: `think` con selección crea un comentario anclado; `think` sin selección funciona como revisión; un modelo que no llama herramientas termina en `noop` sin commit; `hint` aparece en el mensaje.
- `prompts.test.ts`: `actionMessage` para `think` con y sin `selection` y con `hint`.
- E2E (Playwright, con el mock): seleccionar texto, «Pensar conmigo», aparece un comentario.
- `SPEC.md` §5.3, §6 y §8.5 actualizados.
- `pnpm typecheck`, `pnpm test` y `pnpm e2e` en verde.

## Fuera de alcance

- Disparo automático (ticket 038).
- Contexto de carpeta (ticket 031).
- Quitar las acciones viejas de la API.
