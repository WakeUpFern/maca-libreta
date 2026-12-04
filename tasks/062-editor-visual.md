# 062 — Editor visual con markdown enriquecido

**Estado:** integrado (5f09edf)
**Modelo asignado:** opus (la superficie principal; decoraciones de CodeMirror y selección tocan el anclaje de comentarios)
**Historial:** opus, intento 1: PASS (e2e 40 passed). Pendiente para SPEC §2: dos tonos por color (letra y fondo), amarillo `#fff1a8` como `==`, «Sin color» quita, aplicar sobre parte de un tramo lo parte en tres.
**Decisión:** Fernando, 2026-12-04: sin barra superior; al seleccionar texto se cambian sus propiedades como en Word. Formato: lo que markdown ya expresa, enriquecido con subrayado, tachado, marcatextos y colores.

## Objetivo

Que la nota se escriba y se vea con formato, sin barra fija, y que el formato se aplique desde un menú al seleccionar texto.

## Contexto

- `src/app/(ui)/components/Editor.tsx`, `BarraFormato.tsx`, `MenuSeleccion.tsx`, `VistaPrevia.tsx`, `NotaVista.tsx`
- `src/app/(ui)/editor-markdown.ts`, `src/app/(ui)/formato-editor.ts`, `src/app/(ui)/subrayados.ts`
- `src/app/globals.css`, `docs/diseno/guia-febacode.md`, `tests/ui/`, `tests/e2e/`

## Interfaz exacta

- **Se queda CodeMirror.** El `.md` sigue siendo el texto del editor, así que offsets, selección y anclaje de comentarios no cambian. Vista en vivo al estilo Obsidian: los marcadores de markdown (`#`, `**`, `~~`, `==`, `<u>`, etc.) se ocultan cuando el cursor no está en esa línea o en ese tramo y el texto se ve con su formato.
- Sintaxis (fijada; el `.md` la guarda así):
  - títulos `#`–`###`, **negrita** `**`, *cursiva* `*`, tachado `~~`, listas, tareas `- [ ]`, citas `>`, código `` ` `` y bloques, enlaces;
  - subrayado `<u>texto</u>`;
  - marcatextos `==texto==` (amarillo) o `<mark style="background-color:#RRGGBB">texto</mark>`;
  - color de letra `<span style="color:#RRGGBB">texto</span>`.
  - Colores solo de una paleta fija de 8, definida en un archivo (`src/app/(ui)/paleta-texto.ts`) a partir de la guía de diseño. El renderizador sanitizado (`VistaPrevia`) acepta exactamente esas etiquetas con un `style` de esa forma y esos colores; cualquier otro `style` se descarta.
- `#Hola` sin espacio no es título (markdown estándar). Al escribir `# ` al inicio de línea, la línea se ve como título de inmediato.
- `BarraFormato` se borra. Los atajos de teclado se quedan (Ctrl+B, Ctrl+I, Ctrl+U, Ctrl+Shift+X tachado, Ctrl+Shift+H marcatextos).
- `MenuSeleccion` (aparece al seleccionar): fila de formato — tipo de texto (normal, título 1–3), negrita, cursiva, subrayado, tachado, marcatextos con paleta, color de letra con paleta, enlace, código — y debajo el campo «Pídele a Maca». Aplicar un formato a un tramo que ya lo tiene lo quita.
- Las pestañas Editar / Vista previa se quedan.

## Criterios de aceptación

- Pruebas de unidad de `formato-editor`: aplicar y quitar cada formato produce exactamente la sintaxis de arriba; aplicar color dos veces reemplaza el color, no anida.
- Prueba: con el cursor fuera, `**hola**` se muestra sin asteriscos; con el cursor dentro, se ven.
- Prueba: el sanitizador acepta `<span style="color:#…">` de la paleta y descarta `style="color:red;position:fixed"`, colores fuera de la paleta y `<script>`.
- Las pruebas de anclaje de comentarios siguen en verde sin cambios.
- e2e: seleccionar texto, pulsar «Subrayado» y «Color» guarda `<u>` y `<span style="color:…">` en el `.md`; no hay barra de formato fija.
- `pnpm typecheck`, `pnpm test` y `pnpm e2e` en verde.

## Fuera de alcance

- Fuente y tamaño de letra libres (no existen en markdown; el tamaño lo dan los títulos). Lienzo (061). Router (060).
