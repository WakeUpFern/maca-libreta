# 061 — Lienzo HTML y markdown, sin reglas de dibujo

**Estado:** integrado (307b15d)
**Modelo asignado:** sonnet (esquema, herramienta, prompt, almacenamiento y UI; la frontera de seguridad está fijada aquí)
**Historial:** sonnet, intento 1: PASS (test 762, e2e 44). El líder documentó en SPEC §11.3 el doctype, el script de altura y el riesgo residual de autonavegación del iframe. Observado: `dibujo sin archivo` en el log del e2e `maca-lee` (carrera de lectura, sin efecto visible).
**Decisión:** Fernando, 2026-12-04: el lienzo funciona como HTML y lector de markdown, sin reglas de dibujo. Claude crea sus propios assets. A futuro: live coding y que la persona dibuje y Claude lea lo que ve.

## Objetivo

Que Maca pueda dejar bajo un párrafo un lienzo de HTML propio (interactivo) o de markdown, sin guía de dibujo.

## Contexto

- `src/core/schemas.ts` (`Drawing`, `NoteView`), `src/core/agent/tools.ts` (`draw`), `src/core/agent/prompts.ts` (`DRAWING_GUIDE`), `src/core/agent/comportamiento/dibujo.md`
- `src/core/svg-sanitize.ts`, `src/core/svg-layout.ts`, `src/server/notes.ts` (lectura de dibujos)
- `src/app/(ui)/dibujos-editor.ts`, `src/app/(ui)/lienzo-dibujo.ts`, `src/app/(ui)/dibujos.ts`, `src/app/(ui)/components/VistaPrevia.tsx`, `src/app/(ui)/components/HiloComentario.tsx`
- `src/server/mock-model.ts`, `tests/e2e/dibujos.spec.ts`

## Interfaz exacta

- `Drawing` gana `format: "svg" | "html" | "md"` (default `"svg"`, así los dibujos viejos siguen valiendo). El archivo vive en `.meta/drawings/<id>.<svg|html|md>`.
- La herramienta `draw` se reemplaza por `canvas`: `{ quote: string, title: string(1..200), format: "html" | "md", content: string(1..200_000) }`. Sin chequeos de diseño (`svg-layout` ya no se aplica a lo nuevo). `draw` desaparece de los juegos de herramientas; los SVG viejos se siguen leyendo y mostrando sanitizados como hoy.
- `dibujo.md` se borra. Lo reemplaza `lienzo.md`, solo con el contrato: documento autocontenido; no hay red (todo pedido externo falla); ocupa el 100 % del ancho; usa `prefers-color-scheme` si le importa el tema. Ninguna regla de estilo, tamaño ni cantidad de elementos.
- **Frontera de seguridad (no negociable):** el HTML se muestra en `<iframe sandbox="allow-scripts" srcdoc=…>`, sin `allow-same-origin` ni `allow-top-navigation`, ni formularios ni ventanas emergentes. Al `srcdoc` se le antepone `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:">`. El HTML nunca se inserta en el DOM de Maca. La altura llega por `postMessage({ type: "maca:altura", alto })`; el padre acepta solo mensajes cuyo `event.source` sea ese iframe y limita el alto a 4000 px.
- `NoteView.drawings[].svg` se renombra a `content` (el contenido del archivo según `format`); la UI se ajusta.
- `format: "md"` se muestra con el mismo renderizador sanitizado de `VistaPrevia`.
- Los comentarios (`HiloComentario`) muestran su cuerpo como markdown con ese mismo renderizador (hoy sale `**Concepto:**` crudo).
- `mock-model.ts`: el guion que dibujaba ahora llama `canvas` con un HTML pequeño que usa un `<script>`.

## Criterios de aceptación

- Prueba: un lienzo HTML cuyo script intenta `fetch`, leer `parent.document` y `document.cookie` no logra ninguno (e2e: el iframe no tiene `allow-same-origin` y el CSP está en el `srcdoc`).
- Prueba: un `postMessage` de altura que no viene del iframe se ignora.
- Un `drawings.json` viejo con SVG sigue mostrándose igual.
- e2e: pedir «dibuja» con el modelo simulado muestra un lienzo cuyo script corrió (cambia un texto dentro del iframe).
- Un comentario con `**negrita**` se ve en negrita.
- `pnpm typecheck`, `pnpm test` y `pnpm e2e` en verde.

## Fuera de alcance

- Que la persona dibuje en el lienzo, live coding y exportar el lienzo como imagen para el modelo (tickets futuros). El editor (062).
