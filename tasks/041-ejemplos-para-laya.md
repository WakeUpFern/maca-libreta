# 041 — Juntar ejemplos para entrenar a Laya

**Estado:** pendiente
**Modelo asignado:** sonnet (toca el registro de decisiones, la acción `think` manual y la interfaz)
**Historial:** —
**Plan:** `docs/plan-buddy.md`, meta 3 («Aprender de Fernando»), adenda 2026-12-02

## Objetivo

Romper el círculo «Laya calla porque no tiene ejemplos y no hay ejemplos porque Laya calla»: que cada uso manual de «Pensar conmigo», cada silencio marcado por la persona y un set inicial cuenten como filas etiquetadas para `laya fit`.

## Contexto

- `docs/router/laya-spike.md` §3 (en frío `intervenir` ≈ 0; `como` tiene algo de señal) y `docs/router/afinar.md`
- `src/core/router/decision-log.ts` (`DecisionRecord`, `toDatasetCsv`), `src/core/router/questions.ts` (`buildState`)
- `src/server/decisions.ts`, `src/server/buddy.ts`, `src/server/turns.ts` (acción `think` manual)
- `src/app/(ui)/components/` panel «¿Por qué?» (040), `MenuSeleccion.tsx`
- `docs/router/laya-spike-diffs.json`

## Interfaz exacta

1. **Origen de la fila.** `DecisionRecord` suma `source: "router" | "manual" | "seed" | "teacher"` (default `"router"` al leer registros viejos) y `label?: { intervenir: 0 | 1; como: BuddyHow }` cuando la etiqueta no sale del `outcome`.
2. **«Pensar conmigo» manual = ejemplo.** Al terminar un turno `think` pedido por la persona, el servidor guarda una fila `source: "manual"` con `state = buildState(...)` del pasaje seleccionado (el mismo formato que vería el router, con el párrafo como diff `+`), `label.intervenir = 1` y `label.como` = lo que el modelo hizo (comentario `explanation` → `explicar`, `challenge` → `cuestionar`, dibujo → `dibujar`, `suggestion` → `sugerir`; `question` → `cuestionar`). Si después la persona marca «Esto no ayudó», la fila se conserva con `intervenir = 1` pero `como` pasa a `callar` solo si no hubo otra salida útil (documentar la regla en el reporte).
3. **«Aquí sí quería ayuda».** En el panel «¿Por qué?», cada silencio del router tiene un botón que marca la fila `outcome: "silent"` con `label: { intervenir: 1, como: <elegido en un menú corto> }`. Otro botón «Bien callado» la marca `label: { intervenir: 0, como: "callar" }`.
4. **Set inicial.** `docs/router/set-inicial.csv` con `state,intervenir,como`: los 10 diffs del spike más al menos 30 casos escritos por el worker en el formato de `buildState`, balanceados (al menos 15 de callar y 5 de cada forma de intervenir), en español, con temas variados (estudio, trabajo, diario, listas). Fernando revisa y corrige las etiquetas antes del primer `fit`; el ticket queda `en revisión` hasta entonces.
5. **Exportación.** `toDatasetCsv(records, { includeSeed?: boolean })` incluye las filas con `label` (cualquier `source`) además de las de `outcome`. `GET /api/router/dataset?seed=1` concatena el set inicial. Una fila por `state` (la última gana).
6. **Contador.** El panel «¿Por qué?» muestra «N ejemplos de 35 para el primer ajuste» (con el número de `docs/router/afinar.md`).

## Criterios de aceptación

- Pruebas de `toDatasetCsv` con cada `source` y con duplicados; lectura de registros viejos sin `source`.
- Prueba: un turno `think` manual con un comentario `explanation` agrega una fila `manual` con `intervenir=1,como=explicar`.
- Prueba de las rutas que marcan «Aquí sí quería ayuda» y «Bien callado».
- `docs/router/set-inicial.csv` válido (prueba que lo parsea y comprueba el balance).
- `pnpm typecheck` y `pnpm test` en verde.

## Fuera de alcance

- Correr `fit` y servir la calibración (044).
- El router provisional que etiqueta como maestro (042 escribe filas `teacher`).
