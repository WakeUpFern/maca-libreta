# 044 — Proveedor `claude-code` en la config

**Estado:** pendiente
**Modelo asignado:** haiku (esquema y valor por defecto, con interfaz dada)
**Historial:** —
**Plan:** `SPEC.md` §12.7.1 y supuesto S27

## Objetivo

Que `config.json` acepte un proveedor `claude-code` y que una instalación nueva con `claude` en el `PATH` arranque con él por defecto.

## Contexto

- `SPEC.md` §4 (`ProviderConfig`), §12.7.1, S27
- `src/core/schemas.ts`, `src/core/providers.ts`, `src/core/generation.ts`
- `src/server/context.ts` (dónde se crea `config.json` por defecto)

## Interfaz exacta

- `ProviderConfig` suma la variante `claude-code` tal cual §4 (`models`, `effort`, `sessionIdleMinutes`, `maxSessions`, `.strict()`).
- `src/core/providers.ts`:
  - `resolveModel` con un proveedor `claude-code` lanza `ProviderError("engine_kind", "claude-code no es un modelo del AI SDK")`; `ProviderError.code` suma `"engine_kind"`.
  - `providerStatus` devuelve `configured: false` para `claude-code`. El estado real llega en 046.
- `generationSettings` devuelve `{}` para `claude-code`.
- Config por defecto (S27): `export function defaultProviders(hasClaude: boolean): { providers: ProviderConfig[]; defaultModel: ModelRef }`. Con `true` → `[{ id: "claude", kind: "claude-code" }, { id: "ollama", kind: "ollama" }]` (con defaults de Zod) y `defaultModel` `{ provider: "claude", model: "claude-sonnet-5-5" }`. Con `false` → lo de hoy. El servidor lo llama con `hasClaude = whichSync("claude") !== null` (búsqueda en `PATH` sin ejecutar nada), solo si `config.json` no existe.

## Criterios de aceptación

- `tests/core/schemas.test.ts`: la variante valida con defaults; rechaza llaves extra (p. ej. `apiKey`).
- `defaultProviders(true)` y `defaultProviders(false)` devuelven lo indicado.
- Un `config.json` existente con solo `ollama` se lee igual que antes.
- `pnpm typecheck` y `pnpm test` en verde.

## Fuera de alcance

- El motor (045), `GET /api/providers` (046) y Ajustes (047).
