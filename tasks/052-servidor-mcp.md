# 052 — Servidor MCP por stdio

**Estado:** integrado (c118813)
**Modelo asignado:** sonnet (proceso nuevo con cliente HTTP, validación y manejo de errores)
**Historial:** intento 1 con worker-sonnet (2026-12-03): aprobado, rama task/052-servidor-mcp (029472f). Supuestos aceptados: `editar.operacion` usa los nombres de §7 (`replace`, `insert_after`, `insert_before`, `delete`); `comentar` lleva `sugerencia` opcional; `crear_nota` recibe `ruta` y `texto`. `ExternalOp` quedó duplicado en `src/mcp/types.ts`; lo resuelve 051.
**Plan:** `SPEC.md` §17.5 y supuesto S28

## Objetivo

Que Claude Code o Claude Desktop puedan conectarse a Maca con `pnpm mcp` y usar las siete herramientas de §17.5.

## Contexto

- `SPEC.md` §17.4 (contrato HTTP; 051 lo implementa en paralelo, así que trabaja contra el contrato con `fetch` falso) y §17.5
- `src/core/schemas.ts` (`toolSchemas`, para reutilizar los esquemas de las herramientas de edición y comentario)
- `@modelcontextprotocol/sdk` 1.32.2 (ya en el lockfile; pásalo de `devDependencies` a `dependencies`)

## Interfaz exacta

- `package.json`: script `"mcp": "tsx src/mcp/main.ts"`.
- `src/mcp/client.ts`: `export function macaClient(opts: { baseUrl: string; agent: string; fetch?: typeof fetch }): MacaClient`, con un método por ruta de §17.4. Cada respuesta se valida con Zod. Manda `X-Maca-Agent: <agent>` y nunca manda `Origin`.
  - Errores: `MacaError { code, message, status }`.
  - Error de red → `MacaError("maca_offline", "Maca no está corriendo en <baseUrl>. Ábrela con `pnpm start`.", 0)`.
- `src/mcp/server.ts`: `export function createMcpServer(client: MacaClient): McpServer`, con las siete herramientas de §17.5. Sus nombres y descripciones van en español, y los parámetros también (`ruta`, `cita`, `tipo`, `texto`, `id`, `consulta`, `limite`, `carpeta`, `operacion`, `texto_viejo`, `texto_nuevo`, `ancla`).
  - Un `MacaError` → `{ isError: true, content: [{ type: "text", text: "<code>: <message>" }] }`.
  - Un éxito devuelve JSON en texto.
- `src/mcp/main.ts`: lee `MACA_URL` (default `http://127.0.0.1:3000`) y `MACA_AGENT_NAME` (default `claude-externo`, validado con `^[a-z0-9][a-z0-9-]{0,31}$`). Si `MACA_AGENT_NAME` no es válido, escribe el error a stderr y sale con código 1. Conecta `StdioServerTransport`. No escribe nada a stdout fuera del protocolo.

## Criterios de aceptación

`tests/mcp/server.test.ts`, con un `Client` MCP real y transporte en memoria contra `createMcpServer`, y un `fetch` falso que responde según §17.4:

- X7: `listar_notas` (también con `carpeta`), `leer_nota`, `buscar` y `comentar` devuelven los datos del `fetch` falso. Las peticiones llevan `X-Maca-Agent` y no llevan `Origin`.
- Un 422 `quote_not_found` llega como `isError: true` con el texto `quote_not_found: …`.
- Con un `fetch` que rechaza, cualquier herramienta devuelve `isError` con el mensaje de `maca_offline`.
- Una respuesta HTTP con forma inválida → `isError` con `invalid_response`, sin lanzar.
- `editar` traduce `operacion` a la herramienta correcta (`replace`, `insert_after`, `insert_before`, `delete`).
- `main.ts` con `MACA_AGENT_NAME="Mal Nombre"` sale con código 1. Prueba con `child_process`.
- `pnpm typecheck` y `pnpm test` en verde.

## Fuera de alcance

- Las rutas del servidor (051).
- La documentación de cómo registrarlo (053).
