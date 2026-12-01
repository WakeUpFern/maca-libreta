# 014 — Interfaz: dibujos animados

**Estado:** integrado (625ac97)
**Modelo asignado:** sonnet
**Historial:** —

## Objetivo

Mostrar cada dibujo como widget de bloque bajo su párrafo, animado trazo a trazo, también durante el streaming.

## Contexto

- `CLAUDE.md`, `docs/diseno/guia-febacode.md` (Movimiento, Movimiento reducido)
- `SPEC.md` §6 (`drawing.*`), §11.2
- Código de 011 y 012

## Interfaz exacta

- Widget de bloque de CodeMirror tras el párrafo de `drawing.range`; dibujos huérfanos al final en "Dibujos sin lugar".
- Animación con `stroke-dasharray`/`stroke-dashoffset` y `getTotalLength()`, ~400 ms por elemento en orden; `text` con opacidad; `prefers-reduced-motion` → sin animación.
- Inserta el SVG ya sanitizado por el servidor; no uses `dangerouslySetInnerHTML` con nada que no venga de la API.

## Criterios de aceptación

- `pnpm build`, `pnpm typecheck`, `pnpm test` en verde.
- **AC8 (UI)** en `tests/e2e/dibujos.spec.ts`: "Dibujar" sobre una selección muestra el SVG y sus `path` cambian `stroke-dashoffset` durante la animación.

## Fuera de alcance

- Todo lo demás.

## Reporte y revisión

- worker-sonnet: código y pruebas completos (285 pruebas, 14 e2e con AC8), pero el permiso automático le negó el commit. Con la autorización de Fernando, el líder hizo el commit b663c1b sin los archivos generados por el build.
- Líder: aprobado. El SVG se importa con DOMParser + importNode y ya viene sanitizado por el servidor.
