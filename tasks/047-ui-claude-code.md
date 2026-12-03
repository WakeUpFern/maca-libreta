# 047 — Ajustes: proveedor Claude Code

**Estado:** integrado (83c8126)
**Modelo asignado:** sonnet (interfaz con estados y textos nuevos)
**Historial:**
- Intento 1 (sonnet, rama `task/047-ui-claude-code` @ c2e5336): aprobado. Selector, aviso, «Esfuerzo» y guardado de `effort` probados (662 pruebas) y verificados en navegador con captura. El estado «no disponible» solo está cubierto por prueba, porque en la máquina `claude` sí estaba disponible.
**Plan:** `SPEC.md` §12.7.1, §12.7.4 regla 7 y §12.7.5

## Objetivo

Que en Ajustes se pueda elegir Claude Code como motor, ver si está disponible y ajustar su esfuerzo, y que sus errores se entiendan.

## Contexto

- `src/app/(ui)/components/AjustesApp.tsx`, `src/app/(ui)/components/AjustesNota.tsx`
- `src/app/api/providers/route.ts` (046)
- `docs/diseno/guia-febacode.md`
- `SPEC.md` §12.7

## Interfaz exacta

- En el selector de modelo, los proveedores `claude-code` aparecen con el nombre «Claude Code (tu suscripción)».
- Si `configured` es false, se muestra un aviso permanente junto al selector: «Claude Code no está disponible. Instálalo y corre `claude` una vez para iniciar sesión.» Se puede seguir eligiendo; el turno fallará con `engine_unavailable`.
- Con un modelo `claude-code` elegido, los parámetros de generación (temperatura, top-p, razonamiento) se ocultan y aparece «Esfuerzo» (`low` a `max`, con nombres en español: bajo, medio, alto, muy alto, máximo), que edita `providers[i].effort` con `PUT /api/config`.
- Un `turn.end` `error` con `engine_unavailable` o `rate_limited` muestra el mensaje del evento tal cual, sin el código.

## Criterios de aceptación

- Pruebas de UI (`tests/ui/`) para: nombre en el selector, aviso cuando no está disponible, «Esfuerzo» en lugar de los parámetros y guardado del esfuerzo.
- `pnpm typecheck` y `pnpm test` en verde.
- Captura de Ajustes con Claude Code elegido, adjunta en el reporte.

## Fuera de alcance

- Agregar o borrar proveedores desde la interfaz.
- Cambios del servidor.
