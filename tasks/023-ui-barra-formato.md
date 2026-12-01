# 023 — Interfaz: barra de formato y Markdown más legible

**Estado:** integrado (588801e)
**Modelo asignado:** sonnet (integra CodeMirror, React, CSS y una dependencia de sanitizado)
**Historial:** —

## Objetivo

Que escribir una nota se sienta como un editor de texto: una barra de formato con títulos, negrita, cursiva, subrayado, tachado, código, enlaces, listas, cita, bloque de código y separador; atajos de teclado; títulos y listas con tamaño y forma dentro del editor; y una vista previa que muestre el subrayado.

## Contexto

- `CLAUDE.md`, `docs/agents/worker-rules.md`
- `docs/diseno/guia-febacode.md`: Fundamentos (tipografía, iconografía, accesibilidad), Boton (solo icono), Tokens
- `SPEC.md` §13 (regla de HTML en la vista previa)
- `tasks/022-formato-markdown.md` y `src/app/(ui)/formato-md.ts`
- `src/app/(ui)/components/Editor.tsx`, `NotaVista.tsx`, `VistaPrevia.tsx`, `Boton.tsx`, `MenuMas.tsx` (patrón de menú desplegable)
- `src/app/globals.css`, sección `/* Editor y vista previa */`
- `tests/e2e/notas.spec.ts`

## Interfaz exacta

1. **`components/BarraFormato.tsx`.** Barra pegada arriba de la hoja del editor (sticky dentro del área que desplaza), `role="toolbar"` con `aria-label="Formato"`, navegación con flechas izquierda y derecha (un solo `tabindex=0`, patrón ARIA toolbar). Grupos separados por una línea de 1 px en `linea`:
   - Menú «Estilo de párrafo» que muestra el bloque activo: Texto normal · Título 1 · Título 2 · Título 3.
   - Negrita (`Bold`), Cursiva (`Italic`), Subrayado (`Underline`), Tachado (`Strikethrough`), Código (`Code`) — con `aria-pressed` según `formatosActivos`.
   - Lista con viñetas (`List`), Lista numerada (`ListOrdered`), Lista de tareas (`ListChecks`), Cita (`Quote`) — con `aria-pressed` según `bloqueActivo`.
   - Enlace (`Link`), Bloque de código (`SquareCode`), Separador (`Minus`).
   - Botones de solo icono de 32 px, icono 15 px trazo 1.75, `aria-label` y `title` con el atajo («Negrita (Ctrl+B)»; en Mac, ⌘). Activo: `acento-suave` + `tinta`.
   - En pantallas de menos de 1024 px la barra se desplaza en horizontal, sin saltar de línea.
   - Deshabilitada (opacidad 0.5) cuando el editor está en solo lectura.
   - El botón no roba el foco del editor (`onMouseDown` con `preventDefault`) y después de aplicar el foco queda en el editor.
2. **`Editor.tsx`.** Expone la `EditorView` a la barra (prop o ref) sin recrear el editor. Atajos con `keymap` y prioridad sobre `defaultKeymap`: `Mod-b` negrita, `Mod-i` cursiva, `Mod-u` subrayado, `Mod-Shift-x` tachado, `Mod-e` código, `Mod-k` enlace, `Mod-Alt-0..3` párrafo y títulos, `Mod-Shift-8` viñetas, `Mod-Shift-7` numerada, `Mod-Shift-9` tareas, `Mod-Shift-.` cita. Enter continúa listas y citas (`markdownKeymap` de `@codemirror/lang-markdown`; verifica que esté activo).
3. **Markdown legible en el editor** (sin ocultar las marcas): `HighlightStyle` con `heading1` 22 px, `heading2` 18 px, `heading3` 15.5 px, peso 800; marcas de formato (`#`, `**`, `>`, `-`) en `tinta-3`; tachado con `line-through`; `<u>` con `text-decoration: underline` (no confundir con los subrayados de comentarios: estos usan su propio estilo y deben seguir viéndose igual); cita con borde izquierdo de 3 px en `linea` y `tinta-2`; código en DM Mono con fondo `superficie-2`.
4. **Vista previa.** `VistaPrevia.tsx` usa `rehype-raw` + `rehype-sanitize` con un esquema que solo agrega `u` a los elementos del markdown, sin atributos (SPEC §13). Listas de tareas con `remark-gfm` (tablas y tachado también). Estilos para `u`, `del`, listas de tareas (casilla deshabilitada), `hr`, `blockquote`, `code` y `pre`, en la sección del editor de `globals.css`.
5. **Dependencias.** `remark-gfm`, `rehype-raw`, `rehype-sanitize`, con versión exacta (el repo fija versiones), compatibles con `react-markdown@10`. Revisa que sean los paquetes oficiales de `remarkjs`/`rehypejs`.
6. **CSS.** Solo dentro de la sección `/* Editor y vista previa */` de `globals.css` o en una sección nueva `/* Barra de formato */` inmediatamente después de ella. Nada al final del archivo ni antes de esa sección (el ticket 021 trabaja en paralelo). Solo tokens.

## Criterios de aceptación

- `tests/ui/vista-previa.test.ts` (nuevo, render a cadena con `react-dom/server`): `<u>a</u>` produce `<u>a</u>`; `<u onclick="x">a</u>`, `<img src=x onerror=alert(1)>`, `<script>`, `<a href="javascript:…">` no dejan atributos ni elementos peligrosos; `- [x] hecho` produce una casilla; `~~a~~` produce `<del>`.
- `tests/e2e/notas.spec.ts` (agrega casos): seleccionar una palabra y pulsar Negrita deja `**palabra**` en el `.md` tras el autosave; `Ctrl+B` hace lo mismo; elegir «Título 2» en el menú antepone `## `; en una línea `- a`, Enter crea `- `.
- Los e2e de comentarios y dibujos siguen en verde (los subrayados de comentarios conviven con el formato).
- Navegable con teclado; probado a 390, 1024 y 1280 px.
- `pnpm typecheck`, `pnpm test`, `pnpm build` y `pnpm e2e` en verde.

## Fuera de alcance

- Cambiar `formato-md.ts` salvo un bug demostrado con prueba (repórtalo).
- Modo WYSIWYG o esconder las marcas de Markdown.
- Barra lateral, «Ajustes», `Trabajando.tsx` y la sección `/* Ajustes de la app */` (ticket 021).
- Núcleo y servidor.

## Reporte y revisión

- worker-sonnet: PASS, rama `task/023-ui-barra-formato` @ 1d069e7; 349 pruebas, build, e2e 26 passed / 2 skipped. Dependencias: remark-gfm 4.0.1, rehype-raw 7.0.0, rehype-sanitize 6.0.0. Quitó `img` del esquema de sanitizado; `.hoja` pasó a `overflow: clip` para la barra sticky.
- Líder: diff revisado (sanitizado y dependencias). Aprobado. SPEC §13 anota que `img` queda fuera de la vista previa. Pendiente sin prueba automática: atajos `Mod-Shift-.` y `Mod-Alt-N`, y Mac.
