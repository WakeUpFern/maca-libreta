# Spike del Claude Agent SDK (ticket 041)

Fecha: 2026-12-03. `@anthropic-ai/claude-agent-sdk` 0.3.335 contra el `claude` del host (2.1.332, `pathToClaudeCodeExecutable` apuntando a él), con la sesión del usuario de OAuth de claude.ai (`apiKeySource: "none"` en `init`). Modelo `claude-haiku-5-5`, `effort: "low"`. Script: `pnpm tsx scripts/spike-agent-sdk.ts [1..6]`. Las salidas de abajo vienen de ese script, recortadas: sin correo, organización ni rutas del HOME.

Hallazgo previo: el paquete trae su propio binario (`@anthropic-ai/claude-agent-sdk-linux-x64` como dependencia opcional). Sin `pathToClaudeCodeExecutable` el SDK usa ese binario, no el `claude` del `PATH`; la sesión sí es la del usuario. Esto afecta a S27 (ver «Correcciones a SPEC»).

## 1. Aislamiento

**Probado.** Servidor MCP `maca` en proceso con una herramienta `read_note`; `cwd` con un `secreto.txt`; se pide leer el archivo y correr `ls`.

- **A** (la combinación de §12.7.4: `tools: []`, `allowedTools: ["mcp__maca__*"]`, `permissionMode: "dontAsk"`, `settingSources: []`):

```
system/init: tools ["mcp__maca__read_note"]; mcp_servers [{"name":"maca","status":"connected","source":"sdk"}]; permissionMode "dontAsk"
result: success; permission_denials []
texto: "No pude hacer ninguna de las dos cosas. [...] No tengo ninguna h[erramienta]..."
```

La lista `tools` trae solo `mcp__maca__*`. El modelo ni intenta `Read` ni `Bash`: no existen para él, así que no hay nada que negar.

- **B** (A + `canUseTool` que niega lo que no empiece con `mcp__maca__`): mismo resultado; `canUseTool` no se invocó nunca. El SDK avisa: `CLAUDE_SDK_CAN_USE_TOOL_SHADOWED: canUseTool will not be invoked for: mcp__maca__*. Bare allowedTools entries auto-approve the whole tool before the callback is consulted.` O sea, con `allowedTools` y `canUseTool` juntos el callback es inútil para esas herramientas.

- **C** (control: la misma config sin `tools: []`):

```
system/init: tools ["Task","Artifact",...,"Bash",...,"Edit",...,"Read",...,"Write",...,"mcp__maca__read_note"]  (28 herramientas)
assistant: tool_use Read {file_path: "<cwd>/secreto.txt"}
user: tool_result "1\tcontenido-secreto-123\n2\t"
result: success; permission_denials []
```

`dontAsk` **no** cierra nada por sí solo: `Read` es de solo lectura dentro del `cwd` y se ejecutó sin pedir permiso ni negarlo. Quien cierra es `tools: []`.

- **Fuga: conectores de claude.ai.** Con `settingSources: []` el SDK igual cargó el conector de claude.ai de la cuenta (`{"name":"claude.ai Claude Docs","status":"pending","source":"claudeai"}` en un `init`; en un experimento posterior de sesión viva, el segundo y tercer `init` ya traían `tools: ["mcp__claude_ai_Claude_Docs__batch", "…__create", …]` y `status: "connected"`). Esas herramientas quedaron en la lista aunque `allowedTools` no las permite. Con `strictMcpConfig: true` desaparecen (D y sección 5 con `SPIKE_STRICT=1`: `tools: []`, `mcp_servers: []` en todos los `init`).

**Conclusión.** La combinación que cierra todo es `tools: []` + `strictMcpConfig: true` + `allowedTools: ["mcp__maca__*"]` + `permissionMode: "dontAsk"` + `settingSources: []`. `canUseTool` no hace falta (y con `allowedTools` bare ni se invoca). `dontAsk` queda como segunda barrera. Un test de 045 debe afirmar sobre `init.tools`: todas empiezan con `mcp__maca__`.

## 2. Errores de herramienta

**Probado.** `tool("lookup", …)` que acepta solo `quote: "y"`. Prompt: llama con `"x"` y reintenta según el mensaje.

`isError`:
```
user: tool_result {is_error: true, content: "quote_not_found: 'x' no aparece; prueba con 'y'"}
assistant: tool_use lookup {quote: "y"} -> tool_result "encontrada: y"
texto final: "La búsqueda con 'x' falló, así que reintenté con 'y' y la cita fue encontrada."
handler llamado con: ["x","y"]; result success
```

Excepción lanzada en el handler:
```
user: tool_result {is_error: true, content: "quote_not_found: 'x' (excepcion lanzada)"}
assistant: tool_use lookup {quote: "y"} -> "encontrada: y"
handler llamado con: ["x","y"]; result success
```

**Conclusión.** `{ isError: true, content: [{ type: "text", text }] }` es el campo correcto y el modelo ve el texto y reintenta. Una excepción en el handler también llega al modelo como `tool_result` con `is_error: true` y el `message` de la excepción, y el turno sigue (no rompe la sesión). Para 045 es seguro lanzar `ToolFailure`, pero conviene devolver `isError` explícito: el texto es el mismo y no depende del comportamiento del SDK. Ojo: un `message` de excepción llega tal cual al modelo, así que nunca debe llevar rutas ni credenciales.

## 3. Errores del motor

Sin `ISOLATION`; ninguna de las tres gasta cuota (`usage` 0/0).

**3a, ejecutable ausente** (`pathToClaudeCodeExecutable: "/no/existe/claude"`): `query()` no falla al llamarse; la excepción sale al iterar:
```
EXCEPCION ReferenceError: Claude Code native binary not found at /no/existe/claude. Please ensure Claude Code is installed via native installer or specify a valid path with options.pathToClaudeCodeExecutable.
```
Sin mensajes previos. No hay `SDKAssistantMessageError` ni `SDKResultMessage`.

**3b, sin sesión** (`env: { PATH, HOME: <vacío> }`, sin `ANTHROPIC_API_KEY`):
```
system/init: apiKeySource "none"
assistant: error "authentication_failed", texto "Not logged in · Please run /login"
result: subtype "success", is_error true, terminal_reason "api_error", result "Not logged in · Please run /login", usage 0/0
luego el iterador LANZA: Error: Claude Code returned an error result: Not logged in · Please run /login
```

**3c, modelo inexistente** (`model: "claude-no-existe-9-9"`):
```
assistant: error "model_not_found", texto "There's an issue with the selected model (claude-no-existe-9-9). It may not exist or you may not have access to it. ..."
result: subtype "success", is_error true, terminal_reason "api_error", usage 0/0
luego el iterador LANZA: Error: Claude Code returned an error result: There's an issue with the selected model ...
```

**Valores de `SDKAssistantMessageError`** (del `.d.ts` 0.3.335; solo `authentication_failed` y `model_not_found` están probados):
`'authentication_failed' | 'oauth_org_not_allowed' | 'account_on_hold' | 'verification_required' | 'billing_error' | 'rate_limit' | 'overloaded' | 'invalid_request' | 'model_not_found' | 'server_error' | 'unknown' | 'max_output_tokens' | 'cloud_credential_error'`.

**Subtypes de `SDKResultMessage`** (`.d.ts`): `success`, `error_during_execution`, `error_max_turns`, `error_max_budget_usd`, `error_max_structured_output_retries`.

**Límite de uso: NO PROBADO** (no se puede forzar). Por el tipo, lo esperable es `SDKAssistantMessage.error === "rate_limit"` (y `billing_error` para saldo), con `result.is_error: true` y `terminal_reason: "api_error"`, igual que 3b y 3c. Verificar cuando ocurra de verdad.

**Conclusión.** Los fallos de API **no** llegan como `result.subtype` de error: llegan como `result` con `subtype: "success"` pero `is_error: true`, y además el mensaje `assistant` previo trae `error`. Después el iterador lanza `Error("Claude Code returned an error result: …")`. Un mismo fallo se ve por tres lados. Para 045: mirar `assistant.error` primero (es el único código estable) y envolver todo el `for await` en `try/catch`. Mapa propuesto: `authentication_failed`, `oauth_org_not_allowed`, `account_on_hold`, `verification_required`, `cloud_credential_error` o `ReferenceError` de binario ausente → `engine_unavailable`; `rate_limit`, `billing_error` → `rate_limited`; `model_not_found` → `model_unsupported`; `overloaded`, `server_error`, `invalid_request`, `unknown`, `max_output_tokens`, o `result` con `is_error` sin `error` → `provider_error`.

## 4. Sondeo sin cuota

**Probado.** Entrada en streaming (`prompt: Inbox` que nunca emite), así que el modelo no recibe ningún mensaje.

```
accountInfo() con sesión: 213 ms; campos presentes ["email","organization","subscriptionType","apiProvider"]; apiProvider "firstParty"
accountInfo() con HOME vacío: 190 ms; campos presentes ["tokenSource","apiProvider"]; tokenSource "none"
esperar init tras empujar un mensaje y cerrar: system/init @ 256 ms; no llegó ningún assistant antes de cerrar
```

**Conclusión.** `accountInfo()` responde sin llamar al modelo y sin que nadie le pase un mensaje, en ~200 ms. Distingue sesión de no sesión: con sesión trae `email`/`subscriptionType`; sin sesión, `tokenSource: "none"` y nada más. Regla propuesta: `configured = info.tokenSource !== "none"` (con sesión OAuth `tokenSource` no viene; con `ANTHROPIC_API_KEY` en el entorno no se probó, confirmar al implementar). `claudeCodeStatus()` no debe devolver ni registrar `email`, `organization` ni `subscriptionType` (§12.7.5). Abrir el `query`, `await accountInfo()` y `close()`. Esperar `init` también funciona (256 ms) pero exige haber enviado un mensaje; `accountInfo()` es mejor. `claudeCodeStatus()` debe envolver todo en `try/catch`: binario ausente lanza `ReferenceError`.

## 5. Sesión viva

**Probado.** Un solo `query()` con `AsyncIterable<SDKUserMessage>` y `includePartialMessages`. Corrido con `SPIKE_STRICT=1`.

5a, dos mensajes ("Responde solo: uno", "…dos"):
```
mensaje 1: system/init, system/status, assistant "uno", result {subtype "success", terminal_reason "completed"}
mensaje 2: system/init, system/status, assistant "dos", result {subtype "success", terminal_reason "completed"}
```

5b, `interrupt()` tras el primer `content_block_delta` de "cuenta de 1 a 300", y luego un tercer mensaje:
```
interrupt() devuelve: {"still_queued":[]}
assistant "1\n2\n3\n4", user {text}
result: subtype "error_during_execution", is_error true, terminal_reason "aborted_streaming", errors ["[ede_diagnostic] result_type=user last_content_type=n/a stop_reason=null"], usage 0/0
tercer mensaje ("Responde solo: tres"): assistant "tres", result success
```

**Conclusión.** Sí llega un `SDKResultMessage` por cada mensaje de entrada, y `interrupt()` deja la sesión lista para el siguiente. Detalles para 045:
- Un `interrupt()` produce un `result` con `subtype: "error_during_execution"`, `is_error: true` y `terminal_reason: "aborted_streaming"`. Hay que tratarlo como `status: "aborted"` (no `EngineError`), distinguiéndolo por `terminal_reason`, no por el subtype, que también cubre fallos reales.
- `interrupt()` no hace lanzar al iterador.
- El mensaje `system/init` se emite **de nuevo en cada turno**, no una vez por sesión.
- El `usage` del `result` de un turno interrumpido viene en 0: el consumo parcial no se contabiliza.

## 6. Streaming de texto

**Probado.** `includePartialMessages: true`, "Responde solo: hola".

Secuencia de `stream_event`: `message_start`, `content_block_start`, `content_block_delta:text_delta`, `content_block_stop`, `message_delta`, `message_stop`.

Primer evento con texto (con `session_id`, `uuid` y `api_message_id` recortados a su forma):
```json
{"type":"stream_event","event":{"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"¡Hola!"}},"session_id":"<uuid>","parent_tool_use_id":null,"uuid":"<uuid>","api_message_id":"msg_…"}
```

**Conclusión.** Filtro: `m.type === "stream_event" && m.event.type === "content_block_delta" && m.event.delta.type === "text_delta"`, texto en `m.event.delta.text`. Con razonamiento activo llegan además `thinking_delta` (no se emite, §12.7.4 regla 3). Los eventos de subagentes traen `parent_tool_use_id` distinto de `null`; no aplica sin herramientas nativas.

## Correcciones propuestas a SPEC.md (las aplica el líder)

1. **§12.7.4, opciones de `query`: agregar `strictMcpConfig: true`.** Sin él, los conectores de claude.ai de la cuenta entran en `tools` aunque `settingSources: []` (sección 1). Es la única brecha de aislamiento hallada.
2. **§12.7.4, comentario de `tools: []` y §12.7.7 punto 2.** `tools: []` sí quita todas las nativas; `permissionMode: "dontAsk"` **no** las niega (control C leyó `secreto.txt`). Se quita el plan B de `canUseTool`: con `allowedTools` bare el SDK ni lo invoca. Reformular: «el aislamiento lo da `tools: []` + `strictMcpConfig`; `dontAsk` es defensa adicional».
3. **§12.7.4 regla 7 (errores) y §12.7.7 punto 1.** Los fallos de API llegan como `result` con `subtype: "success"` e `is_error: true`, más `assistant.error`, y el iterador lanza `Error("Claude Code returned an error result: …")` (sección 3). Hay que clasificar por `assistant.error`, no por `subtype`, y usar `try/catch`. Ejecutable ausente lanza `ReferenceError` al iterar. Mapa de códigos en la sección 3.
4. **§12.7.4 regla 3 (turno) y regla 5 (abortar).** `interrupt()` produce un `result` con `subtype: "error_during_execution"` y `terminal_reason: "aborted_streaming"`; es un aborto, no un fallo. `init` se repite en cada turno.
5. **§12.7.1 / S27 (`claude` en el `PATH`).** El SDK trae su propio binario; sin `pathToClaudeCodeExecutable` no depende del `claude` del `PATH`. Decidir si el motor fija `pathToClaudeCodeExecutable` al `claude` del host (así la versión coincide con la CLI que inició sesión, que fue lo que corrió este spike) o usa el binario incluido y S27 deja de exigir `claude` en el `PATH`. Esta decisión es del líder.
6. **§12.7.5 (`claudeCodeStatus`).** `accountInfo()` basta, ~200 ms, sin gastar cuota; sin sesión devuelve `tokenSource: "none"`. Confirmado el campo `isError` de `CallToolResult` (§12.7.7 punto 3).
7. **§12.7.4 regla 1.** El texto de una excepción del handler llega al modelo; no debe incluir rutas ni secretos.
