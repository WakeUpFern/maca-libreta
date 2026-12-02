# 040 — Interfaz de la proactividad

**Estado:** integrado (4e92bd0 en main)
**Modelo asignado:** sonnet
**Historial:** —
**Plan:** `docs/plan-buddy.md`, meta 3, supuesto S21

## Objetivo

Que la persona pueda encender o apagar a Maca proactiva, vea cuándo Maca está leyendo y entienda por qué habló o se calló.

## Contexto

- `docs/diseno/guia-febacode.md` (obligatoria)
- `src/app/(ui)/components/AjustesApp.tsx`, `NotaVista.tsx`, `Trabajando.tsx`, `HiloComentario.tsx`
- Canal `GET /api/buddy/events` y evento `buddy.decision` (038); acción «Esto no ayudó» (039)

## Interfaz exacta

1. Ajustes de la app, sección «Maca proactiva»: interruptor (apagado por defecto), router (Laya, Jev), umbral con texto llano («Habla más» ↔ «Habla menos»), enfriamiento en minutos. Si el router no responde, un aviso en español con el comando del perfil `buddy`.
2. En la nota abierta, mientras el router decide o corre el turno: un subrayado animado discreto sobre el pasaje que cambió y «Maca está leyendo…» en la barra (respetar `prefers-reduced-motion`).
3. Los comentarios proactivos llevan una marca «Por iniciativa de Maca» y el botón «Esto no ayudó».
4. Panel de depuración plegable («¿Por qué?») con las últimas 20 decisiones `buddy.decision`: hora, intervino o calló, cómo, confianza y razón.

## Criterios de aceptación

- E2E con router falso: activar la proactividad, escribir, esperar el autosave, ver «Maca está leyendo…» y después un comentario con la marca; «Esto no ayudó» lo resuelve.
- Con la proactividad apagada no aparece nada.
- `pnpm typecheck`, `pnpm test` y `pnpm e2e` en verde.

## Fuera de alcance

- Dibujos con esquema estructurado y layout del servidor (visión futura, otro plan).
