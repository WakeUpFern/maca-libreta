# 025 — Dibujos legibles: guía de dibujo y revisión de composición

**Estado:** integrado
**Modelo asignado:** sonnet (módulo nuevo de geometría, cambios en la herramienta `draw` y en los prompts; varias piezas conectadas)
**Historial:** —

## Objetivo

Que los dibujos de la IA salgan legibles con modelos modestos: el prompt enseña reglas de espacio con ejemplos, y el servidor rechaza un SVG con textos encimados, elementos fuera del lienzo o casi vacío, diciéndole al modelo qué corregir.

## Contexto

- `CLAUDE.md`, `docs/agents/worker-rules.md`
- `SPEC.md` §7 (herramienta `draw`), §8 (prompts), §11 (sanitizado y dibujo)
- `src/core/svg-sanitize.ts` (usa `isomorphic-dompurify`; reutiliza su forma de parsear)
- `src/core/agent/tools.ts` (herramienta `draw`, `DESCRIPTIONS`, `TurnState`), `src/core/agent/turn.ts` (donde se crea `TurnState`), `src/core/agent/prompts.ts`
- `tests/core/svg-sanitize.test.ts`, `tests/core/agent/turn.test.ts`, `tests/core/agent/prompts.test.ts`
- Caso real que motivó el ticket (Nemotron): título «Datos de entrada» arriba a la izquierda, «Entrenar» y «Predecir» encimados en la esquina derecha, saliéndose del lienzo, y «Modelo IA» escrito encima de un círculo. El resto del lienzo, vacío.
- En el cliente, el texto del SVG usa la fuente sans de la app; `font-size` por defecto es 16 si el elemento no lo trae.

## Interfaz exacta

1. **`src/core/svg-layout.ts`** (nuevo, puro, sin E/S). Opera sobre un SVG **ya sanitizado**:
   ```ts
   export type LayoutIssue =
     | { code: "text_overlap"; texts: [string, string] }            // contenido de los dos textos
     | { code: "out_of_bounds"; element: string; box: Box }          // element = etiqueta y, si es text, su contenido
     | { code: "text_over_stroke"; text: string; element: string }   // un trazo cruza la caja de un texto
     | { code: "too_sparse"; drawables: number };
   export type Box = { x: number; y: number; width: number; height: number };
   export function textBox(x: number, y: number, content: string, fontSize: number, anchor: "start" | "middle" | "end"): Box;
   export function checkLayout(sanitizedSvg: string): LayoutIssue[];
   export function layoutFeedback(issues: readonly LayoutIssue[]): string; // en español, una línea por problema, con coordenadas redondeadas y qué hacer
   ```
   - Ancho estimado de texto: `0.58 * fontSize * longitud` (longitud en puntos de código). Alto: `fontSize`; la caja va de `y - 0.8*fontSize` a `y + 0.2*fontSize`. `start` empieza en x, `middle` centra, `end` termina en x.
   - `text_overlap`: dos cajas de texto se intersectan con área > 0 tras encogerlas 1 px por lado.
   - `out_of_bounds`: la caja de un elemento sale de `[0, 640] × [0, H]` (H del `viewBox`) por más de 2 px. Cajas: `text` por la fórmula; `line` y `polyline` por sus puntos; `circle` por `cx±r, cy±r`; `path` por los puntos de sus comandos absolutos `M L H V C S Q T` (ignora los relativos y `A`; si el path solo tiene relativos, se omite).
   - `text_over_stroke`: un segmento de `line`/`polyline`, o el contorno de un `circle`, cruza la caja de un texto encogida 3 px por lado. Un texto dentro de un círculo cuyo contorno no lo toca está bien.
   - `too_sparse`: menos de 4 elementos dibujables.
   - Mensajes de `layoutFeedback`, por ejemplo: «"Entrenar" y "Predecir" se enciman. Sepáralos al menos 24 px o acorta las etiquetas.», «"Predecir" se sale del lienzo (x de 1180 a 1268, el ancho es 640). Muévelo dentro de 24–616.», «La línea cruza el texto "Modelo IA". Mueve la etiqueta fuera del trazo o termina la línea antes.», «El dibujo tiene solo 3 elementos. Un diagrama útil muestra al menos los pasos y cómo se conectan.»
2. **Herramienta `draw` (`tools.ts`)**:
   - Tras sanitizar, corre `checkLayout`. Si hay problemas y el turno lleva menos de `MAX_LAYOUT_REJECTIONS = 2` rechazos de composición, falla con `ToolFailure("layout_issues", layoutFeedback(issues) + "\nCorrige y vuelve a llamar draw con el SVG completo.")` sin emitir eventos de dibujo ni guardar nada. El contador vive en `TurnState` (`layoutRejections: number`, inicializado en 0 en `turn.ts`).
   - Al tercer intento con problemas, se acepta el dibujo tal cual (mejor un boceto imperfecto que nada).
   - `DESCRIPTIONS.draw` pasa a: «Dibuja un diagrama SVG a tinta bajo el párrafo de la cita. Sigue la guía de dibujo. El servidor rechaza textos encimados, elementos fuera del lienzo o dibujos casi vacíos y te dice qué corregir.»
3. **Prompt (`prompts.ts`)**:
   - Exporta `DRAWING_GUIDE`: reglas de composición y dos ejemplos SVG completos y válidos (pasan `sanitizeSvg` y `checkLayout` sin problemas). Reglas mínimas: lienzo 640 de ancho, márgenes de 24 px; planea una retícula antes de escribir coordenadas; etiquetas de 1 a 3 palabras con `font-size` 14 a 18; calcula el ancho de cada etiqueta como 0.6 × font-size × letras y deja 24 px entre elementos; nodos como círculos o cajas hechas con `path` con la etiqueta centrada dentro (`text-anchor="middle"`); flechas como `path` o `line` con punta de dos trazos cortos, que terminan antes del nodo; flujo de izquierda a derecha o de arriba abajo; de 3 a 8 nodos; usa el alto que necesites (H ≤ 960) en vez de apretar.
   - Ejemplo 1: flujo «Datos → Entrenamiento → Modelo → Predicción» en una fila con cajas y flechas, y una nota pequeña debajo.
   - Ejemplo 2: ciclo de 4 pasos en círculo o retroalimentación con una flecha de regreso.
   - `systemPrompt` agrega `DRAWING_GUIDE` en los modos `comment` y `write` (donde existe `draw`), no en `apply`.
   - El mensaje de la acción `draw` agrega: «Primero piensa qué partes y relaciones explican el pasaje; luego dibújalas siguiendo la guía.»
4. **`SPEC.md`**: el líder lo actualiza al revisar. Describe en el reporte cualquier firma que cambie.

## Criterios de aceptación

- `tests/core/svg-layout.test.ts` (nuevo):
  - `textBox` para los tres `text-anchor`.
  - El SVG del caso real (reconstruido con «Datos de entrada» en (120,40), «Entrenar» y «Predecir» en (560,40) y (580,40) con `font-size` 20, una línea horizontal, un círculo en (560,190) r=30 con «Modelo IA» en (520,200)) → reporta `text_overlap`, `out_of_bounds` y `text_over_stroke`.
  - Un diagrama limpio de 4 cajas y 3 flechas → `[]`.
  - Un path solo relativo no produce `out_of_bounds`; un `circle` con texto adentro sin tocar el contorno no produce `text_over_stroke`.
  - `too_sparse` con 3 elementos.
  - `layoutFeedback` menciona el contenido de los textos y una acción.
- `tests/core/agent/prompts.test.ts`: los dos ejemplos de `DRAWING_GUIDE` pasan `sanitizeSvg` y `checkLayout` sin problemas; `systemPrompt("apply", "")` no incluye la guía y `systemPrompt("comment", "")` sí.
- `tests/core/agent/turn.test.ts`: con el modelo simulado, un `draw` con problemas falla con `layout_issues` (`tool.result` `ok: false`, sin `drawing.*` ni archivo), el segundo `draw` corregido se guarda; y un turno con tres `draw` con problemas guarda el tercero.
- Las pruebas existentes de dibujos (AC8, AC9, e2e de dibujos) siguen pasando; si un SVG de prueba existente ahora tiene problemas de composición, corrige el SVG de la prueba, no la regla, y dilo en el reporte.
- `pnpm typecheck` y `pnpm test` en verde.

## Fuera de alcance

- `src/core/schemas.ts` (lo toca el ticket 024 en paralelo); la descripción del campo `svg` se queda como está.
- Medir texto con una fuente real o un navegador.
- Nuevos elementos SVG permitidos (`rect`, `polygon`), rellenos o animaciones nuevas.
- La interfaz del cliente.

## Historial de revisión

**Intento 1 (worker sonnet, rama `task/025-dibujos-legibles` @ 6e9d621): cambios pedidos.** El resto del diff está bien. Un solo problema:

- El cliente (`src/app/(ui)/lienzo-dibujo.ts`) crea su propio `<svg>` y solo copia los hijos: con el SVG guardado toma `raiz.children` y en vivo recibe cada elemento suelto de `drawableElements`. Los atributos del `svg` raíz (y, en vivo, de los `g`) se pierden. Los ejemplos de `DRAWING_GUIDE` ponen `font-size`, `text-anchor`, `stroke` y `fill` en el raíz, así que en pantalla los textos saldrían a 16 px y alineados a la izquierda, y `checkLayout` mediría algo distinto a lo que se ve.

**Arreglo pedido:**
1. `svg-sanitize.ts`: al sanitizar, baja a cada elemento dibujable los atributos heredables permitidos (`stroke`, `stroke-width`, `stroke-linecap`, `stroke-linejoin`, `fill`, `font-size`, `text-anchor`) que tenga algún ancestro (`svg` o `g`) y que el elemento no traiga ya; el más cercano gana. Las reglas de color de `stroke`/`fill` se aplican después, igual que hoy. Así el SVG guardado y cada `drawing.element` son autosuficientes. Prueba en `tests/core/svg-sanitize.test.ts`: un `text` dentro de `<svg font-size="14" text-anchor="middle"><g font-size="18">…` sale con `font-size="18"` y `text-anchor="middle"`, y `drawableElements` también los trae.
2. `svg-layout.ts`: con el paso 1, ya no necesita heredar de ancestros; lee solo los atributos del elemento (por defecto 16 y `start`). Ajusta sus pruebas si dependían de la herencia.
3. Los ejemplos de `DRAWING_GUIDE` ponen `font-size` y `text-anchor="middle"` en cada `text` (más claro para el modelo), y siguen pasando `sanitizeSvg` + `checkLayout`.

**Intento 1, ronda de cambios (worker sonnet, rama `work-025` @ 97ae3e2): aprobado.** Herencia de atributos en `sanitizeSvg`, `checkLayout` sin herencia, ejemplos con atributos en cada `text`. typecheck, 388 pruebas y `dibujos.spec.ts` (3 + 1 omitida) en verde. SPEC §11.1 y §11.1b actualizados por el líder. pstack no estaba en el cache de la sesión en la nube; sin revisión thermo-nuclear.
