# Maca Libreta — CLAUDE.md

App de notas que piensa contigo. Fuente de verdad del producto: `docs/descripcion.md` (export del documento del proyecto). Fuente de verdad técnica: `SPEC.md`. Si el código contradice a SPEC.md, gana SPEC.md o se actualiza SPEC.md primero.

## Cómo trabajamos: una empresa de software de agentes

| Rol | Modelo | Responsabilidad |
| --- | --- | --- |
| Líder técnico | Opus (sesión principal) | Divide el trabajo, escribe tickets, asigna modelo, revisa cada entrega y decide si sirve. No implementa tareas que un worker pueda hacer. |
| Worker | Haiku, Sonnet u Opus (subagente) | Implementa un ticket en su propio worktree y entrega un reporte. |
| Integrador | Sonnet (subagente) | Une las ramas aprobadas a `main`, resuelve conflictos triviales y corre las pruebas. |

El líder es el único que habla con el humano y el único que aprueba trabajo.

## Flujo de una tarea

1. **Ticket.** El líder escribe `tasks/NNN-slug.md` con esta plantilla:
   - **Objetivo:** una oración.
   - **Contexto:** archivos a leer, nada más.
   - **Interfaz exacta:** firmas, tipos y esquemas Zod que debe exponer.
   - **Criterios de aceptación:** pruebas que deben pasar (idealmente ya escritas).
   - **Fuera de alcance:** lo que NO debe tocar.
   - **Modelo asignado** e historial de intentos.
   - **Estado:** `pendiente`, `en curso`, `en revisión`, `aprobado`, `integrado` o `bloqueado`.
2. **Implementación.** El worker trabaja en un worktree propio, rama `task/NNN-slug`. Nunca toca `main`.
3. **Entrega.** El worker termina con un reporte: qué hizo, qué no, dudas o supuestos, comando de pruebas y su salida.
4. **Revisión.** El líder lee el diff contra los criterios de aceptación y decide: **aprobar**, **pedir cambios** (feedback concreto, una vez) o **escalar**.
5. **Integración.** El integrador hace squash merge de las ramas aprobadas, una por una, con mensaje `NNN: <resumen>`, y corre la suite completa después de cada merge.

## Escalamiento de modelos

| Modelo | Para qué |
| --- | --- |
| Haiku | Una función o archivo bien especificado, con interfaz y pruebas dadas. Es el default. |
| Sonnet | Varias piezas conectadas, decisiones locales de diseño, depuración. |
| Opus | Cambios transversales, diseño de módulos, bugs que ya fallaron dos veces. |

Reglas:

- El líder empieza con el modelo más ligero que razonablemente pueda con la tarea. Si la tarea es claramente grande, puede asignar Sonnet u Opus de entrada y anota por qué en el ticket.
- Cada nivel tiene **un** intento y **una** ronda de feedback. Si falla de nuevo, se escala al siguiente nivel con el ticket, el feedback y el diff fallido.
- Si un worker falla por un ticket ambiguo, el problema es del ticket: el líder lo reescribe antes de escalar.
- Cada escalamiento se registra en el historial del ticket.

## Paralelismo

- Hasta 4 workers a la vez, siempre empezando por los tickets de Haiku.
- Solo corren en paralelo tickets que no tocan los mismos archivos. El líder lo verifica antes de lanzarlos.
- El núcleo (anclaje de comentarios, operaciones de edición, flujo de commits) se hace en serie.
- Cada worker usa su propio worktree (`isolation: worktree`). Los worktrees se borran después del merge.

## Integración

- `main` siempre pasa `pnpm test` y `pnpm typecheck`.
- El integrador hace rebase sobre `main` antes de cada merge. Un conflicto que no sea trivial vuelve al líder, no se resuelve a ciegas.
- Nadie hace force push a `main`.

## Reglas de código

- TypeScript en modo `strict`. Validación con Zod en cada frontera (API, herramientas del agente, archivos JSON).
- Pruebas con Vitest. El anclaje de comentarios y las operaciones de edición se prueban antes de construir la interfaz.
- Invariante: un turno que Maca inicia por su cuenta nunca cambia el `.md`. Hay una prueba para eso y no se borra.
- No implementar OAuth propio de Claude. La suscripción solo se usa a través del Claude Agent SDK.
- Las API keys nunca se escriben en el repo de notas, en logs ni en commits.
- Todo SVG de la IA se sanitiza; todo HTML de la IA se muestra solo dentro del iframe aislado de SPEC (sin `allow-same-origin`, con CSP sin red) y nunca se inserta en el DOM de Maca.
- Commits con Conventional Commits (`feat:`, `fix:`, `test:`, `docs:`).

## Skills y subagentes

Usamos pstack de Lauren Tan (poteto), en su versión para Claude Code (`michael-denyer/pstack-claude`). Antes de instalar o actualizar cualquier skill de terceros, revisa sus scripts y su `SKILL.md`. Si una regla de pstack choca con este archivo, gana este archivo.

@.claude/pstack-models.md

**Subagentes del proyecto** (`.claude/agents/`):

| Agente | Modelo | Cuándo |
| --- | --- | --- |
| `worker-haiku` | haiku | Primer intento de casi todo ticket |
| `worker-sonnet` | sonnet | Tickets medianos o segundo intento |
| `worker-opus` | opus | Tickets grandes o tercer intento |
| `integrador` | sonnet | Merge de ramas aprobadas a `main` |

Las reglas comunes de los workers están en `docs/agents/worker-rules.md`.

**Cómo despacha el líder:**

- Cada worker se lanza con `isolation: worktree` y `run_in_background: true`. El kickoff lleva la ruta del ticket y, si hubo intento previo, el reporte y la rama del worker anterior. Nada de contexto pegado: rutas a archivos.
- Cada reintento o escalamiento es un subagente nuevo, nunca uno reanudado. Antes, el líder detiene al anterior y confirma que se detuvo.
- Para revisar, el líder lee el diff él mismo. En tickets de Sonnet u Opus, o que toquen el núcleo, además lanza `pstack:thermo-nuclear-review-subagent` sobre el diff. Su veredicto informa, pero la decisión es del líder.
- El integrador se lanza con la lista de tickets aprobados, en el orden en que deben entrar a `main`.

## Definición de terminado

Una tarea está terminada cuando: pasan sus criterios de aceptación, la suite completa está en verde en `main`, el ticket tiene el reporte final y SPEC.md refleja cualquier cambio de interfaz.
