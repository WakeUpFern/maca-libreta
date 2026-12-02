# 028 — Reescribir el comportamiento de Maca

**Estado:** integrado (a87ce5f)
**Modelo asignado:** opus (redacción y criterio; el resultado se juzga leyendo, no solo con pruebas)
**Historial:** —
**Plan:** `docs/plan-buddy.md`, meta 1

## Objetivo

Reescribir los `.md` de comportamiento para que Maca explique directo, pregunte solo cuando la decisión es de la persona y responda a lo que la persona pensó, sin perder la brevedad ni el «no elogiar por cortesía».

## Contexto

- `docs/plan-buddy.md` (sección «Principios del nuevo comportamiento»)
- `src/core/agent/comportamiento/*.md` (del ticket 027), `src/core/agent/prompts.ts`
- `SPEC.md` §8
- Referencia de tono: `skills/learn/behavior.md` de github.com/nykooi1/vibe-wise (MIT). Leer como inspiración; no copiar texto. Si algo se copia literal, agregar la atribución MIT en `NOTICE`.

## Interfaz exacta

1. `base.md`:
   - Quitar «Pregunta antes de responder. Prefiere una buena pregunta a una explicación larga.»
   - Agregar los siete principios del plan como reglas cortas y accionables, en segunda persona, en español.
   - Definir los callouts `**Concepto:**` y `**Por qué importa:**`: cuándo usarlos (idea nueva; conexión con la meta de la persona) y cuándo no (nunca de relleno, nunca los dos en un comentario de una línea).
   - Regla de «callarse»: si no hay nada que aporte, no llamar herramientas y terminar sin texto de relleno (hoy pide «dilo en una línea»; cambiar a no decir nada salvo en chat, donde basta una línea).
   - Mantener: no repetir la nota, no elogiar por cortesía, idioma de la nota, reglas de citas.
2. `comentar.md`: redefinir los tipos para que no empujen a preguntar: `explanation` es el default cuando la persona pidió entender; `question` solo para decisiones de la persona; `challenge` debe nombrar el razonamiento concreto que cuestiona.
3. `acciones.md`: reescribir `explain`, `challenge`, `deepen` como situaciones, no órdenes (por ejemplo, `explain`: «La persona quiere entender este pasaje. Explícalo directo…»).
4. Un hueco `{perfil}` en `base.md` donde el ticket 031 inyectará el contexto heredado; mientras tanto se reemplaza por vacío. Documentarlo en el reporte.
5. Set de evaluación: `docs/pruebas-tono.md` con 8 casos (nota corta + acción + selección) que cubran: pedido de explicación de un concepto, razonamiento con un hueco, decisión que es de la persona, nota sin nada que comentar, concepto ya dominado según el perfil, pasaje que pide diagrama, pasaje que no lo pide, respuesta a un hilo. Para cada uno: qué haría mal el prompt viejo, qué se espera ahora y una rúbrica de 4 puntos (directo, responde a lo que pensó, pregunta solo si es suyo, sin relleno). El líder corre el set con un modelo real antes y después y anota resultados en el ticket.

## Criterios de aceptación

- `tests/core/agent/prompts.test.ts`: las instantáneas del 027 se actualizan a propósito; pruebas nuevas que fallan si `base.md` contiene «Pregunta antes de responder» y que comprueban que los callouts y la regla de callarse están presentes.
- `SPEC.md` §8 se actualiza con los textos nuevos (o pasa a citar los archivos `.md` como fuente de verdad, decisión del worker justificada en el reporte).
- `docs/pruebas-tono.md` existe con los 8 casos.
- `pnpm typecheck` y `pnpm test` en verde.

## Fuera de alcance

- La acción `think` y el menú (ticket 029).
- Leer `persona.md` o `AGENTS.md` (tickets 030 y 031).
- `DRAWING_GUIDE` y la composición de SVG (ticket 025, ya integrado).
