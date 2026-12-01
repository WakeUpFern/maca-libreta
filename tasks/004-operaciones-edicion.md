# 004 — Operaciones de edición

**Estado:** integrado (8e85807)
**Modelo asignado:** haiku
**Historial:** —

## Objetivo

Implementar `src/core/edit-ops.ts`: `replace`, `insert_after`, `insert_before` y `delete` como funciones puras sobre un string, según `SPEC.md` §7.4.

## Contexto

- `CLAUDE.md`
- `SPEC.md` §7.1, §7.2 (esquemas `replace`, `insert_after`, `insert_before`, `delete`), §7.4
- `src/core/anchoring.ts` (usa `findUniqueQuote`; si el ticket 003 aún no está integrado, implementa una búsqueda local idéntica en semántica y anótalo)

## Interfaz exacta

```ts
export type EditOp =
  | { op: "replace"; old_text: string; new_text: string }
  | { op: "insert_after"; anchor_text: string; new_text: string }
  | { op: "insert_before"; anchor_text: string; new_text: string }
  | { op: "delete"; old_text: string };

export type EditError =
  | { code: "quote_not_found" }
  | { code: "quote_ambiguous"; count: number }
  | { code: "no_change" };

export type EditResult =
  | { ok: true; text: string; changed: { from: number; to: number } } // rango del texto nuevo
  | { ok: false; error: EditError };

/** Aplica una operación. Nunca muta ni normaliza el resto del texto. */
export function applyEdit(text: string, op: EditOp): EditResult;
/** Mensaje en español para devolver al modelo (p. ej. "La cita aparece 2 veces; amplíala con texto vecino"). */
export function editErrorMessage(e: EditError): string;
```

## Criterios de aceptación

- **Prueba primero** en `tests/core/edit-ops.test.ts`, en rojo antes de implementar.
- Cada operación con 1 ocurrencia produce exactamente el texto esperado.
- 0 ocurrencias → `quote_not_found`; 2 → `quote_ambiguous` con `count: 2`; en ambos casos el texto original no cambia (compara con una copia).
- `replace` con `old_text === new_text` → `no_change`.
- `\r\n` y la ausencia o presencia de salto final se preservan byte a byte.
- Inserción al inicio y al final del texto; texto con emojis y acentos.
- `pnpm typecheck` y `pnpm test` en verde.

## Fuera de alcance

- No toques disco, git ni comentarios. No reanclas aquí (eso lo hace el turno del agente).

## Reporte y revisión

- worker-haiku: PASS, rama `task/004-operaciones-edicion` @ faec467; 20 casos, 163 pruebas en total.
- Líder: aprobado.
