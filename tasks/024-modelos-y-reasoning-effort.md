# 024 — Lista de modelos por proveedor y razonamiento con `reasoning_effort`

**Estado:** integrado
**Modelo asignado:** sonnet (toca esquemas, traducción de generación, una ruta de API y el diálogo «Ajustes»)
**Historial:** —

## Objetivo

Que en «Ajustes» se pueda elegir `moonshotai/kimi-k3.1-pro` (u otro modelo) de una lista guardada en `config.json`, sin perder la opción de escribir cualquier ID a mano, y que los modelos que piden razonamiento con `reasoning_effort` (Kimi, DeepSeek, modelos tipo OpenAI) lo reciban así.

## Contexto

- `CLAUDE.md`, `docs/agents/worker-rules.md`
- `SPEC.md` §4 (`ProviderConfig`, `GenerationParams`), §5.5 (`GET /api/providers`), §12.1, §12.5
- `src/core/schemas.ts`, `src/core/generation.ts`, `src/app/api/providers/route.ts`
- `src/app/(ui)/modelos.ts`, `src/app/(ui)/esfuerzo.ts`, `src/app/(ui)/components/AjustesApp.tsx`, `src/app/(ui)/components/CampoModelo.tsx`
- `tests/core/schemas.test.ts`, `tests/core/generation.test.ts`, `tests/ui/modelos.test.ts`, `tests/ui/esfuerzo.test.ts`, `tests/e2e/ajustes.spec.ts`
- `README.md` (sección «Configurar un proveedor»)
- Referencia: `@ai-sdk/openai-compatible` traduce `providerOptions[provider.id].reasoningEffort` al campo `reasoning_effort` del cuerpo (ver `dist/index.js`, `getArgs`).

## Interfaz exacta

1. **`src/core/schemas.ts`**
   - `ProviderConfig` `openai-compatible`: `thinking: z.enum(["none", "chat-template", "reasoning-effort"]).default("none")`.
   - `openai-compatible` y `anthropic`: nueva llave `models: z.array(z.string().min(1).max(200)).max(100).default([])`. Un `config.json` viejo sin la llave sigue siendo válido.
   - `GenerationParams`: nueva llave opcional `thinkingStyle: z.enum(["chat-template", "reasoning-effort"]).optional()`. Sobrescribe `provider.thinking` solo para ese modelo (en NIM, Nemotron usa plantilla y Kimi usa `reasoning_effort`). Sigue `.strict()` y conserva el `superRefine`.
   - Exporta `type ThinkingStyle = "none" | "chat-template" | "reasoning-effort"`.
2. **`src/core/generation.ts`**
   - Estilo efectivo para `openai-compatible` = `params.thinkingStyle ?? provider.thinking`.
   - `"chat-template"`: igual que hoy.
   - `"reasoning-effort"`, nueva fila de la tabla:
     - `{ enabled: true, budgetTokens: n }` → `{ [provider.id]: { reasoningEffort: e } }` con `e = "low"` si `n <= 1024`, `"medium"` si `n <= 4096`, `"high"` si no.
     - `{ enabled: true }` sin presupuesto → `reasoningEffort: "medium"`.
     - `{ enabled: false }` → sin `providerOptions` (el modelo usa su valor por defecto).
   - Exporta `export function effortFromBudget(budgetTokens: number | undefined): "low" | "medium" | "high"`.
   - `ollama` y `anthropic` sin cambios; `thinkingStyle` se ignora en ellos.
3. **`GET /api/providers`**: para `openai-compatible` y `anthropic` devuelve `models: provider.models` (si la lista no está vacía). Ollama sigue con `/api/tags`. No consulta la red para los proveedores en la nube.
4. **`src/app/(ui)/modelos.ts`**: exporta `estiloSugerido(modelo: string): "chat-template" | "reasoning-effort" | null`, por prefijo sin distinguir mayúsculas:
   - `"reasoning-effort"`: empieza con `moonshotai/kimi`, `deepseek`, `deepseek-ai/`, `openai/`, `gpt-oss`, contiene `/gpt-oss`.
   - `"chat-template"`: empieza con `nvidia/nemotron`, `qwen/`, `qwen3`.
   - Lo demás: `null`.
5. **«Ajustes» (`AjustesApp.tsx`)**, solo para proveedores `openai-compatible`:
   - Quita la casilla «Este proveedor acepta razonamiento por plantilla…». En su lugar, un `select` «Cómo pide razonamiento este modelo» con opciones: «No lo admite» (`none`), «Plantilla de chat (Nemotron, Qwen)» (`chat-template`), «reasoning_effort (Kimi, DeepSeek)» (`reasoning-effort`).
   - Valor inicial: `generation[clave].thinkingStyle` si existe; si no, `estiloSugerido(modelo)` si no es `null`; si no, `provider.thinking`. Al cambiar el texto del modelo y no haber estilo guardado para ese modelo, se recalcula con la misma regla.
   - El grupo «Esfuerzo de razonamiento» se deshabilita cuando el estilo es `none`.
   - Con estilo `reasoning-effort`, la opción «Personalizado» se deshabilita y la ayuda del grupo dice: «Este modelo recibe el esfuerzo como low, medium o high.»
   - Al guardar: `generation[clave].thinkingStyle` = el estilo elegido si es distinto de `provider.thinking`; si es igual, se omite. `provider.thinking` no se modifica.
   - Al guardar, si el modelo escrito no está en `provider.models`, se agrega al final de la lista de ese proveedor (`openai-compatible` y `anthropic`). Así el modelo escrito a mano aparece la próxima vez.
   - `CampoModelo`: cambia el `placeholder` a «Elige de la lista o escribe el ID del modelo». El campo sigue siendo texto libre con `datalist`.
6. **`README.md`**: en «Configurar un proveedor», el ejemplo de NIM lleva:
   ```json
   "models": ["moonshotai/kimi-k3.1-pro", "nvidia/nemotron-3.5-lightning-30b-a3b"]
   ```
   y `"defaultModel": { "provider": "nim", "model": "moonshotai/kimi-k3.1-pro" }`, más una frase: el campo Modelo de «Ajustes» sugiere la lista y acepta cualquier otro ID.
7. **`SPEC.md`**: el líder ya lo actualizó (§4, §5.5, §12.1, §12.5). Si la implementación te obliga a cambiar una firma, dilo en el reporte.

## Criterios de aceptación

- `tests/core/schemas.test.ts`: config sin `models` ni `thinkingStyle` sigue validando; `models` por defecto `[]`; `thinking: "reasoning-effort"` válido; `thinkingStyle` inválido falla.
- `tests/core/generation.test.ts`: las filas nuevas de la tabla (low/medium/high en los bordes 1024, 1025, 4096, 4097; sin presupuesto → medium; `enabled: false` → `{}` sin `providerOptions`); `thinkingStyle: "reasoning-effort"` sobre un proveedor `chat-template` gana; `thinkingStyle` en `ollama` se ignora. Las pruebas existentes siguen pasando sin cambios.
- Prueba de la ruta o del catálogo: un proveedor `openai-compatible` con `models` los expone en `GET /api/providers` y en `construirCatalogo`.
- `tests/ui/modelos.test.ts`: `estiloSugerido` para `moonshotai/kimi-k3.1-pro`, `nvidia/nemotron-3.5-lightning-30b-a3b`, `deepseek-chat`, `llama3` (→ `null`).
- `tests/e2e/ajustes.spec.ts`: con un proveedor NIM sin `thinking`, escribir `moonshotai/kimi-k3.1-pro`, ver el select en «reasoning_effort», elegir «Bajo», guardar → el `PUT /api/config` lleva `generation["nim/moonshotai/kimi-k3.1-pro"] = { thinking: { enabled: true, budgetTokens: 1024 }, thinkingStyle: "reasoning-effort" }` y `providers[nim].models` incluye el modelo. Ajusta las pruebas e2e existentes que usaban la casilla de plantilla.
- `pnpm typecheck` y `pnpm test` en verde.

## Fuera de alcance

- Consultar `GET /models` de NIM u otros proveedores en la nube.
- Cambiar el prompt o la herramienta `draw` (ticket 025).
- Mandar `reasoning_effort: "none"` cuando el esfuerzo está apagado.

## Reporte final

- Worker sonnet: PASS en el primer intento (rama `task/024-modelos-y-reasoning-effort` @ f4a02ce). typecheck, 371 pruebas y `ajustes.spec.ts` (13) en verde.
- Ajustes del líder al integrar: `thinkingStyle` admite `"none"` (si no, elegir «No lo admite» en un proveedor con estilo propio no se guardaba); se quitaron cambios generados por Next en `next-env.d.ts`, `tsconfig.json` y `tsconfig.tsbuildinfo` (ahora en `.gitignore`).
- pstack no estaba en el cache de plugins de la sesión en la nube; no hubo revisión thermo-nuclear.
