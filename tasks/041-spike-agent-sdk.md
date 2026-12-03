# 041 — Spike del Claude Agent SDK

**Estado:** integrado (31c1985)
**Modelo asignado:** sonnet (investigación con código real; las respuestas fijan el contrato de 045)
**Historial:**
- Intento 1 (sonnet, rama `task/041-spike-agent-sdk` @ 4b225d3): aprobado. Las 6 preguntas respondidas con salida real; correcciones aplicadas por el líder a SPEC §12.7.
**Plan:** `SPEC.md` §12.7, sobre todo §12.7.7

## Objetivo

Confirmar con el SDK real los cuatro puntos abiertos de §12.7.7 y dejar las respuestas escritas para que 045 no adivine.

## Contexto

- `SPEC.md` §12.7 completo
- `src/core/agent/tools.ts` (cómo se ve una herramienta hoy)
- Referencia del SDK: `https://code.claude.com/docs/en/agent-sdk/typescript`

## Interfaz exacta

- Agrega `@anthropic-ai/claude-agent-sdk` a `dependencies` (la versión estable de hoy, fijada).
- `scripts/spike-agent-sdk.ts`, ejecutable con `pnpm tsx scripts/spike-agent-sdk.ts`. Corre contra el `claude` del host con la sesión de Fernando. Cada experimento gasta una sola respuesta corta del modelo (`model: "claude-haiku-5-5"`, `effort: "low"`).
- `docs/engine/claude-code-spike.md` con una sección por pregunta: qué se probó, la salida literal (recortada) y la conclusión.

Preguntas a responder:

1. **Aislamiento.** Con `tools: []`, `allowedTools: ["mcp__maca__*"]`, `permissionMode: "dontAsk"` y `settingSources: []`, ¿qué lista `tools` trae el mensaje `system`/`init`? Pídele al modelo que lea un archivo o corra `ls`: ¿lo niega sin preguntar? Si algo nativo queda disponible, prueba con `canUseTool` que niegue todo lo que no empiece con `mcp__maca__` y documenta cuál combinación cierra todo.
2. **Errores de herramienta.** Un `tool()` cuyo handler devuelve `{ isError: true, content: [{ type: "text", text: "quote_not_found: …" }] }`: ¿el modelo ve el error y reintenta? ¿Y si el handler lanza una excepción?
3. **Errores del motor.** Los valores reales de `SDKAssistantMessageError` y los `subtype` de `SDKResultMessage` para: ejecutable ausente (`pathToClaudeCodeExecutable` falso), sin sesión (`HOME` temporal vacío y sin `ANTHROPIC_API_KEY`), modelo inexistente. El límite de uso no se puede forzar: copia lo que diga la documentación y márcalo como no probado.
4. **Sondeo sin cuota.** ¿`accountInfo()` de `Query` responde sin llamar al modelo? Si no, ¿basta con esperar el mensaje `init` y cerrar? Mide el tiempo de arranque.
5. **Sesión viva.** Con entrada en streaming (`AsyncIterable<SDKUserMessage>`), manda dos mensajes separados: ¿llega un `SDKResultMessage` por cada uno? ¿`interrupt()` a mitad del primero deja la sesión lista para el segundo?
6. **Streaming de texto.** Con `includePartialMessages: true`, ¿qué forma tiene el `stream_event` que trae un delta de texto?

## Criterios de aceptación

- `docs/engine/claude-code-spike.md` responde las 6 preguntas con salida real.
- Si alguna respuesta contradice §12.7, el reporte lo dice con la sección y la corrección propuesta. **No edites SPEC.md**: lo hace el líder.
- `pnpm typecheck` y `pnpm test` en verde. El script del spike no entra en la suite.

## Fuera de alcance

- Cualquier cambio en `src/`.
- Guardar salidas que contengan datos de cuenta (correo, organización): recórtalas.
