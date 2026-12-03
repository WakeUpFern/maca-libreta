# 057 — SPEC y docs sin modos ni router

**Estado:** pendiente (espera aprobación de Fernando; va primero, CLAUDE.md pide actualizar SPEC antes del código)
**Modelo asignado:** haiku (solo texto)
**Historial:** —

## Objetivo

Que SPEC.md y los docs describan la libreta sin modos ni router.

## Contexto

- `SPEC.md` §1 (supuestos), §4, §5.3, §5.4b, §7.3, §8.2–8.5, §9.4, §16, §17.1 (S29)
- `CLAUDE.md` (regla del invariante), `docs/descripcion.md`, `docs/plan-buddy.md`, `docs/router/`, `README.md`

## Cambios

- Nuevo supuesto: Maca siempre lee; el modelo decide si comenta; solo escribe cuando la persona lo pide.
- Invariante en `CLAUDE.md`: «Un turno que Maca inicia por su cuenta nunca cambia el `.md`».
- §16 se borra. `docs/router/` y `docs/plan-buddy.md` se borran (quedan en git).
- S29: el agente externo puede editar cualquier nota.

## Criterios de aceptación

- `grep -n "modo comentar\|modo escribir\|router" SPEC.md CLAUDE.md README.md` no encuentra reglas vigentes.
