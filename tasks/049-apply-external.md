# 049 — `applyExternal` y `commitTurnState`

**Estado:** integrado (84a0bd9)
**Modelo asignado:** opus (toca el flujo de commits y la barrera del invariante del modo comentar)
**Historial:** intento 1 con worker-opus (2026-12-03): aprobado, rama task/049-apply-external (d3a16ba). Desviaciones aceptadas y ya en SPEC §17.2: `commitTurnState` recibe `mode` y `signal`; `withLock(fn, { wait })`; `createNote(path, content, commit?)`; `no_change` si git no ve cambios.
**Plan:** `SPEC.md` §17.2, supuestos S29 y S30

## Objetivo

Que un agente externo pueda aplicar una herramienta de §7 sobre una nota sin modelo, con la misma copia en memoria, el mismo invariante y el mismo commit que un turno de IA.

## Contexto

- `SPEC.md` §9.3, §17.1 y §17.2
- `src/core/agent/turn.ts` (`loadState`, el bloque que escribe a disco y commitea, `commitMessage`)
- `src/core/agent/tools.ts` (`toolHandlers`, `ToolFailure`)
- `src/core/notes-repo.ts` (`withLock`, `flushUserChanges`, `commitFiles`, `createNote`)

## Interfaz exacta

- Extrae de `runTurn` la escritura y el commit a `commitTurnState(repo, { path, state, loaded, author, message }): Promise<{ sha: string | null }>` en `src/core/agent/turn.ts` (exportada). Debe conservar la barrera del invariante tal como está hoy. `runTurn` la usa y su comportamiento no cambia.
- `src/core/agent/external.ts` (nuevo): `ExternalOp`, `ExternalResult`, `applyExternal` y `createNoteAsAgent`, tal cual §17.2.
  - `applyExternal` corre dentro de `repo.withLock` tras `flushUserChanges()`, carga el estado con `loadState`, arma `toolHandlers(mode, state, emit)` con un `emit` que no hace nada, y llama a `run(op.input, "ext")` del handler de `op.tool`.
  - Si no hay handler para `op.tool` en el modo de la nota → `{ ok: false, code: "tool_not_allowed" }`.
  - Un `ToolFailure` → `{ ok: false, code, message }` con el código del fallo, sin escribir nada.
  - Commit: autor `{ name: agent, email: AI_EMAIL }` y mensaje `maca(<agent>): <tool> en <path>`.
  - Nota inexistente → `note_not_found`.
- `createNoteAsAgent(repo, path, content, agent): Promise<{ sha: string }>`: commit del agente con mensaje `maca(<agent>): crea <path>`. Si la nota existe, lanza `RepoError("note_exists")`.

## Criterios de aceptación

`tests/core/agent/external.test.ts`, con repos git temporales reales:

- X1: `replace` en una nota en modo comentar → `tool_not_allowed`, el `.md` idéntico byte por byte (sha256) y HEAD sin cambios.
- X2: `comment` con cita válida → un commit con autor `<agent> <ai@local>` que solo toca `.meta/comments.json`.
- X3: `replace` en una nota en modo escribir → un commit con el cambio; `repo.revert` de ese sha deja el texto original.
- X4: con un turno simulado que retiene el mutex, `applyExternal` espera y se aplica al liberarse. Prueba con promesas controladas, sin `sleep`.
- `quote_not_found` y `comment_not_found` no escriben nada.
- `createNoteAsAgent` crea la nota con el autor del agente; una ruta existente da `note_exists`.
- La suite actual pasa **sin cambiar expectativas**, incluidas AC2, AC2b y E1.
- `pnpm typecheck` y `pnpm test` en verde.

## Fuera de alcance

- Rutas HTTP (051), búsqueda (050) y servidor MCP (052).
