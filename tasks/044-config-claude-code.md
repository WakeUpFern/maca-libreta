# 044 — Proveedor `claude-code` en la config

**Estado:** integrado (b5ccb08)
**Modelo asignado:** haiku (esquema y valor por defecto, con interfaz dada)
**Historial:**
- Intento 1 (haiku, rama `task/044-config-claude-code` @ c46a7ca): esquema, `resolveModel`, `providerStatus`, `generationSettings` y `defaultProviders` correctos, con 604 pruebas en verde. Faltó conectar `defaultProviders` al arranque porque el ticket apuntaba a `src/server/context.ts` y la config por defecto se crea en `src/core/notes-repo.ts`. **El error fue del ticket**, que ya está corregido. Feedback (ronda única): conecta el arranque según «Interfaz exacta» y quita el literal duplicado de `defaultProviders(false)`.
- Ronda de feedback (haiku, rama `task/044-config-claude-code` @ e8f1554): aprobado. Arranque conectado con `findInPath` y `defaultProviders`; 609 pruebas en verde.
**Plan:** `SPEC.md` §12.7.1 y supuesto S27

## Objetivo

Que `config.json` acepte un proveedor `claude-code` y que una instalación nueva con `claude` en el `PATH` arranque con él por defecto.

## Contexto

- `SPEC.md` §4 (`ProviderConfig`), §12.7.1, S27
- `src/core/schemas.ts`, `src/core/providers.ts`, `src/core/generation.ts`
- `src/core/notes-repo.ts` (`defaultConfig` y `openNotesRepo`: aquí se crea `config.json` por defecto)

## Interfaz exacta

- `ProviderConfig` suma la variante `claude-code` tal cual §4 (`models`, `effort`, `sessionIdleMinutes`, `maxSessions`, `.strict()`).
- `src/core/providers.ts`:
  - `resolveModel` con un proveedor `claude-code` lanza `ProviderError("engine_kind", "claude-code no es un modelo del AI SDK")`; `ProviderError.code` suma `"engine_kind"`.
  - `providerStatus` devuelve `configured: false` para `claude-code`. El estado real llega en 046.
- `generationSettings` devuelve `{}` para `claude-code`.
- Config por defecto (S27): `export function defaultProviders(hasClaude: boolean): { providers: ProviderConfig[]; defaultModel: ModelRef }` en `src/core/providers.ts`. Con `true` → `[{ id: "claude", kind: "claude-code" }, { id: "ollama", kind: "ollama" }]` (con defaults de Zod) y `defaultModel` `{ provider: "claude", model: "claude-sonnet-5-5" }`. Con `false` → lo de hoy.
- `export function findInPath(command: string, pathEnv: string | undefined): string | null` en `src/core/providers.ts`: recorre `pathEnv` separado por `path.delimiter` y devuelve la primera ruta donde `command` existe y es ejecutable (`fs.accessSync(…, X_OK)`). No ejecuta nada.
- `src/core/notes-repo.ts`: `defaultConfig(user, hasClaude)` arma `providers` y `defaultModel` **solo** con `defaultProviders(hasClaude)`; no repite el literal de Ollama. `openNotesRepo` acepta la opción `hasClaude?: () => boolean` (default `() => findInPath("claude", process.env.PATH) !== null`) y la consulta solo cuando `config.json` no existe.

## Criterios de aceptación

- `tests/core/schemas.test.ts`: la variante valida con defaults; rechaza llaves extra (p. ej. `apiKey`).
- `defaultProviders(true)` y `defaultProviders(false)` devuelven lo indicado.
- Un `config.json` existente con solo `ollama` se lee igual que antes, y `hasClaude` no se llama.
- `openNotesRepo` sobre un vault sin `config.json`: con `hasClaude: () => true` el archivo creado tiene el proveedor `claude` y `defaultModel` `claude/claude-sonnet-5-5`; con `() => false`, lo de hoy.
- `findInPath`: en una carpeta temporal con un archivo ejecutable y otro sin permiso de ejecución, encuentra solo el primero; con `pathEnv` indefinido devuelve `null`.
- `pnpm typecheck` y `pnpm test` en verde.

## Fuera de alcance

- El motor (045), `GET /api/providers` (046) y Ajustes (047).
