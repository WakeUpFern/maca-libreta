# 046 — Conectar el motor Claude Code al servidor

**Estado:** integrado (4bc76f9)
**Modelo asignado:** sonnet (varias piezas conectadas: selección de motor, estado, apagado)
**Historial:**
- Intento 1 (sonnet, rama `task/046-conectar-motor` @ 192b3be): la conexión, el apagado y las pruebas están bien, con 649 pruebas en verde. Feedback (ronda única):
  1. **Motor con config vieja.** `sharedClaudeEngine` guarda el motor solo por `(provider.id, model)`. Si el proveedor cambia en la config (`effort`, `sessionIdleMinutes`, `maxSessions`; 047 hará editable `effort` y `PUT /api/config` aplica al momento), el motor sigue con los valores viejos hasta reiniciar. Arreglo: guarda junto al motor la huella del `ProviderConfig` (`JSON.stringify` del objeto). Si cambia, cierra el motor anterior (`close()`, sin esperar el turno: el mutex del repo ya garantiza que no hay turno en curso cuando se elige motor) y crea uno nuevo. Prueba: dos `chooseEngine` con `effort` distinto devuelven motores distintos y el primero quedó cerrado.
  2. **Regla de disponibilidad con API key.** SPEC §12.7.5 ya tiene la regla nueva (`tokenSource` o `apiKeySource`). Aplícala en `probeStatus` con una prueba para cada caso: sesión, solo key, ninguna.
  4. **Key vacía.** `.env.example` trae `ANTHROPIC_API_KEY=` vacía y Next.js la carga como cadena vacía. `engineEnv(env = process.env)` en `claude-code.ts` quita esa variable si está vacía, y la usan el motor, `complete` y `probeStatus`. Prueba: vacía → ausente; con valor → presente. (Agregado al worker ya lanzado.)
  3. **Opciones del sondeo.** Agrega `strictMcpConfig: true` a las opciones de `probeStatus`, como pide §12.7.5, para no cargar los conectores de la cuenta.
- Ronda de feedback (sonnet, rama `task/046-conectar-motor` @ 2e07b74): aprobado. Los cuatro puntos aplicados con pruebas; 655 pruebas en verde.
**Plan:** `SPEC.md` §12.7.2 y §12.7.5

## Objetivo

Que un turno con un modelo de un proveedor `claude-code` corra en `claudeCodeEngine`, que `GET /api/providers` diga si Claude Code está disponible y que las sesiones se cierren al apagar el servidor.

## Contexto

- `SPEC.md` §5 (`GET /api/providers`), §12.7.2, §12.7.5
- `docs/engine/claude-code-spike.md` (041), pregunta 4
- `src/server/context.ts`, `src/app/api/providers/route.ts`, `src/server/engines/claude-code.ts` (045)

## Interfaz exacta

- `chooseEngine`: para `claude-code` devuelve un motor compartido por proceso y por `(provider.id, model)`, creado la primera vez. Los demás tipos siguen con `aiSdkEngine(resolveModel(...))`.
- La memoria (§9.7) usa `chooseEngine` con `config.memory.model`, igual que el turno.
- `src/server/engines/claude-code.ts` suma `export async function claudeCodeStatus(deps?: { query?: typeof query; now?: () => number }): Promise<{ available: boolean }>`, con la técnica que haya elegido 041 y caché de 60 s.
- `GET /api/providers`: para `claude-code`, `configured = (await claudeCodeStatus()).available` y `models = provider.models`. No agrega campos con datos de cuenta.
- El `stop` de `SIGINT`/`SIGTERM` en `context.ts` llama a `close()` de cada motor creado.

## Criterios de aceptación

- `tests/api/turn.test.ts` suma un caso con `makeEngine` que devuelve un `claudeCodeEngine` con `query` falso: el turno `think` termina `ok` y su commit tiene autor `claude/<model>`.
- `tests/api/providers.test.ts` (o el que exista): con `claudeCodeStatus` falso, `configured` refleja `available`; la respuesta no contiene más llaves que las de §5.
- Dos turnos en dos notas reutilizan el mismo motor (una sola instancia).
- `pnpm typecheck` y `pnpm test` en verde.

## Fuera de alcance

- Interfaz (047) y documentación (048).
