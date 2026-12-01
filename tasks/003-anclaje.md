# 003 — Anclaje y reanclaje de comentarios

**Estado:** integrado (61f22c9)
**Modelo asignado:** sonnet (algoritmo con decisiones locales: puntaje, ventanas aproximadas)
**Historial:** —

## Objetivo

Implementar `src/core/anchoring.ts`: crear anclas y resolverlas contra texto que cambió, según `SPEC.md` §10.

## Contexto

- `CLAUDE.md`
- `SPEC.md` §4 (`Anchor`, `Range`), §7.1 (regla de citas), §10 completo
- `src/core/schemas.ts`

## Interfaz exacta

```ts
import type { Anchor } from "./schemas";
export type Range = { from: number; to: number };            // índices UTF-16
export type ResolveMethod = "exact" | "context" | "fuzzy";
export type Resolution = { range: Range; method: ResolveMethod; score: number } | null;

export type QuoteLookup =
  | { ok: true; range: Range }
  | { ok: false; code: "quote_not_found" }
  | { ok: false; code: "quote_ambiguous"; count: number };

/** Busca una cita literal; ok solo si aparece exactamente una vez (§7.1). */
export function findUniqueQuote(text: string, quote: string): QuoteLookup;
/** Ancla con hasta 32 caracteres de prefix/suffix (§10.1). No parte pares sustitutos UTF-16. */
export function createAnchor(text: string, range: Range): Anchor;
/** Resuelve un ancla contra el texto actual (§10.2). Función pura. */
export function resolveAnchor(text: string, anchor: Anchor): Resolution;
/** Similitud 1 - levenshtein/max(len). 1 si ambas vacías. */
export function similarity(a: string, b: string): number;
```

## Criterios de aceptación

- **Prueba primero:** escribe `tests/core/anchoring.test.ts` con cada fila de la tabla de `SPEC.md` §10.4 como un caso y confírmalo en rojo antes de implementar.
- Además: `findUniqueQuote` con 0, 1 y 2 ocurrencias; `createAnchor` en inicio y fin de texto; `createAnchor` no corta un emoji a la mitad en prefix/suffix; `resolveAnchor` con una nota de 200 000 caracteres termina en menos de 500 ms (prueba con tiempo).
- `pnpm typecheck` y `pnpm test` en verde.

## Fuera de alcance

- No leas ni escribas archivos ni `comments.json`; eso es el ticket 006.
- No agregues dependencias: implementa Levenshtein tú mismo (con límite de memoria O(n)).

## Reporte y revisión

- worker-sonnet: PASS, rama `task/003-anclaje` @ 79eaf0b; 78 pruebas, toda la tabla de §10.4, rendimiento bajo 500 ms.
- Líder: aprobado. Revisión hecha por el líder; el subagente thermo-nuclear de pstack no estaba disponible como tipo de agente en esta sesión.
