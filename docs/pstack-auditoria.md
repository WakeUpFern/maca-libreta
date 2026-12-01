# Auditoría de pstack-claude

Fecha: 2026-12-01. Commit revisado: `abedb40100a6fab56f991bfcd76834a4d9191418` (plugin `pstack` 0.9.162).

## Cómo está instalado

`.claude/settings.json` declara el marketplace `michael-denyer/pstack-claude` fijado (`ref`) a ese commit y habilita `pstack@pstack-claude`. Cualquier sesión de Claude Code en este repo lo instala desde ahí. Para actualizar: revisar el diff del nuevo commit, actualizar esta auditoría y cambiar el `ref`.

## Hooks (lo que corre solo)

| Hook | Qué hace | Riesgo |
| --- | --- | --- |
| `SessionStart` → `hooks/session-start.sh claude` | Lee `.claude/pstack-models.md` (local, solo lectura) y escribe en stdout `hooks/session-start-context.md`, un texto que pide usar `pstack:poteto-mode` en tareas de varios archivos. | Ninguno: sin red, sin escrituras. Se apaga con `session hook: off` en la hoja o `PSTACK_SESSION_HOOK=off`. |
| `pre-tool-use.sh` | Solo se registra para GitHub Copilot, no para Claude Code. | No aplica. |

## Scripts (solo corren si un skill los invoca)

| Script | Red | Escribe / borra | Nota |
| --- | --- | --- | --- |
| `poteto-mode/scripts/bootstrap.ts` | Sí: `bun install --frozen-lockfile` (npm) | Dentro de la carpeta del plugin | Dependencias fijadas por lockfile. |
| `poteto-mode/scripts/watch-pr/*` | Sí: `gh` (lectura de PRs y checks) | No | `ship-pr`/merge usan GraphQL, que en sesiones cloud está bloqueado. |
| `poteto-mode/scripts/worktree-audit.mjs` | `gh pr list` | No ("Never deletes anything") | Lee transcripts en `~/.claude`, `~/.codex`, etc. para saber qué worktrees están en uso. |
| `poteto-mode/scripts/resume.mjs` | No | Checkpoint dentro del repo | Valida que los archivos pertenezcan al proyecto. |
| `reflect/scripts/*.mjs` | No | No | Leen transcripts locales de Claude Code. |
| `statechart/scripts/*` | Descarga `tla2tools.jar` de GitHub con checksum SHA-256 | Temporales en `os.tmpdir()` que luego borra | Solo si se usa el skill `statechart`. Requiere Java. |
| `setup-pstack/scripts/*.sh`, `show-me-your-work/scripts/log.sh` | No | No / log local | — |

## Instrucciones de skills que chocan con CLAUDE.md (gana CLAUDE.md)

- `playbooks/shipping.md`, `autopilot-*.md`: hacen merge de PRs (`gh pr merge`, auto-merge) y `push --force-with-lease` sobre ramas propias. Aquí el merge a `main` lo hace solo el integrador tras aprobación del líder, y nadie hace force push a `main`.
- `playbooks/worktree-cleanup.md`: permite `git worktree remove --force` y `rm -rf` de artefactos. Aquí el integrador usa `git worktree remove` sin `--force` (ver `.claude/agents/integrador.md`).
- `worker.md`: los workers de pstack abren PRs; aquí no (ver `docs/agents/worker-rules.md`).

Ningún archivo envía datos a servicios propios del autor ni toca credenciales.
