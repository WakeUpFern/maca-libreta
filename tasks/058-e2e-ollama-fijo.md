# 058 — e2e de Ollama sin depender del PATH

**Estado:** integrado (22faa0f)
**Modelo asignado:** haiku (una prueba, cambio local)
**Historial:** haiku, intento 1: PASS, aprobado.

## Objetivo

Que la prueba e2e «con Ollama el esfuerzo queda deshabilitado…» pase tenga o no la máquina `claude` en el `PATH`.

## Contexto

- `tests/e2e/ajustes.spec.ts` (la prueba de la línea ~253 y el helper `prepararConfig`)
- SPEC.md §1 S27: con `claude` en el `PATH`, la config nueva trae `claude-code` y `ollama` (id `"ollama"`) y el modelo por defecto es Claude; sin `claude`, solo `ollama`. En ambos casos existe el proveedor `ollama`.

## Interfaz exacta

- La prueba fija ella misma el modelo global a Ollama con `PUT /api/config` (`defaultModel: { provider: "ollama", model: <el que use la config o uno cualquiera> }`) antes de abrir Ajustes, y restaura la config original en un `finally`, igual que `prepararConfig`. Puede extraer un helper compartido si sale más corto.
- No cambia código de `src/`.

## Criterios de aceptación

- `pnpm e2e` → `ajustes.spec.ts` completo en verde en esta máquina (que tiene `claude` en el `PATH`). Si `pnpm` no está en el PATH, crea un shim que llame `corepack pnpm` fuera del repo; Playwright lo necesita porque `playwright.config.ts` ejecuta `pnpm exec next dev`.
- `pnpm typecheck` y `pnpm test` en verde.

## Fuera de alcance

- `src/`, `playwright.config.ts` y las demás specs.
