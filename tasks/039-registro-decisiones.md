# 039 — Registro de decisiones del router y exportación para `fit`

**Estado:** integrado (62ff51c)
**Modelo asignado:** sonnet
**Historial:** —
**Plan:** `docs/plan-buddy.md`, meta 3 («Aprender de Fernando»)

## Objetivo

Guardar cada decisión del router junto con lo que la persona hizo después, para ajustar Laya con sus propias preferencias.

## Contexto

- `src/server/buddy.ts` (038), `src/core/router/` (037)
- Rutas de comentarios: `src/app/api/comment/*/route.ts`, `src/server/comments.ts`
- `docs/router/laya-spike.md` (formato de `fit`)

## Interfaz exacta

1. `src/core/router/decision-log.ts`: líneas JSON en `.notes-app/router/decisiones.jsonl` (en `.gitignore` del vault: contiene diffs). Esquema Zod:
   ```ts
   { id, at, notePath, state, decision: RouterDecision, commentIds: string[], outcome: "pending" | "accepted" | "replied" | "dismissed" | "ignored" | "silent", outcomeAt? }
   ```
   `state` es exactamente el texto que recibió el router (`buildState`).
2. Resultados, a partir de lo que ya pasa con los comentarios del turno proactivo:
   - `accepted`: se aplicó la sugerencia o se resolvió tras editar el pasaje;
   - `replied`: la persona respondió en el hilo;
   - `dismissed`: se resolvió o borró sin cambios;
   - `ignored`: siete días sin nada;
   - `silent`: el router calló (sin comentario).
3. Acción «Esto no ayudó» en el hilo de un comentario proactivo, que marca `dismissed` de inmediato.
4. `scripts/router-dataset.ts` (o ruta `GET /api/router/dataset`): exporta CSV `state,intervenir,como` para `laya fit`. `accepted` y `replied` → `intervenir=1`; `dismissed` → `intervenir=0, como=callar`; `ignored` y `pending` se excluyen; `silent` se incluye solo si la persona lo marca como «aquí sí quería ayuda» (fuera de alcance por ahora: se excluye).
5. `docs/router/afinar.md`: cómo correr `fit` dentro del contenedor `laya` con ese CSV y cómo cargar la calibración (ruta del volumen), con el número mínimo de filas del spike.

## Criterios de aceptación

- Pruebas de cada transición de resultado, del recorte a `ignored` por tiempo y del CSV exportado.
- El `.jsonl` nunca entra a un commit (prueba).
- `pnpm typecheck` y `pnpm test` en verde.

## Fuera de alcance

- Ajustar Laya automáticamente; aquí solo se juntan datos.
