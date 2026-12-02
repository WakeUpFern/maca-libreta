# 042 — Router provisional con un modelo de lenguaje (opción)

**Estado:** pendiente
**Modelo asignado:** sonnet
**Historial:** —
**Plan:** `docs/plan-buddy.md`, meta 3, adenda 2026-12-02

## Objetivo

Mientras Laya no esté entrenada, ofrecer como opción un router que decide con una llamada corta a un modelo de lenguaje barato (Claude Haiku con API key o un modelo de Ollama) y que, de paso, deja cada decisión como ejemplo para entrenar a Laya.

## Contexto

- `src/core/router/` (`DecisionRouter`, `http.ts`, `questions.ts`, `index.ts`), `src/core/providers.ts` (`resolveModel`), `src/core/generation.ts`
- `src/core/schemas.ts` (`RouterConfig`), `src/server/buddy.ts`
- `CLAUDE.md`: sin OAuth propio de Claude; Anthropic solo con API key a través del proveedor ya existente

## Interfaz exacta

1. `RouterConfig.kind` suma `"llm"`, con `model?: ModelRef` (proveedor y modelo de los ya configurados; sin modelo, error claro en Ajustes) y `teacher: boolean` (default `true`).
2. `src/core/router/llm.ts`:
   ```ts
   export function llmRouter(opts: { model: LanguageModel; name: string; timeoutMs?: number; threshold?: number }): DecisionRouter;
   ```
   - Una sola llamada `generateObject` con esquema Zod `{ intervenir: number (0–1), como: BuddyHow, razon: string (≤ 120 caracteres) }`, `maxOutputTokens` bajo (≤ 200), sin razonamiento extendido.
   - Prompt en `src/core/agent/comportamiento/router.md`: recibe el mismo `buildState` que Laya y aplica el criterio del plan («hay una decisión o afirmación significativa que valga un comentario»; no por tiempo ni por tamaño), con 6 ejemplos cortos tomados de `docs/router/set-inicial.csv` (041).
   - Misma política que `httpRouter`: error, tiempo vencido (default 4000 ms) o respuesta inválida → `SILENT`; interviene si `como != "callar"` e `intervenir ≥ threshold`.
   - Las peticiones pasan por `rateLimitedFetch` (026) como cualquier otra llamada al proveedor y no cuentan en `turn.end.requests` de ningún turno.
3. **Maestro.** Con `teacher: true`, cada decisión se guarda en el registro como `source: "teacher"` con `label = { intervenir: round(intervenir), como }`. Si después la persona da un `outcome` (aceptó, descartó) o marca el silencio (041), esa etiqueta humana gana al exportar.
4. **Comparar.** Opción `router.shadow: "laya" | null`: si está, el buddy también pregunta a Laya en paralelo, sin usar su respuesta, y guarda ambas decisiones para ver cuándo Laya ya coincide con el maestro. El panel «¿Por qué?» muestra «Laya habría dicho: …».
5. Ajustes: el selector de router suma «Modelo de lenguaje (provisional)» con su selector de modelo y una nota de costo («una llamada corta por párrafo terminado»).

## Criterios de aceptación

- `tests/core/router/llm.test.ts` con modelo simulado: decisión válida, `callar`, umbral, JSON inválido, tiempo vencido.
- Prueba de que con `teacher: true` se escribe una fila `teacher` y que un `outcome` humano posterior la sustituye en el CSV.
- Prueba del modo sombra: Laya falso recibe la misma entrada y su decisión no cambia lo que hace el buddy.
- `SPEC.md` §16 actualizado.
- `pnpm typecheck` y `pnpm test` en verde.

## Fuera de alcance

- Quitar Laya o Jev. Este router es una opción mientras Laya aprende; el plan sigue siendo Laya local.
