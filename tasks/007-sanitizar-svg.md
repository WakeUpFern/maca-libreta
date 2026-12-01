# 007 — Sanitizado de SVG

**Estado:** integrado (6659f3d)
**Modelo asignado:** haiku
**Historial:** —

## Objetivo

Implementar `src/core/svg-sanitize.ts` según `SPEC.md` §11.1.

## Contexto

- `CLAUDE.md`
- `SPEC.md` §11.1

## Interfaz exacta

```ts
export type SanitizeResult =
  | { ok: true; svg: string; height: number; elementCount: number }
  | { ok: false; code: "empty_drawing" | "invalid_svg" };

/** DOMPurify (perfil SVG) + allowlist propia de §11.1. Idempotente: sanitize(sanitize(x).svg) === sanitize(x).svg */
export function sanitizeSvg(input: string): SanitizeResult;
/** Elementos dibujables del SVG ya sanitizado, en orden de documento, serializados uno por uno (para streaming). */
export function drawableElements(sanitizedSvg: string): string[];
```

Dependencia permitida: `isomorphic-dompurify` (versión fija).

## Criterios de aceptación

- **Prueba primero** en `tests/core/svg-sanitize.test.ts` con un corpus de vectores: `<script>`, `onload`/`onclick` en cualquier elemento, `<foreignObject>`, `<a href="javascript:...">`, `<use href>`, `<image>`, `<style>`, `style="..."`, `<animate>`, `xlink:href`, entidades XML, comentarios con código. Ninguno sobrevive.
- `stroke="red"` → `currentColor`; `stroke="var(--maca-ink-2)"` se conserva; `fill="black"` en `path` → `none`; en `text` se permite `currentColor`.
- `viewBox` resultante es `0 0 640 H` con `1 ≤ H ≤ 960`; se quitan `width`/`height`.
- SVG sin elementos dibujables → `empty_drawing`; texto que no es SVG → `invalid_svg`.
- Idempotencia comprobada en todo el corpus.
- `pnpm typecheck` y `pnpm test` en verde.

## Fuera de alcance

- No guardes archivos ni toques la UI.

## Reporte y revisión

- worker-haiku: PASS, rama `task/007-sanitizar-svg` @ 17b5d1c; 18 vectores hostiles, idempotencia, 101 pruebas en verde.
- Líder: aprobado.
