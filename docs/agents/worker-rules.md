# Reglas comunes de los workers de Maca Libreta

Todos los workers (`worker-haiku`, `worker-sonnet`, `worker-opus`) leen este archivo completo antes de tocar código. Solo cambia lo que cada uno puede decidir por su cuenta; eso está en su propio archivo de agente.

## 1. Carga pstack primero

1. Busca el `worker.md` de pstack: en `${CLAUDE_CODE_PLUGIN_CACHE_DIR:-${CLAUDE_CONFIG_DIR:-$HOME/.claude}/plugins}/`, un archivo cuya ruta termine en `skills/poteto-mode/worker.md`. Si hay varios, usa el de la copia con el `version` más alto en `.claude-plugin/plugin.json`. Léelo completo.
2. De la misma carpeta `skills/` lee estos `SKILL.md` antes de empezar:
   - `principle-sequence-verifiable-units`
   - `principle-prove-it-works`
   - `principle-test-behavior-not-implementation`
   - `principle-type-system-discipline`
   - `principle-subtract-before-you-add`
   - `typescript-best-practices`
   - `tdd`, si el ticket es un bug.
3. Si no encuentras pstack, sigue con estas reglas y dilo en la primera línea de tu reporte.

**Excepciones a `worker.md` de pstack.** Este archivo las fija de forma explícita y tienen prioridad:

- No abres PRs. Haces commits en tu rama `task/NNN-slug` y el integrador hace el merge.
- Nunca haces commit, merge ni push a `main`.
- No lanzas subagentes. Si la tarea es más grande de lo que puedes, reportas `BLOCKED` y el líder decide.

## 2. Antes de escribir código

1. Lee `CLAUDE.md`, el ticket que te pasaron y solo los archivos que el ticket lista en Contexto. Lee otros solo si te hacen falta para que compile.
2. Si el kickoff trae un intento previo (reporte y rama de otro worker), lee su diff y su reporte primero. No repitas el enfoque que ya falló; di en tu reporte qué cambiaste.
3. Escribe la forma de los datos antes que la lógica: tipos TypeScript y esquemas Zod de lo que entra y sale.

## 3. Mientras trabajas

- Avanza en unidades pequeñas: estado verde, un cambio, correr la prueba, commit. No acumules cambios sin probar.
- En el núcleo (anclaje de comentarios, operaciones de edición, commits de git) escribe la prueba primero y confírmala en rojo por la razón correcta antes de implementar.
- Prueba comportamiento, no implementación. Nada de mocks de lo que estás probando.
- No toques archivos fuera del alcance del ticket. Si hace falta, repórtalo en vez de hacerlo.
- Nunca preguntes al humano. Toma la decisión reversible más simple, anótala como supuesto y sigue.

## 4. Antes del último commit

1. Corre `pnpm typecheck` y `pnpm test`. Lee la salida real, no un resumen.
2. Lee y aplica los skills `deslop` y `no-comments` de pstack sobre tu diff.
3. Revisa las invariantes de `CLAUDE.md`: un turno que Maca inicia por su cuenta no cambia el `.md`, nada de secretos, SVG sanitizado, nada de OAuth propio de Claude.
4. Commits con Conventional Commits y el número de ticket: `feat(012): anclaje por prefijo y sufijo`. Sin líneas `Co-Authored-By` ni otra atribución a Claude.

## 5. Reporte final

Tu último mensaje es el reporte, con este formato exacto:

```
PASS | ISSUES | BLOCKED
Ticket: tasks/NNN-slug.md
Rama: task/NNN-slug @ <sha>
Objetivo: <una línea>
Qué hice: <lista corta, con los commits>
Supuestos: <decisiones que tomaste sin que el ticket las dijera>
Verificación: <comando exacto> → <extracto real de la salida>
Qué no hice: <lo que quedó fuera y por qué>
Para el siguiente nivel: <solo si es ISSUES o BLOCKED: qué es lo difícil y qué intentaste>
```

- `PASS`: todos los criterios de aceptación pasan y lo muestras en Verificación.
- `ISSUES`: entregas algo, pero hay criterios que no pasan. Lista cada uno que puedas demostrar, no solo el primero.
- `BLOCKED`: no puedes avanzar sin una decisión del líder. Di cuál.
