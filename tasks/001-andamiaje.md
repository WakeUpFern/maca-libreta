# 001 — Andamiaje del proyecto

**Estado:** integrado (bcd94d0)
**Modelo asignado:** haiku
**Historial:** —

## Objetivo

Dejar un proyecto Next.js (App Router) + TypeScript strict + Vitest + Tailwind que compile, con `pnpm test` y `pnpm typecheck` en verde.

## Contexto

- `CLAUDE.md`
- `SPEC.md` §2 (estructura de carpetas, dependencias, regla de import)

## Interfaz exacta

- `package.json` con `"packageManager": "pnpm@10.28.0"`, `"license": "MIT"`, `"private": true` y scripts:
  - `dev`: `next dev`
  - `build`: `next build`
  - `start`: `next start`
  - `test`: `vitest run`
  - `typecheck`: `tsc --noEmit`
- Dependencias de ejecución (últimas estables, versiones fijas sin `^`): `next`, `react`, `react-dom`, `zod`. Nada más todavía.
- Dependencias de desarrollo: `typescript` (la versión más alta que `next` soporte; si `next build` falla con TS 7, usa la 5.x más reciente y anótalo), `@types/node`, `@types/react`, `@types/react-dom`, `vitest`, `tailwindcss` y lo que Tailwind v4 necesite para Next (`@tailwindcss/postcss`).
- `tsconfig.json` con `"strict": true`, `"noUncheckedIndexedAccess": true` y alias `@/*` → `src/*`.
- `vitest.config.ts` que incluya `tests/**/*.test.ts`, entorno `node`.
- Carpetas: `src/core/` (con un `index.ts` vacío que exporte `{}`), `src/app/` con `layout.tsx` y `page.tsx` mínimos (texto "Maca Libreta"), `src/app/globals.css` con el import de Tailwind, `tests/core/`.
- `.gitignore` con `node_modules`, `.next`, `.env`, `.env.local`, `coverage`, `test-results`, `playwright-report`.
- `tests/core/import-boundary.test.ts`: recorre todos los `.ts`/`.tsx` bajo `src/core/` y falla si alguno importa `next`, `next/*`, `react`, `react/*`, `react-dom` o `@/app`. Debe pasar con el `index.ts` vacío y fallar si alguien agrega `import "next/server"` (compruébalo a mano en rojo y luego quítalo).

## Criterios de aceptación

- `pnpm install --frozen-lockfile` funciona en limpio.
- `pnpm typecheck` y `pnpm test` pasan.
- `pnpm build` termina sin errores.
- La prueba de frontera de imports existe y pasa.

## Fuera de alcance

- Nada de `SPEC.md` §4 en adelante (esquemas, git, agente, UI real). No agregues dependencias que no estén listadas.
- No toques `SPEC.md`, `CLAUDE.md`, `docs/`, `.claude/`, `tasks/`.

## Reporte y revisión

- worker-haiku: PASS, rama `task/001-andamiaje` @ 127ec8e. typecheck, test y build en verde; frontera de imports probada en rojo a mano.
- Líder: aprobado. Supuestos aceptados: TypeScript 7.0.2, `postcss.config.mjs`, `next-env.d.ts` mínimo.
