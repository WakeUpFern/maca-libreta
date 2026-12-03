# 056 — Interfaz mínima

**Estado:** pendiente (espera aprobación de Fernando; depende de 054 y 055)
**Modelo asignado:** sonnet (varios componentes conectados)
**Historial:** —
**Plan:** `/mnt/project-files/maca/propuesta-simplificar-riddled.md`, guía `docs/diseno/guia-febacode.md`

## Objetivo

Dejar en pantalla solo la nota, los comentarios y un lugar para pedirle algo a Maca.

## Contexto

- `src/app/(ui)/components/`: `NotaVista`, `MenuSeleccion`, `PanelComentarios`, `ChatNota`, `HiloComentario`, `AjustesNota`, `AjustesApp`, `SeccionProactiva`, `PanelPorQue`, `EstadoVacio`
- `src/app/(ui)/`: `useBuddy.ts`, `proactividad.ts`, `api.ts`, `useTurno.ts`
- `src/app/globals.css`, `tests/e2e/`, `tests/ui/`

## Interfaz exacta

- Se borran `SeccionProactiva`, `PanelPorQue`, `proactividad.ts` y la pestaña «Maca proactiva».
- `AjustesNota`: sin el radio de modo.
- `NotaVista`: sin «Revisar la nota» y sin el bloque «Último turno».
- `MenuSeleccion`: un solo campo «Pídele a Maca» que lanza `ask` con la selección.
- `PanelComentarios`: sin pestañas. Lista de hilos y, al pie, el campo «Pídele a Maca» (lanza `ask` sin selección); las respuestas de Maca a un `ask` que no dejó comentarios se muestran como un hilo más, no como chat aparte. `ChatNota` se borra.
- `HiloComentario`: un solo «Responder», que siempre lanza `reply` con IA. Sin «Por iniciativa de Maca» ni «Esto no ayudó».
- Textos: fuera los estados vacíos explicativos, las ayudas bajo los campos que repiten la etiqueta y los avisos de `noop`. Se quedan los errores y la confirmación de borrar.
- CSS sin uso de lo borrado se borra.

## Criterios de aceptación

- e2e: no existe ningún control de modo ni de proactividad; escribir un párrafo con el modelo simulado deja un comentario sin pulsar nada; pedir «cambia X por Y» en «Pídele a Maca» cambia la nota.
- `pnpm typecheck`, `pnpm test` y `pnpm e2e` en verde.

## Fuera de alcance

- Proveedores, la pestaña Avanzado, memoria, historial, dibujos.
