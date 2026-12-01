# 008 — Registro de proveedores y redacción de secretos

**Estado:** integrado (3e05987)
**Modelo asignado:** haiku
**Historial:** —

## Objetivo

Implementar `src/core/providers.ts` y `src/core/log.ts` según `SPEC.md` §12.1 y §13.

## Contexto

- `CLAUDE.md`
- `SPEC.md` §4 (`ProviderConfig`, `ModelRef`, `AppConfig`), §12.1, §12.2, §13
- `src/core/schemas.ts`

## Interfaz exacta

```ts
// providers.ts
import type { LanguageModel } from "ai";
export class ProviderError extends Error {
  constructor(readonly code: "unknown_provider" | "missing_api_key", message: string);
}
/** Resuelve un ModelRef con la lista de config. env se inyecta (default process.env) para poder probar. */
export function resolveModel(ref: ModelRef, providers: ProviderConfig[], env?: Record<string, string | undefined>): LanguageModel;
/** Estado para GET /api/providers, sin keys. */
export function providerStatus(providers: ProviderConfig[], env?: Record<string, string | undefined>): { id: string; kind: string; configured: boolean }[];

// log.ts
/** Reemplaza por "[redactado]" cualquier valor de env cuya llave termine en _API_KEY (y tenga ≥ 8 caracteres). */
export function redact(text: string, env?: Record<string, string | undefined>): string;
export const log: { info(msg: string, data?: unknown): void; error(msg: string, data?: unknown): void };
// log serializa data con JSON.stringify y pasa todo por redact antes de escribir a stderr.
```

Dependencias permitidas: `ai`, `@ai-sdk/openai-compatible`, `@ai-sdk/anthropic` (versiones fijas). `ollama` usa `@ai-sdk/openai-compatible` sin key.

## Criterios de aceptación

- `tests/core/providers.test.ts`: un proveedor `openai-compatible` y uno `ollama` resuelven a un `LanguageModel` con el `modelId` pedido sin tocar código (AC10, parte de núcleo); `anthropic` opcional también resuelve; id inexistente → `unknown_provider`; key ausente → `missing_api_key`; `providerStatus` nunca incluye el valor de la key (busca el valor en `JSON.stringify` del resultado).
- `tests/core/log.test.ts`: con `env.X_API_KEY = "sk-test-SENTINEL-123"`, `log.error("fallo", { headers: { authorization: "Bearer sk-test-SENTINEL-123" } })` no escribe `SENTINEL` (captura stderr).
- No se hace ninguna petición de red en las pruebas.
- `pnpm typecheck` y `pnpm test` en verde.

## Fuera de alcance

- No implementes el turno del agente ni rutas API.

## Reporte y revisión

- worker-haiku: PASS, rama `task/008-proveedores` @ 1a3b35c; 60 pruebas y typecheck en verde.
- Líder: aprobado.
