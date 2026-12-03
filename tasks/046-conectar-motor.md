# 046 — Conectar el motor Claude Code al servidor

**Estado:** pendiente
**Modelo asignado:** sonnet (varias piezas conectadas: selección de motor, estado, apagado)
**Historial:** —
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
