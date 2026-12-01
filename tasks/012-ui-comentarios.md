# 012 — Interfaz: subrayados, hilos y acciones sobre selección

**Estado:** integrado (5d378fc)
**Modelo asignado:** sonnet
**Historial:** —

## Objetivo

Mostrar comentarios como subrayados por tipo, abrir su hilo en el panel lateral y lanzar turnos de IA desde la nota y desde una selección.

## Contexto

- `CLAUDE.md`, `docs/diseno/guia-febacode.md` (Panel del asistente, Movimiento, Carga)
- `SPEC.md` §5.2, §5.3, §6, §8.5, §10, S11
- Código de 011

## Interfaz exacta

- Decoraciones de CodeMirror sobre `comment.range` con color por `kind`; los `resolved` no se subrayan; los `orphaned` solo aparecen en el panel en una sección "Sin lugar en la nota".
- Clic en un subrayado abre el hilo en el panel: responder (con o sin pedir respuesta a la IA), resolver, reabrir, "Aplicar" en sugerencias.
- Botón "Revisar la nota" y menú sobre selección: Explicar, Cuestionar, Profundizar, Dibujar, Preguntar (campo libre).
- Cliente SSE en `src/lib/turn-client.ts` que valida cada evento con `TurnEventSchema` y actualiza la vista en vivo; muestra estado de carga según la guía; en modo escribir el editor queda de solo lectura durante el turno.
- Chat lateral (acción `chat`) visible solo en modo escribir.

## Criterios de aceptación

- `pnpm build`, `pnpm typecheck`, `pnpm test` en verde.
- **AC3** en `tests/e2e/comentarios.spec.ts`: con un comentario sembrado en el vault, el elemento subrayado contiene exactamente `exact`; clic → hilo visible.
- **AC4 (UI):** editar una palabra dentro del texto comentado mantiene el subrayado tras el autosave; borrar todo lo manda a "Sin lugar en la nota".
- Las pruebas e2e usan un modelo simulado inyectado por variable de entorno de prueba (`MACA_TEST_MODEL=mock`), nunca red.

## Fuera de alcance

- Dibujos (014), historial (013), settings (015).

## Reporte y revisión

- worker-sonnet: PASS, rama `task/012-ui-comentarios` @ 559ace2; 279 pruebas, 10 e2e (AC3 y AC4 de interfaz). Corrigió un bug de 011 (editor con texto viejo) y separó `src/core/note-path.ts` (rutas puras, aptas para el cliente).
- Líder: aprobado. Pendiente para 015: el encabezado de la vista ocupa dos filas a 1280 px.
