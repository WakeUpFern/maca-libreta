# 021 — Interfaz: «Ajustes» de la app y razonamiento visible

**Estado:** integrado (ed98a34)
**Modelo asignado:** sonnet (diálogo con varias secciones, estado de formulario y un evento nuevo del turno)
**Historial:** —

## Objetivo

Que desde una sección «Ajustes» de la app se elija el modelo global y su esfuerzo de razonamiento y parámetros avanzados, y que mientras la IA trabaja se pueda ver lo que está razonando.

## Contexto

- `CLAUDE.md`, `docs/agents/worker-rules.md`
- `docs/diseno/guia-febacode.md`: Fundamentos, NavegacionLateral (pie con «Ajustes»), Dialogo, Campo, Pestanas, Interruptor, Boton, Voz y textos
- `SPEC.md` §4 (`GenerationParams`, `AppConfig`), §5.5, §6 (`reasoning.delta`), §12.5 (presets de esfuerzo)
- `src/app/(ui)/Libreta.tsx`, `src/app/(ui)/components/SelectorModelo.tsx`, `CampoModelo.tsx`, `Dialogo.tsx`, `Campo.tsx`, `Pestanas.tsx`, `Trabajando.tsx`, `src/app/(ui)/modelos.ts`, `src/app/(ui)/useTurno.ts`, `src/lib/turn-client.ts`, `src/app/(ui)/api.ts`
- `tests/ui/modelos.test.ts`, `tests/e2e/ajustes.spec.ts`

## Interfaz exacta

1. **Entrada.** El bloque «MODELO GLOBAL» de la barra lateral se reemplaza por un elemento «Ajustes» (icono `Settings` de Lucide) en el pie de la barra, como pide NavegacionLateral. Abre el diálogo «Ajustes».
2. **Diálogo «Ajustes»** (`components/AjustesApp.tsx`), con `Pestanas` «Modelo» y «Avanzado»:
   - **Modelo:** proveedor y modelo (reusa `SelectorModelo`/`CampoModelo`, con el mismo trato de proveedores sin key). Debajo, «Esfuerzo de razonamiento» como grupo segmentado: Apagado · Bajo · Medio · Alto · Personalizado. Personalizado muestra un `Campo` numérico «Presupuesto de razonamiento (tokens)». Texto de ayuda en `ayuda`: «Más esfuerzo piensa más antes de responder: tarda más y gasta más tokens.»
   - Si el proveedor es `openai-compatible` con `thinking: "none"`, el grupo de esfuerzo se deshabilita y aparece una casilla «Este proveedor acepta razonamiento por plantilla (NVIDIA NIM, vLLM)». Marcarla cambia ese proveedor a `thinking: "chat-template"` al guardar. Para `ollama` el grupo se deshabilita con la ayuda «Ollama no admite razonamiento configurable todavía».
   - **Avanzado:** «Temperatura» (0–2, paso 0.1), «Top P» (0–1, paso 0.05), «Máximo de tokens de salida» (256–131072). Vacío = valor del proveedor. Errores de validación en línea con el texto de la guía (qué pasó y qué hacer), p. ej. «El presupuesto no puede pasar del máximo de tokens de salida. Súbelo o baja el presupuesto.»
   - Una acción principal «Guardar ajustes» que hace `GET /api/config`, modifica `defaultModel`, `providers[i].thinking` y `generation[modelKey(defaultModel)]` y hace `PUT /api/config`. Al terminar, `AvisoFlotante` «Guardaste los ajustes de «<modelo>».». Error del servidor → aviso con el mensaje.
3. **Lógica pura** en `src/app/(ui)/esfuerzo.ts`, probada en `tests/ui/esfuerzo.test.ts`:
   ```ts
   export type Esfuerzo = "apagado" | "bajo" | "medio" | "alto" | "personalizado";
   export const PRESUPUESTOS: { bajo: 1024; medio: 4096; alto: 16384 };
   export function esfuerzoDe(thinking: ThinkingParams | undefined): Esfuerzo | null; // null = sin configurar
   export function thinkingDe(esfuerzo: Esfuerzo, presupuesto?: number): ThinkingParams;
   ```
   Sin configurar se muestra como Apagado sin marcar nada guardado hasta que el usuario elige.
4. **Razonamiento visible.** El cliente acepta `reasoning.delta` (esquema en `turn-client.ts`/`useTurno.ts`). Mientras llega razonamiento y aún no hay texto ni herramientas, `Trabajando` dice «Estoy pensando» y ofrece un botón de texto «Ver razonamiento» (`aria-expanded`) que despliega el texto acumulado en un bloque `superficie-2`, 12.5 px, `tinta-2`, alto máximo 240 px con desplazamiento. Al terminar el turno el razonamiento se descarta.
5. **CSS.** Agrega tus reglas en `globals.css` en una sección nueva `/* Ajustes de la app */` inmediatamente antes de la sección `/* Editor y vista previa */`. Nada al final del archivo (el ticket 023 trabaja en paralelo en otra parte). Solo tokens, ningún valor directo.

## Criterios de aceptación

- `tests/ui/esfuerzo.test.ts`: ida y vuelta de cada preset; un presupuesto 3000 se lee como `personalizado`; `undefined` → `null`.
- `tests/e2e/ajustes.spec.ts` (agrega casos, no borres los existentes): abrir «Ajustes», elegir esfuerzo Alto y temperatura 0.6, guardar → `config.json` del vault tiene `generation["<provider>/<model>"]` = `{ temperature: 0.6, thinking: { enabled: true, budgetTokens: 16384 } }`. Presupuesto personalizado mayor que el máximo muestra el error en línea y no guarda.
- Una prueba (unitaria o e2e con el modelo simulado) de que `reasoning.delta` muestra «Estoy pensando» y el texto al desplegar.
- Navegable con teclado; foco devuelto al cerrar el diálogo; probado a 390, 1024 y 1280 px.
- `pnpm typecheck`, `pnpm test`, `pnpm build` y `pnpm e2e` en verde.

## Fuera de alcance

- Núcleo y servidor (`src/core`, `src/server`): ya los cambia 020.
- Editor, barra de formato y vista previa (ticket 023). No toques `Editor.tsx`, `VistaPrevia.tsx` ni la sección CSS del editor.
- Parámetros por nota: los ajustes son globales por modelo.
- Alta, baja o edición de proveedores (baseURL, key).

## Reporte y revisión

- worker-sonnet: PASS, rama `task/021-ui-ajustes-app` @ 8e006cb; 324 pruebas, build, e2e 28 passed / 2 skipped. Eliminó `SelectorModelo.tsx`; el botón de la barra tiene `aria-label` «Ajustes de la app». Arregló una carrera previa en el e2e del contador de tokens (esperar a que termine el turno). El e2e de razonamiento simula el SSE con `fetch` porque el modelo simulado no emite razonamiento.
- Líder: diff revisado contra el ticket. Aprobado. SPEC §12.5 actualizado con dónde se edita.
