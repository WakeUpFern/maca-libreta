# 043 — Interfaz `Engine` y motor del AI SDK

**Estado:** pendiente
**Modelo asignado:** opus (cambio transversal: turno, consolidación, selección de modelo y helpers de pruebas; toca el flujo de commits)
**Historial:** —
**Plan:** `SPEC.md` §12.7.2

## Objetivo

Que `runTurn` y la consolidación de memoria hablen con un `Engine` en lugar de con un `LanguageModel`, con el comportamiento actual intacto detrás de `aiSdkEngine`.

## Contexto

- `SPEC.md` §9.3, §9.7 y §12.7.2
- `src/core/agent/turn.ts`, `src/core/agent/consolidate.ts`, `src/core/agent/tools.ts` (tras 042)
- `src/server/context.ts` (`chooseModel`, `makeModel`), `src/server/turns.ts`, `src/server/mock-model.ts`
- `tests/api/helpers.ts`

## Interfaz exacta

`src/core/agent/engine.ts` (nuevo), tal cual §12.7.2: `EngineTurn`, `EngineTurnResult`, `EngineError` y `Engine` (`kind`, `runTurn`, `complete`, `close`).

`src/core/agent/engines/ai-sdk.ts` (nuevo):

```ts
export function aiSdkEngine(args: {
  model: LanguageModel;
  provider: ProviderConfig | undefined;   // para generationSettings y los mensajes de 429
  generation: GenerationParams | undefined;
  waits?: RateWaitSink;
}): Engine;
```

- Mueve aquí el bloque de `streamText` de `runTurn`: `toAiSdkTools(turn.tools)`, `isStepCount(turn.maxSteps)`, `toolCallConcurrency: 1`, `maxRetries: 0`, los eventos `text.delta`, `reasoning.delta` y `rate.wait`, y la traducción de errores (`describeApiError`) a `EngineError`.
- `complete` usa `generateText` con salida estructurada, igual que la consolidación de hoy.
- `close()` no hace nada.

Cambios de firma:

- `runTurn(opts)`: `model` y `modelRef` → `engine: Engine` y `modelRef: ModelRef` (este se queda para el autor y `turn.start`). `memoryModel?: LanguageModel` → `memoryEngine?: Engine`. `buildTools` → `toolHandlers?: typeof toolHandlers` (barrera AC2b).
- `consolidateMemory` y `consolidateAfterTurn`: `model: LanguageModel` → `engine: Engine` (usan `engine.complete`).
- `src/server/context.ts`: `chooseModel` → `chooseEngine(context, settingsModel, input, waits) → { ref, engine }`; `context.makeModel` → `context.makeEngine(ref, input) → Engine`. El modelo simulado (`MACA_TEST_MODEL=mock`) se envuelve con `aiSdkEngine`.
- `runTurn` sigue emitiendo `turn.start`, `usage`, `commit` y `turn.end`. Un `EngineError` termina en `turn.end` `error` con su `code` y su `message`. `engine_unavailable` se agrega a los códigos de error de §6.

## Criterios de aceptación

- La suite actual pasa. Solo se permite cambiar los helpers de prueba que construyen modelos (`makeModel` → `makeEngine`); ninguna expectativa de comportamiento cambia.
- Nuevo `tests/core/agent/engine.test.ts` con un `Engine` falso: un turno que llama a `comment` termina en un commit con el comentario; un `EngineError("engine_unavailable")` termina en `turn.end` `error` con ese código y sin escribir a disco; la consolidación usa `engine.complete`.
- `pnpm typecheck` y `pnpm test` en verde.
- SPEC.md: §9.3 y §9.7 reflejan las firmas nuevas, y §6 suma `engine_unavailable`.

## Fuera de alcance

- El motor Claude Code (045), el esquema `claude-code` (044) y la interfaz.
