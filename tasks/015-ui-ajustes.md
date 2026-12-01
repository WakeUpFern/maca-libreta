# 015 — Interfaz: ajustes de nota, selector de modelo y tokens

**Estado:** integrado (e8f4eaa)
**Modelo asignado:** haiku
**Historial:** —

## Objetivo

Editar instrucciones y modo de la nota, elegir modelo por nota y global, y mostrar tokens por turno.

## Contexto

- `CLAUDE.md`, `docs/diseno/guia-febacode.md`
- `SPEC.md` §4 (`NoteSettings`, `AppConfig`), §5.1 (settings), §5.5, §6 (`usage`), §12.2, S15
- Código de 011

## Interfaz exacta

- Diálogo "Ajustes de la nota": modo (Comentar / Escribir), instrucciones (texto libre), modelo (heredado o propio).
- Selector global de modelo con los proveedores de `GET /api/providers`; los no configurados aparecen deshabilitados con el motivo ("Falta la variable NIM_API_KEY").
- Contador de tokens del último turno (entrada / salida) visible junto a las acciones.
- El encabezado de la vista cabe en una fila a 1280 px: agrupa acciones secundarias (Renombrar, Borrar, Ajustes, Historial) en un menú «Más» si hace falta.
- La clase global `.dialogo` centra los `<dialog>` nativos (`margin: auto`); revisa Crear nota, Renombrar y Borrar.

## Criterios de aceptación

- `pnpm build`, `pnpm typecheck`, `pnpm test` en verde.
- `tests/e2e/ajustes.spec.ts`: cambiar a modo escribir muestra el chat; cambiar instrucciones crea un commit del usuario solo con `settings.json`.

## Fuera de alcance

- Todo lo demás.

## Reporte y revisión

- worker-haiku: PASS, rama `task/015-ui-ajustes` @ df7608a; 289 pruebas, 17 e2e; menú «Más», encabezado en una fila a 1280 px, diálogos centrados.
- Líder: aprobado.
