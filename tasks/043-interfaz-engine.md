# 043 — Interfaz `Engine` y motor del AI SDK

**Estado:** integrado (9e7d279)
**Modelo asignado:** opus (cambio transversal: turno, consolidación, selección de modelo y helpers de pruebas; toca el flujo de commits)
**Historial:**
- Intento 1 (opus, rama `task/043-interfaz-engine` @ b7ed6db): el traslado es fiel y hay 616 pruebas en verde, pero hay una regresión. Un turno que falla a la mitad (p. ej. 429 en el paso 2 tras un paso con tokens) ya no emite `usage` y `turn.end.requests` cuenta solo las esperas. Antes emitía el uso parcial y `steps + rateRetries`. El ticket pedía comportamiento intacto; documentarlo en §9.3 no basta. Feedback (ronda única):
  1. `EngineError` suma `readonly partial?: { usage: Usage; requests: number }` (actualiza §12.7.2). `aiSdkEngine` lo llena al relanzar si hubo al menos un paso o una espera; `runTurn` lo usa en `end()` para emitir `usage` (si hubo pasos) y `requests` igual que antes del refactor. Revierte el párrafo de §9.3 que documentaba la pérdida.
  2. Prueba en `tests/core/agent/turn.test.ts`: un modelo falso del AI SDK que completa un paso con uso y luego responde 429 produce `usage` con los tokens del paso y `turn.end` `error` con `requests` = pasos + esperas.
  3. Nits del review, opcionales: el `kind` del motor sin proveedor y el nombre del proveedor en los mensajes de error. Si los tocas, que el mensaje vuelva a usar el id del `ModelRef`.
- Ronda de feedback (opus, rama `task/043-interfaz-engine` @ 721f65e): aprobado. `EngineError.partial` restituye `usage` y `requests` en turnos que fallan; 618 pruebas en verde. Nits opcionales no aplicados.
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
