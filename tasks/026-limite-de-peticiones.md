# 026 — Límite de peticiones del proveedor (429)

**Estado:** integrado
**Modelo asignado:** sonnet (toca el ejecutor del turno, el contrato de eventos y la interfaz)
**Historial:** —

## Objetivo

Que un 429 del proveedor (NVIDIA NIM gratis: 40 peticiones por minuto) no queme tres peticiones en seis segundos: esperar lo que pide el proveedor antes de reintentar, decir en español qué pasó, y mostrar cuántas peticiones gastó cada turno.

## Contexto

- `CLAUDE.md`, `docs/agents/worker-rules.md`
- `SPEC.md` §6 (eventos), §12
- `src/core/agent/turn.ts`, `src/core/agent/events.ts`, `src/core/providers.ts`
- `src/app/(ui)/useTurno.ts`, `src/app/(ui)/components/NotaVista.tsx` (barra «Último turno»), `src/app/(ui)/components/Trabajando.tsx`
- `tests/core/agent/turn.test.ts`, `tests/core/providers.test.ts`
- Hoy: cada paso del agente es una petición (hasta `maxAgentSteps` = 8 por turno). El AI SDK reintenta cada petición fallida 2 veces (2 s y 4 s) y solo respeta `Retry-After` si viene y es ≤ 60 s. NIM no siempre lo manda. El usuario vio «Failed after 3 attempts. Last error: AI_APICallError: Too Many Requests».

## Interfaz exacta

1. **`src/core/rate-limit.ts`** (nuevo, puro salvo el `sleep` inyectable):
   ```ts
   export const RATE_LIMIT_WAITS_MS = [20_000, 40_000] as const; // esperas cuando no hay Retry-After
   export const MAX_WAIT_MS = 65_000;
   export function retryAfterMs(headers: Headers, now?: number): number | null; // retry-after-ms, retry-after en segundos o fecha HTTP; null si falta o no se entiende
   export function rateLimitedFetch(
     base: typeof fetch,
     opts: { onWait?: (ms: number, attempt: number) => void; sleep?: (ms: number, signal?: AbortSignal) => Promise<void> },
   ): typeof fetch;
   ```
   - Ante una respuesta 429, espera `retryAfterMs` (acotado a `MAX_WAIT_MS`) o, si no hay, `RATE_LIMIT_WAITS_MS[attempt]`, llama `onWait` antes de dormir y repite la petición. Máximo 2 reintentos; después devuelve la última respuesta 429 tal cual.
   - Respeta el `signal` de la petición: si se aborta durante la espera, rechaza con el `AbortError`.
   - Cualquier otro estado pasa sin tocar.
2. **`providers.ts`**: `resolveModel(ref, providers, env, opts?: { onRateLimitWait?: (ms: number) => void })` pasa `fetch: rateLimitedFetch(globalThis.fetch, …)` a `createOpenAICompatible` (incluido Ollama) y a `createAnthropic`.
3. **`turn.ts`**:
   - `streamText` con `maxRetries: 0` para 429 no duplicar reintentos. Para no perder los reintentos de errores 5xx, `rateLimitedFetch` también reintenta una vez un 500/502/503/504 tras 2 s (documenta en el reporte si el AI SDK hace algo mejor).
   - Nuevo evento `rate.wait` `{ seconds: number }`, emitido cuando el modelo espera por límite. Cómo llega el callback al turno: el que crea el modelo (la ruta `/api/turn` o donde se llame `resolveModel`) pasa `onRateLimitWait` y el turno emite el evento; elige el cableado más simple y dilo en el reporte.
   - `turn.end` lleva `requests: number`: peticiones al modelo del turno (pasos terminados + reintentos por límite). Opcional en el esquema para no romper clientes.
   - `describeError`: un `APICallError` (de `@ai-sdk/provider`) con `statusCode === 429`, o un `RetryError` cuyo último error lo sea, → código `rate_limited` y mensaje «<proveedor> limitó las peticiones (429). Espera un minuto y vuelve a intentar. Las cuentas gratis de NVIDIA NIM permiten 40 por minuto.» (la última frase solo si la `baseURL` del proveedor es de `nvidia.com`). Otros `APICallError` → `provider_error` con «<proveedor> respondió <status>: <mensaje corto>», siempre pasando por `redact`.
4. **Interfaz**:
   - Mientras llega `rate.wait`, el indicador de trabajo muestra «El proveedor pidió esperar. Reintento en N s.» con cuenta regresiva.
   - La barra «Último turno» agrega «N peticiones» (o «1 petición») si `turn.end` trae `requests`.
5. **`SPEC.md`**: el líder lo actualiza al revisar.

## Criterios de aceptación

- `tests/core/rate-limit.test.ts`: `retryAfterMs` con segundos, fecha, `retry-after-ms`, basura; `rateLimitedFetch` con un `base` falso: 429 → 429 → 200 hace 3 llamadas y duerme 20 s y 40 s (sleep falso); con `Retry-After: 5` duerme 5 s; tres 429 devuelven el último 429; abortar durante la espera rechaza; 200 pasa sin dormir.
- `tests/core/agent/turn.test.ts`: un modelo simulado que lanza `APICallError` 429 termina en `error` con código `rate_limited` y el mensaje en español; `turn.end` trae `requests` igual al número de pasos en un turno normal.
- La interfaz muestra «N peticiones» (prueba unitaria o e2e con el mock).
- `pnpm typecheck` y `pnpm test` en verde.

## Fuera de alcance

- Una cola global de peticiones entre turnos o un limitador por minuto del lado del servidor.
- Cambiar `maxAgentSteps` o los prompts.
- `src/core/svg-layout.ts`, `src/core/svg-sanitize.ts`, `src/core/agent/prompts.ts` y `src/core/agent/tools.ts` (los toca el ticket 025 en paralelo).

## Reporte final

- Worker sonnet: PASS en el primer intento (rama `task/026-limite-de-peticiones` @ 2b9ea81). Cableado: `RateWaitSink` creado en `startTurn`, pasado a `resolveModel` y conectado por `runTurn`.
- Integración: typecheck, 406 pruebas y e2e de Ajustes y Dibujos (16 pasan, 1 omitida) en verde. SPEC §6 actualizado por el líder.
- pstack no estaba en el cache de la sesión en la nube; sin revisión thermo-nuclear.
