# 013 — Interfaz: historial, diff y revertir

**Estado:** integrado (eb0563bc34aa)
**Modelo asignado:** haiku
**Historial:** —

## Objetivo

Vista de historial de la nota con diff por commit y botón para revertir turnos de IA.

## Contexto

- `CLAUDE.md`, `docs/diseno/guia-febacode.md`
- `SPEC.md` §5.4, §9.5, S13
- Código de 011 (marco y componentes)

## Interfaz exacta

- Panel "Historial" con la lista de `CommitInfo` (autor, fecha relativa, mensaje; los de IA marcados), diff unificado coloreado del commit elegido (`diff` o vista simple propia) y botón "Revertir este cambio" solo si `revertible`.
- Ante 409 `revert_conflict`: aviso que explica qué pasó y muestra el patch; sin editor de conflictos.

## Criterios de aceptación

- `pnpm build`, `pnpm typecheck`, `pnpm test` en verde.
- `tests/e2e/historial.spec.ts`: tras un turno de IA simulado en modo escribir, el commit aparece marcado como IA; revertir deja la nota como antes.

## Fuera de alcance

- Todo lo demás.

## Reporte y revisión

- worker-haiku: PASS, rama `task/013-ui-historial` @ d361970; 285 pruebas, 12 e2e.
- Líder: aprobado tras revisar capturas.
