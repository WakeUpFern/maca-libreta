# Tickets

Un archivo por ticket: `NNN-slug.md`, con la plantilla de `CLAUDE.md`. El orden y las dependencias están en `SPEC.md` §15.

**Rama de integración.** En las sesiones en la nube de Claude Code no se puede empujar a `main` directamente. Mientras dure la fase 2, la rama `claude/project-thread-1pq1xm` cumple el papel de `main` para workers e integrador: las ramas `task/NNN-slug` salen de ella y se integran ahí. Fernando la pasa a `main` con un PR.

Desde la iteración MVP 2 (tickets 020+) se trabaja en local: las ramas `task/NNN-slug` salen de `main` y se integran en `main`.
