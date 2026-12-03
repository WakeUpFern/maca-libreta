# 045 — Motor Claude Code

**Estado:** integrado (826da47)
**Modelo asignado:** opus (diseño de un módulo nuevo con sesiones, procesos y el invariante del modo comentar)
**Historial:**
- Intento 1 (opus, rama `task/045-motor-claude-code` @ 402614e): aprobado. E1–E9 en verde y E10 corrido con éxito con la sesión del host y el binario incluido del SDK; 640 pruebas. AC2b parametrizada por motor sin cambiar sus aserciones. Acepto `persistSession: false` y el orden real de E7 en SPEC. Nit sin bloquear: `slot.verified` se marca al consumir el `init`; si el SDK llamara a una herramienta antes de que el bucle lea ese mensaje, la llamada se negaría con `tool_not_allowed` (falla cerrada, no abierta).
**Plan:** `SPEC.md` §12.7.4 y §12.7.6

## Objetivo

Implementar `claudeCodeEngine` con una sesión viva por nota, aislado de las herramientas nativas de Claude Code y con los criterios E1–E9 en verde.

## Contexto

- `SPEC.md` §12.7 completo
- `docs/engine/claude-code-spike.md` (041): **manda sobre §12.7 donde difieran**; si encuentras una diferencia que el líder no corrigió en SPEC, detente y repórtala
- `src/core/agent/engine.ts`, `src/core/agent/engines/ai-sdk.ts` (043)
- `src/core/agent/tools.ts` (`toolHandlers`, 042)

## Interfaz exacta

`src/server/engines/claude-code.ts`:

```ts
export function claudeCodeEngine(
  provider: Extract<ProviderConfig, { kind: "claude-code" }>,
  model: string,
  deps?: { query?: typeof query; now?: () => number; tmpDir?: string },
): Engine;
```

Implementa §12.7.4 completo: las opciones de `query`, las reglas 1–8 (herramientas por ranura del turno, reciclado por `hash(system)`, un turno = un mensaje, límite de pasos, abortar, vida de la sesión, errores y `complete`).

- El pool es interno al motor. Un mismo motor sirve todas las notas.
- `cwd` = `<tmpDir ?? os.tmpdir()>/maca-claude/<sha256(notePath) recortado>`, creado vacío. Nunca dentro del vault.
- Los temporizadores de inactividad usan `now` y `unref()`, para no retener el proceso en las pruebas.

## Criterios de aceptación

- `tests/server/engines/claude-code.test.ts` con `deps.query` falso cubre E1–E7 y E9 de §12.7.6.
- E1 es la prueba del invariante parametrizada por motor: el archivo de la prueba AC2b existente suma el caso `claude-code`. **No se borra ni se debilita el caso existente.**
- `pnpm typecheck` y `pnpm test` en verde.
- Reporte con el resultado de E10, corrido a mano con la sesión de Fernando, o «no corrido» si no hubo acceso.

## Fuera de alcance

- Elegir el motor desde la config y `GET /api/providers` (046).
- Interfaz (047).
