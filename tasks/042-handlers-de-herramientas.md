# 042 — Separar la lógica de las herramientas de su envoltura del AI SDK

**Estado:** integrado (f9c7ac5)
**Modelo asignado:** haiku (refactor de un archivo con interfaz dada; las pruebas actuales lo cubren)
**Historial:**
- Intento 1 (haiku, rama `task/042-handlers-de-herramientas` @ 02a8a50): aprobado. 598 pruebas en verde; AC2b sin cambios.
**Plan:** `SPEC.md` §12.7.3

## Objetivo

Que la lógica de cada herramienta exista una sola vez como `ToolHandler`, para que el motor Claude Code (045) la reutilice sin duplicarla.

## Contexto

- `src/core/agent/tools.ts`
- `src/core/schemas.ts` (`toolSchemas`)
- `SPEC.md` §7 y §12.7.3

## Interfaz exacta

En `src/core/agent/tools.ts`:

```ts
export type ToolName = keyof typeof toolSchemas;
export type ToolHandler = {
  name: ToolName;
  description: string;                  // DESCRIPTIONS[name]
  schema: z.ZodObject<z.ZodRawShape>;   // toolSchemas[name]
  /** Valida `input` con `schema`, emite tool.call y tool.result y aplica sobre TurnState. Lanza ToolFailure. */
  run(input: unknown, callId: string): unknown;
};
export type ToolHandlers = ToolHandler[];

export function toolHandlers(mode: ToolMode, state: TurnState, emit: Emit): ToolHandlers; // solo TOOLS_BY_MODE[mode], en ese orden
export function toAiSdkTools(handlers: ToolHandlers): ToolSet;
export function buildTools(mode: ToolMode, state: TurnState, emit: Emit): ToolSet; // = toAiSdkTools(toolHandlers(...))
export class ToolFailure extends Error { readonly code: string }  // se exporta
```

- `run` hace la validación Zod (hoy la hace el AI SDK). Una entrada inválida lanza `ToolFailure("invalid_input", …)` y emite `tool.result` con `ok: false`.
- `toAiSdkTools` pasa a `tool()` el `schema` y un `execute` que llama a `run(input, toolCallId)`. El comportamiento visible para el AI SDK no cambia.
- `withoutSvg` sigue aplicándose en `tool.call`.

## Criterios de aceptación

- La suite actual pasa **sin cambiar ninguna expectativa**, incluida la barrera del invariante (AC2b).
- Nuevo `tests/core/agent/tool-handlers.test.ts`:
  - `toolHandlers("comment", …)` devuelve exactamente `read_note`, `comment`, `reply_comment`, `draw`.
  - `run` con entrada inválida lanza `ToolFailure` `invalid_input` y emite `tool.result` `ok: false`.
  - `run` de `comment` con una cita válida agrega el comentario a `state` y emite `tool.call` y `tool.result` con el `callId` dado.
- `pnpm typecheck` y `pnpm test` en verde.

## Fuera de alcance

- `turn.ts`, `consolidate.ts` y cualquier motor (043, 045).
- Cambiar descripciones, esquemas o mensajes de error.
