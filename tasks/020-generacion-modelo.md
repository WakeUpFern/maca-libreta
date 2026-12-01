# 020 — Parámetros de generación y razonamiento

**Estado:** integrado (a01ecad)
**Modelo asignado:** sonnet (toca el ejecutor del agente `turn.ts` y el contrato de eventos; varias piezas conectadas)
**Historial:** —

## Objetivo

Que cada turno mande a su modelo los parámetros guardados en `config.json` (temperatura, top_p, máximo de tokens y razonamiento con presupuesto) y que el razonamiento del modelo llegue al cliente como evento `reasoning.delta`.

## Contexto

- `CLAUDE.md`, `docs/agents/worker-rules.md`
- `SPEC.md` §4 (`ProviderConfig`, `GenerationParams`, `AppConfig.generation`), §6 (`reasoning.delta`), §12.5 (tabla de traducción: es la especificación exacta)
- `src/core/schemas.ts`, `src/core/providers.ts`, `src/core/agent/turn.ts`, `src/core/agent/events.ts`, `src/server/mock-model.ts`
- `tests/core/schemas.test.ts`, `tests/core/providers.test.ts`, `tests/core/agent/turn.test.ts`
- Referencia de NVIDIA (lo que el proveedor espera en el cuerpo): `extra_body={"chat_template_kwargs":{"enable_thinking":True},"reasoning_budget":16384}` y el razonamiento vuelve en `delta.reasoning_content`.

## Interfaz exacta

1. `src/core/schemas.ts`
   - `ProviderConfig` `openai-compatible`: nueva llave `thinking: z.enum(["none", "chat-template"]).default("none")`. Un `config.json` viejo sin la llave sigue siendo válido.
   - Nuevos `ThinkingParams` y `GenerationParams` exactamente como en SPEC §4, con `superRefine`: si `thinking.enabled` y `thinking.budgetTokens` y `maxOutputTokens` existen, `budgetTokens <= maxOutputTokens`; si no, issue en `["thinking", "budgetTokens"]`. `budgetTokens` con `enabled: false` también es error.
   - `AppConfig.generation: z.record(z.string().min(3).max(233), GenerationParams).default({})`. `AppConfig` sigue `.strict()`.
   - Exporta los tipos `GenerationParams`, `ThinkingParams`.
2. `src/core/generation.ts` (nuevo, puro): `modelKey`, `GenerationSettings`, `generationSettings` con las firmas de SPEC §12.5. `providerOptions` solo aparece cuando la tabla lo dice; las llaves `undefined` no aparecen en el objeto devuelto (para que `toEqual` sea exacto).
3. `src/core/agent/events.ts`: evento `reasoning.delta` con `{ turnId, text: z.string() }`, igual que `text.delta`.
4. `src/core/agent/turn.ts`: calcula `generationSettings(provider, config.generation[modelKey(modelRef)])` y lo esparce en `streamText`. Si el proveedor no está en `config.providers` (p. ej. modelo forzado en pruebas), usa `{}`. Emite `reasoning.delta` por cada parte `reasoning-delta` del stream. El razonamiento no se guarda en ningún archivo ni commit.
5. `src/server/mock-model.ts`: opcional, si lo necesitas para la prueba de `reasoning.delta`; no cambies el comportamiento de los escenarios existentes.
6. `SPEC.md` ya está actualizado. Si la implementación te obliga a cambiar una firma, actualiza SPEC.md en el mismo commit y dilo en el reporte.

## Criterios de aceptación

- `tests/core/generation.test.ts` (nuevo) cubre cada fila de la tabla de SPEC §12.5, más: params `undefined` → `{}`; temperatura, topP y maxOutputTokens pasan tal cual para los tres `kind`; `modelKey({provider:"nim", model:"nvidia/nemotron-3.5-lightning-30b-a3b"})` → `"nim/nvidia/nemotron-3.5-lightning-30b-a3b"`.
- `tests/core/schemas.test.ts`: config viejo sin `thinking` ni `generation` parsea con defaults; `budgetTokens > maxOutputTokens` falla; `budgetTokens` con `enabled:false` falla; llave extra dentro de `GenerationParams` falla.
- `tests/core/agent/turn.test.ts`: (a) con un modelo simulado (`MockLanguageModelV*` de `ai/test` o el patrón que ya usan las pruebas), la llamada que recibe el modelo trae `temperature`, `maxOutputTokens` y `providerOptions.nim.chat_template_kwargs.enable_thinking === true` y `reasoning_budget` cuando `config.generation` los define para ese modelo; (b) un stream con partes `reasoning-delta` produce eventos `reasoning.delta` en orden, antes de `turn.end`, y ningún archivo del vault contiene ese texto.
- La prueba de la invariante del modo comentar sigue intacta y en verde.
- `pnpm typecheck` y `pnpm test` en verde.

## Fuera de alcance

- Interfaz (ticket 021). No toques nada en `src/app/`.
- Rutas API: `PUT /api/config` ya valida con `AppConfig` y aplica al momento; no hace falta cambiarla. Si una prueba de `tests/api/` falla por el nuevo default, arréglala ahí y dilo.
- `reasoning_effort` u otros dialectos de razonamiento. Ollama queda sin razonamiento.
- `.env` y `.env.example`: los parámetros no son secretos y no van ahí.

## Reporte y revisión

- worker-sonnet: PASS, rama `task/020-generacion-modelo` @ 7d7d937; 312 pruebas, typecheck limpio. Agregó `generation: {}` a `defaultConfig` en `notes-repo.ts` (necesario para typecheck).
- Líder: diff revisado contra §12.5; pruebas corridas de nuevo en la rama. Aprobado. (El agente `pstack:thermo-nuclear-review-subagent` no está disponible en esta sesión; revisión solo del líder.)
- Nota de entorno: sin identidad global de git, `note-view.test.ts` falla con "Author identity unknown"; correr con `GIT_AUTHOR_*`/`GIT_COMMITTER_*`.
