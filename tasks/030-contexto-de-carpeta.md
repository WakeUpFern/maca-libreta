# 030 — Reunir el contexto heredado de una nota

**Estado:** integrado (84ba09f)
**Modelo asignado:** haiku (función pura con interfaz y pruebas dadas)
**Historial:** —
**Plan:** `docs/plan-buddy.md`, meta 2

## Objetivo

Una función pura que, dada la ruta de una nota y un lector de archivos, devuelva en orden el contexto que la nota hereda (persona, `AGENTS.md` de la raíz a su carpeta, memoria de la carpeta) con un tope de tamaño.

## Contexto

- `docs/plan-buddy.md` (meta 2, «Capas» y «Herencia»), supuestos S18–S20
- `SPEC.md` §3
- `src/core/note-path.ts`, `src/core/paths.ts`

## Interfaz exacta

`src/core/context-files.ts` (nuevo, sin `node:fs`: recibe el lector):

```ts
export const CONTEXT_MAX_BYTES = 16_384;
export const PERSONA_PATH = ".notes-app/persona.md";
export const FOLDER_FILE = "AGENTS.md";
export const MEMORY_FILE = ".maca/memoria.md";

export type ContextSource = {
  kind: "persona" | "folder" | "memory";
  path: string;        // relativa al vault
  content: string;     // tal cual, o recortada
  truncated: boolean;
};
export type InheritedContext = { sources: ContextSource[]; totalBytes: number; truncated: boolean };

export function contextChain(notePath: string): { kind: ContextSource["kind"]; path: string }[];
export async function loadInheritedContext(
  notePath: string,
  read: (relPath: string) => Promise<string | null>, // null si no existe
  maxBytes?: number,
): Promise<InheritedContext>;
export function renderInheritedContext(ctx: InheritedContext): string; // bloques <contexto origen="..."> en orden
```

- Orden de `contextChain("ideas/maca/diseno.md")`: persona, `AGENTS.md`, `ideas/AGENTS.md`, `ideas/maca/AGENTS.md`, `ideas/maca/.maca/memoria.md`. Solo la memoria de la carpeta de la nota (no las de carpetas padre).
- Archivos que no existen se omiten. Un `AGENTS.md` que es la propia nota no se incluye dos veces (se omite).
- Si el total pasa de `maxBytes`, se recortan primero las fuentes más lejanas (la persona y luego la raíz), por bytes UTF-8 y sin partir un carácter; las cercanas quedan completas mientras quepan. `truncated` marca cada fuente recortada.
- `renderInheritedContext` produce texto estable para prompts; vacío si no hay fuentes.

## Criterios de aceptación

`tests/core/context-files.test.ts`:
- Cadena para nota en la raíz, a un nivel y a tres niveles.
- Fuentes faltantes omitidas; la nota `AGENTS.md` no se incluye a sí misma.
- Tope: con persona de 20 KB, la memoria y el `AGENTS.md` cercano quedan completos y la persona se recorta.
- Recorte sin romper un carácter multibyte (acentos, emoji).
- `pnpm typecheck` y `pnpm test` en verde.

## Fuera de alcance

- Leer del disco real, inyectar en el prompt o emitir eventos (ticket 031).
- Escribir memoria (tickets 032 y 033).
