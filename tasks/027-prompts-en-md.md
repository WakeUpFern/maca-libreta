# 027 — Mover los prompts de comportamiento a archivos `.md`

**Estado:** integrado (245630c)
**Modelo asignado:** haiku (mecánico, con prueba de igualdad)
**Historial:** —
**Plan:** `docs/plan-buddy.md`, meta 1

## Objetivo

Sacar los textos de comportamiento de `src/core/agent/prompts.ts` a archivos `.md` editables sin cambiar una sola letra del prompt que recibe el modelo.

## Contexto

- `CLAUDE.md`, `docs/agents/worker-rules.md`
- `SPEC.md` §8
- `src/core/agent/prompts.ts`, `tests/core/agent/prompts.test.ts`
- `next.config.mjs`, `vitest.config.ts`, `Dockerfile` (para que los `.md` viajen en la imagen)

## Interfaz exacta

1. Carpeta `src/core/agent/comportamiento/` con:
   - `base.md` (hoy `BASE`), `comentar.md` (`COMMENT_MODE`), `escribir.md` (`WRITE_MODE`), `dibujo.md` (`DRAWING_GUIDE` sin los ejemplos SVG), `instrucciones-nota.md` (la plantilla de §8.4 con `{instrucciones}`), `acciones.md` (un encabezado `## <accion>` por acción de §8.5, con el texto fijo de cada una).
   - Los ejemplos SVG (`FLOW_EXAMPLE`, `CYCLE_EXAMPLE`) se quedan en TypeScript: son datos que también usa `svg-layout`.
2. `src/core/agent/comportamiento.ts` (nuevo):
   ```ts
   export type Comportamiento = { base: string; comentar: string; escribir: string; dibujo: string; instruccionesNota: string; acciones: Record<string, string> };
   export function cargarComportamiento(): Comportamiento; // lee una vez y cachea
   export function parseAcciones(md: string): Record<string, string>; // pura
   ```
   El worker elige cómo se cargan los `.md` (lectura con `fs` en tiempo de arranque, o import como texto) y lo justifica en el reporte. Debe funcionar en `pnpm dev`, en `pnpm test` y en la imagen de Docker. `src/core/` sigue sin importar `next` ni `react`.
3. `prompts.ts` arma el mismo texto que hoy a partir de `cargarComportamiento()`. Las firmas `systemPrompt` y `actionMessage` no cambian.

## Criterios de aceptación

- Antes de mover nada, el worker agrega a `tests/core/agent/prompts.test.ts` una instantánea (`toMatchInlineSnapshot` o archivo) de `systemPrompt` para los tres modos con y sin instrucciones, y de `actionMessage` para cada acción. Tras el cambio, las instantáneas no cambian.
- `parseAcciones` tiene pruebas: encabezados en orden, texto multilínea, acción desconocida.
- `pnpm typecheck` y `pnpm test` en verde; el build de Next (`pnpm build`) también.

## Fuera de alcance

- Cambiar cualquier texto (eso es el ticket 028).
- `tools.ts`, `turn.ts`, la interfaz.
