# 056 — Interfaz mínima

**Estado:** integrado (8c6e7fb)
**Modelo asignado:** sonnet (varios componentes conectados)
**Historial:** sonnet, intento 1: ISSUES por e2e; el líder corrió `pnpm e2e` completo: 36 pasan, 2 skipped, 1 falla (`ajustes.spec.ts` «con Ollama…»), que asume Ollama por defecto y falla cuando `claude` está en el PATH (S27). Ajeno a este diff; aprobado.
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

## Restos que dejaron 054 y 055 (también entran aquí)

- `src/app/(ui)/modo.ts` (tipo `AiMode` provisional) y el estado `modo` de `useNota.ts`: se borran.
- `api.ts`: se borran `markUnhelpful` y `getBuddyDecisions` (sus rutas ya no existen).
- `useBuddy.ts`: `useProactividadActiva` devuelve `true` fijo; se borra junto con lo que dependa de ella.
- `AjustesApp.tsx`: sin pestaña «Maca proactiva» ni enfriamiento.
- e2e: `historial.spec.ts`, `comentarios.spec.ts` y `ajustes.spec.ts` todavía hacen `PUT settings {mode}` (hoy responde 400); `proactividad.spec.ts` usa `buddy` y `/api/buddy/decisions`. Se ajustan o se borran según los criterios de aceptación.
- `base.md` todavía dice «Callouts, dentro de un comentario o del chat»: quita «o del chat».
- Sin router, el buddy no publica `buddy.decision` (SPEC §9.4): la interfaz no debe depender de ese evento.
