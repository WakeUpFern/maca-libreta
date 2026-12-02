# 034 — Interfaz: contexto de carpeta y memoria visibles

**Estado:** integrado (35d8e43)
**Modelo asignado:** sonnet (varios componentes)
**Historial:** —
**Plan:** `docs/plan-buddy.md`, meta 2

## Objetivo

Que la persona vea y edite el contexto de cada carpeta, sepa qué archivos leyó Maca en cada turno y pueda revisar o revertir lo que Maca aprendió.

## Contexto

- `docs/diseno/guia-febacode.md` (obligatoria)
- `src/app/(ui)/components/ArbolNotas.tsx`, `NotaVista.tsx`, `PanelHistorial.tsx`, `AjustesApp.tsx`, `useTurno.ts`
- Eventos `context.loaded` (031) y `memory.updated` (033)
- `src/app/api/` (nueva ruta de solo lectura para memoria)

## Interfaz exacta

1. Árbol de notas: `AGENTS.md` aparece primero en su carpeta con etiqueta «Contexto de la carpeta» e icono propio. Menú de carpeta: «Crear contexto de la carpeta», que crea `AGENTS.md` con una plantilla corta (Objetivo, Público, Estilo, No tocar).
2. Durante y después de un turno, la barra «Último turno» muestra «Leyó N archivos de contexto» con un desplegable de rutas (y «recortado» si aplica).
3. Panel «Lo que Maca recuerda» por carpeta: `GET /api/memory?folder=<ruta>` devuelve `{ memory: string | null, persona: string | null }` (texto tal cual). Se muestra como vista previa Markdown con botón «Editar» que abre el archivo en el editor normal (la ruta se edita por una ruta nueva `PUT /api/memory` que solo acepta esos dos archivos, con Zod).
4. El historial muestra los commits `maca: memoria` con una etiqueta distinta y el botón de revertir de siempre.
5. Ajustes de la app: «Memoria» (activar/desactivar, modelo, «Guardar mi perfil en el historial de git»).

## Criterios de aceptación

- E2E con el mock: crear contexto de carpeta, correr un turno, ver «Leyó 1 archivo de contexto»; ver el commit `maca: memoria` en el historial y revertirlo.
- Pruebas de las rutas `/api/memory` (lectura, escritura solo de los dos archivos permitidos, 400 con otra ruta).
- `pnpm typecheck`, `pnpm test` y `pnpm e2e` en verde.

## Fuera de alcance

- Que Maca proponga cambios a `AGENTS.md` con un comentario (ya funciona: es una nota).
- Proactividad (040).
