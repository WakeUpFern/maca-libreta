# 019 — e2e de dibujos estable

**Estado:** integrado (313fad0)
**Modelo asignado:** haiku
**Historial:** —

## Objetivo

Que `tests/e2e/dibujos.spec.ts` (AC8, «stroke-dashoffset») no falle de forma intermitente.

## Contexto

- `tests/e2e/dibujos.spec.ts` (falló una vez en la línea 86: `expect(parseFloat(quieto.desfase)).toBe(0)`; pasó al repetir)
- `src/app/(ui)/lienzo-dibujo.ts` (animación)
- `tasks/016-e2e.md` (cómo se demostró la causa raíz de otra prueba inestable)

## Criterios de aceptación

- Explica la causa raíz en el reporte y demuéstrala (por ejemplo, forzando la condición de carrera con un retraso temporal que luego quitas).
- Corrige la prueba (o el código, si el fallo revela un defecto real) sin saltarla ni subir timeouts a ciegas. Espera un estado observable (fin de animación), no un tiempo fijo.
- `pnpm e2e -g "stroke-dashoffset" --repeat-each=20` → 20/20. `pnpm typecheck`, `pnpm test` en verde.

## Fuera de alcance

- `tests/e2e/comentarios.spec.ts` y componentes de comentarios (ticket 018 en paralelo).

## Reporte y revisión

- worker-haiku: rama `task/019-dibujos-e2e-estable` @ 0cc4fe9 (sin reporte formal). Causa: tras recargar, la animación vuelve a correr y la prueba leía `stroke-dashoffset` a mitad; ahora espera con `toHaveCSS(..., "0px")`, que reintenta hasta el estado estable.
- Líder: aprobado.
