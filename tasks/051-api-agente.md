# 051 — API del agente `/api/agent/*`

**Estado:** integrado (0531d8d)
**Modelo asignado:** sonnet (cinco rutas con validación, guardia de origen y traducción de errores)
**Historial:** intento 1 con worker-sonnet (2026-12-03): aprobado, rama task/051-api-agente (f223273). Aceptado fuera del contexto: `note_exists: 409` en `REPO_STATUS` de `src/server/http.ts`.
**Plan:** `SPEC.md` §17.4, supuestos S30 y S31

## Objetivo

Exponer por HTTP lo que un agente externo puede hacer, protegido contra llamadas desde el navegador.

## Contexto

- `SPEC.md` §5 (formato de errores), §17.1, §17.4
- `src/core/agent/external.ts` (049), `src/core/search.ts` (050)
- `src/server/http.ts` (`route`, `json`, `HttpError`), `src/app/api/notes/route.ts` y `src/app/api/note/route.ts` (estilo de las rutas)

## Interfaz exacta

- `src/server/agent-guard.ts`: `export function requireAgent(request: Request): string`. Devuelve el nombre del header `X-Maca-Agent` si cumple `^[a-z0-9][a-z0-9-]{0,31}$`. Lanza `HttpError(403, "agent_required", …)` si falta o no es válido, y `HttpError(403, "origin_forbidden", …)` si la petición trae el header `Origin`.
- Rutas nuevas en `src/app/api/agent/` (`runtime = "nodejs"`), tal cual §17.4:
  - `notes/route.ts`: `GET` (con `mode` de cada nota) y `POST` (`createNoteAsAgent`, 201; 409 `note_exists`).
  - `note/route.ts`: `GET`.
  - `search/route.ts`: `GET` (`q` obligatorio, `limit` opcional).
  - `op/route.ts`: `POST` (`ExternalOp` validado con un `z.discriminatedUnion` armado con `toolSchemas`; `ok: false` → 422 con `{ error: { code, message } }`).
- Las cinco llaman a `requireAgent` antes que nada.
- El nombre del agente sale del header y es el autor del commit (S30).

## Criterios de aceptación

`tests/api/agent.test.ts`, con el estilo de `tests/api/helpers.ts`:

- X5: sin header → 403 `agent_required`; header inválido → 403; con `Origin` → 403 `origin_forbidden`, también con el header de agente presente.
- X1 por HTTP: `op` `replace` en modo comentar → 422 `tool_not_allowed` y el `.md` igual.
- X2 por HTTP: `op` `comment` → 200 con `sha`; `git log -1 --format=%an` es el nombre del header.
- `GET /api/agent/note` solo trae comentarios `open` y `orphaned`.
- `POST /api/agent/notes` con ruta existente → 409; con ruta inválida (`../x.md`) → 400 `invalid_path`.
- `GET /api/agent/search?q=` vacío → `{ hits: [] }`.
- `pnpm typecheck` y `pnpm test` en verde.

## Además

- Reemplaza `src/mcp/types.ts` (copia local de `ExternalOp` hecha en 052) por el `ExternalOp` exportado de `src/core/agent/external.ts`, y borra ese archivo.

- El cuerpo de `POST /api/agent/op` solo acepta las seis herramientas de `ExternalOp` (`comment`, `reply_comment`, `replace`, `insert_after`, `insert_before`, `delete`). `applyExternal` no filtra `draw` ni `read_note` por sí solo.
- El `message` de un `ToolFailure` ya trae el prefijo `<code>: `. Quítalo en la respuesta 422 para que el MCP no muestre `quote_not_found: quote_not_found: …`.
- `applyExternal` y `createNoteAsAgent` lanzan `InvalidPathError` con una ruta inválida: tradúcelo a 400 `invalid_path`.

## Fuera de alcance

- El servidor MCP (052) y cambios a las rutas existentes de §5.
