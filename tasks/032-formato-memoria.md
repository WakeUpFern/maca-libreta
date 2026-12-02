# 032 — Formato de la memoria y operaciones puras

**Estado:** integrado (cb7a08c)
**Modelo asignado:** haiku (parse, serialización y operaciones con interfaz dada)
**Historial:** —
**Plan:** `docs/plan-buddy.md`, meta 2

## Objetivo

Definir cómo se escriben `.maca/memoria.md` y `.notes-app/persona.md` y las operaciones puras para añadir, actualizar y borrar hechos sin romper lo que la persona editó a mano.

## Contexto

- `docs/plan-buddy.md` (meta 2, «Capas» y «Consolidación»)
- `src/core/schemas.ts` (estilo de Zod), `src/core/meta-file.ts` (`newUlid`)

## Interfaz exacta

Formato: Markdown legible, un hecho por viñeta, con un id corto al final en un comentario HTML para poder actualizarlo:

```md
# Memoria de ideas/maca

## Decisiones
- Elegimos AGENTS.md como archivo de carpeta. <!-- m:01J... -->

## Decisión pendiente
- ...

## Ya explicado
- ...

## Correcciones de la persona
- ...
```

Secciones de `persona.md`: `Cómo aprende`, `Nivel por tema`, `Domina`, `Le cuesta`, `Tono preferido`.

`src/core/memory-file.ts` (nuevo, puro):

```ts
export const MemorySection = z.enum(["decisiones", "pendiente", "explicado", "correcciones"]);
export const PersonaSection = z.enum(["aprende", "nivel", "domina", "cuesta", "tono"]);
export type MemoryEntry = { id: string | null; section: string; text: string }; // id null = viñeta escrita a mano
export const MemoryOp = z.discriminatedUnion("op", [
  z.object({ op: z.literal("add"), section: z.string(), text: z.string().min(1).max(300) }),
  z.object({ op: z.literal("update"), id: z.string(), text: z.string().min(1).max(300) }),
  z.object({ op: z.literal("delete"), id: z.string() }),
]);
export function parseMemoryFile(md: string, kind: "memory" | "persona"): { title: string; entries: MemoryEntry[]; extra: string };
export function applyMemoryOps(md: string, kind: "memory" | "persona", ops: MemoryOp[], title: string): { md: string; applied: number; rejected: { op: MemoryOp; reason: string }[] };
export const MEMORY_MAX_ENTRIES_PER_SECTION = 20;
```

- Texto fuera de las secciones conocidas (`extra`) se conserva intacto: la persona puede escribir lo que quiera.
- Viñetas sin id (escritas a mano) nunca se actualizan ni se borran; una operación sobre ellas se rechaza.
- `add` en una sección llena se rechaza con razón.
- `update` y `delete` con id inexistente se rechazan.
- Serialización estable: aplicar `[]` a un archivo devuelve el mismo texto byte a byte.
- Archivo vacío o inexistente: se crea con el título y las secciones vacías.

## Criterios de aceptación

`tests/core/memory-file.test.ts`: ida y vuelta sin cambios, cada operación, viñetas a mano intactas, texto extra intacto, sección llena, ids inexistentes, finales de línea `\r\n` conservados.
`pnpm typecheck` y `pnpm test` en verde.

## Fuera de alcance

- Decidir qué hechos guardar (eso lo hace el modelo en el 033).
- Disco, git, interfaz.
