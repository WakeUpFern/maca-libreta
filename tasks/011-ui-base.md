# 011 — Interfaz base: marco, lista de notas y editor

**Estado:** integrado (a969378)
**Modelo asignado:** sonnet
**Historial:** —

## Objetivo

Construir el marco de la app con la guía de FEBAcode, la lista de notas (crear, renombrar, borrar) y el editor CodeMirror 6 con vista previa y autosave.

## Contexto

- `CLAUDE.md`
- `docs/diseno/guia-febacode.md` (léela completa: Fundamentos, Marco y pantallas, Movimiento, Responsive, Tokens y los componentes Boton, Campo, Dialogo, EncabezadoVista, EstadoVacio, AvisoFlotante)
- `SPEC.md` §2, §5.1, §13 (vista previa sin HTML crudo), S10, S11, S16
- API de `src/app/api/` (solo contratos)

## Interfaz exacta

- `src/app/globals.css`: tokens de la guía como variables `--maca-*` (color, tipografía Manrope vía `next/font/google`, radios, sombras, espaciado, movimiento) y modo oscuro si la guía lo define. Incluye `--maca-ink` y variantes `--maca-ink-N` usadas por los dibujos.
- Componentes en `src/app/(ui)/components/` con los nombres de la guía (`Boton`, `Campo`, `Dialogo`, `EncabezadoVista`, `EstadoVacio`, `AvisoFlotante`), solo los que se usen.
- Página principal: barra lateral con el árbol de notas (carpetas implícitas), botón "Crear una nota", editor a la derecha y espacio reservado para el panel lateral de comentarios (ticket 012).
- Editor: CodeMirror 6 con markdown, autosave con debounce de 800 ms a `PUT /api/note`, recarga ante 409. Alternar edición/vista previa; la vista previa renderiza markdown sin HTML crudo.
- Textos de interfaz en español de México según "Voz y textos" de la guía.
- Dependencias permitidas: `@codemirror/*` necesarios, `codemirror`, un renderizador de markdown sin HTML crudo (p. ej. `react-markdown` sin `rehype-raw`).

## Criterios de aceptación

- `pnpm build`, `pnpm typecheck` y `pnpm test` en verde.
- Prueba de Playwright `tests/e2e/notas.spec.ts`: crear nota, escribir, esperar autosave, recargar y ver el texto; renombrar; borrar.
- Revisión manual contra "Antes de entregar una pantalla" de la guía; adjunta capturas en el reporte (ruta de archivo).

## Fuera de alcance

- Comentarios, dibujos, historial, selector de modelo (tickets 012–015).

## Reporte y revisión

- worker-sonnet: PASS, rama `task/011-ui-base` @ 04f6056; 262 pruebas, 3 e2e, capturas a 390/1024/1280/1440 sin scroll horizontal.
- Líder: aprobado tras revisar capturas. Se acepta `@fontsource` en lugar de `next/font/google` (la guía pide fuentes como paquetes).
