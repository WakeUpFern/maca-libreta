# 054 — Núcleo sin modos

**Estado:** integrado (9c10a70)
**Modelo asignado:** sonnet (toca esquemas, turno, motor Claude Code, API externa y pruebas a la vez)
**Historial:** sonnet, intento 1: PASS. Revisión del líder; sin thermo-nuclear (pstack no instalado en esta máquina). La UI queda degradada hasta 056 (interruptor de modo decorativo; e2e con `PUT settings {mode}` los ajusta 056).
**Plan:** `/mnt/project-files/maca/propuesta-simplificar-riddled.md`

## Objetivo

Que el juego de herramientas de un turno dependa de quién lo pidió y no de un modo guardado en la nota.

## Contexto

- `src/core/schemas.ts` (`AiMode`, `NoteSettings`, `TurnRequest`), `src/core/agent/events.ts` (`TurnAction`, `ToolMode`)
- `src/core/agent/turn.ts` (`modeFor`, `commitTurnState`), `src/core/agent/tools.ts` (`TOOLS_BY_MODE`), `src/core/agent/prompts.ts`
- `src/core/agent/comportamiento/*.md`, `src/server/turns.ts`, `src/core/agent/external.ts`
- `src/app/api/note/settings/route.ts`, `src/app/api/agent/note(s)/route.ts`, `src/mcp/client.ts`, `src/server/mock-model.ts`

## Interfaz exacta

- Se borra `AiMode` y `NoteSettings.mode`. Un `settings.json` viejo con `mode` se lee sin error y el campo se ignora (Zod `strip`).
- `TurnAction = ["ask", "think", "reply", "apply"]`. Se borran `review`, `explain`, `challenge`, `deepen`, `draw` y `chat`.
- `TurnRequest`:
  - `{ action: "think", path, selection?, hint? }`: lo lanza solo el buddy.
  - `{ action: "ask", path, message: string(1..20000), selection?: Selection }`: lo que la persona pide en «Pídele a Maca».
- `ToolMode` se queda (`comment | write | apply`) pero sale de la acción: `think → comment`, `ask` y `reply → write`, `apply → apply`. `modeFor(input)` ya no recibe ajustes.
- `commitTurnState`: si `mode === "comment"` y el `.md` cambió, falla igual que hoy.
- Prompts: `comentar.md` y `escribir.md` se funden en `base.md`, con esta regla: «Comenta en el margen. Cambia el texto de la nota solo cuando la persona lo pide de forma explícita; si no lo pidió, deja una sugerencia». En `acciones.md` quedan `think`, `pista`, `ask`, `reply` y `apply`. `systemPrompt(mode, ...)` solo agrega una línea cuando `mode === "comment"`: «En este turno no puedes cambiar el texto».
- `external.ts`: un agente externo puede editar cualquier nota (S29 cambia). `GET /api/agent/notes` y `/api/agent/note` dejan de devolver `mode`; el cliente MCP deja de esperarlo.
- `mock-model.ts`: solo guiones para las cuatro acciones.

## Criterios de aceptación

- La prueba del invariante se reescribe así: un turno `think` cuyo modelo llama `replace` recibe `tool_not_allowed` y el `.md` queda igual byte a byte. No se borra.
- Un turno `ask` sin selección puede editar la nota y comentar.
- `POST /api/turn` con `action: "review"` o `"chat"` responde 400.
- Un `settings.json` con `"mode": "comment"` se lee y el turno `ask` puede editar.
- `applyExternal` con `replace` funciona en cualquier nota.
- `pnpm typecheck` y `pnpm test` en verde.

## Fuera de alcance

- La interfaz (056) y el router (055).
