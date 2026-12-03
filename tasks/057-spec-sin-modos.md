# 057 — SPEC y docs sin modos ni router

**Estado:** integrado (705d6aa)
**Modelo asignado:** haiku (solo texto)
**Historial:** haiku, intento 1: PASS. El líder corrigió dos frases de §5.3 y la firma de `startBuddy`.

## Objetivo

Que SPEC.md y los docs describan la libreta sin modos ni router.

## Contexto

- `SPEC.md` §1 (supuestos), §4, §5.3, §5.4b, §7.3, §8.2–8.5, §9.4, §16, §17.1 (S29)
- `CLAUDE.md` (regla del invariante), `docs/descripcion.md`, `docs/plan-buddy.md`, `docs/router/`, `README.md`

## Cambios

- Nuevo supuesto: Maca siempre lee; el modelo decide si comenta; solo escribe cuando la persona lo pide.
- Invariante en `CLAUDE.md`: «Un turno que Maca inicia por su cuenta nunca cambia el `.md`».
- §16: el router es un portero opcional que se configura solo en `config.json`; sin router, el buddy corre `think` y el modelo decide. Se quitan `buddy.enabled` y `cooldownMinutes`. `docs/plan-buddy.md` pasa a histórico.
- S29: el agente externo puede editar cualquier nota.

## Criterios de aceptación

- `grep -n "modo comentar\|modo escribir\|proactividad apagada\|buddy.enabled" SPEC.md CLAUDE.md README.md` no encuentra reglas vigentes.
