# 033 — Consolidador de memoria con commit propio

**Estado:** integrado (115eb2a)
**Modelo asignado:** opus (toca el flujo de commits del núcleo; cambio transversal)
**Historial:** —
**Plan:** `docs/plan-buddy.md`, meta 2, supuestos S19 y S25

## Objetivo

Después de un turno que terminó bien, un paso aparte decide qué aprender (añadir, actualizar, borrar o nada) y lo escribe en la memoria de la carpeta y en la persona, en su propio commit `maca: memoria`.

## Contexto

- `SPEC.md` §9 (flujo de commits), §12.5
- `src/core/agent/turn.ts`, `src/core/notes-repo.ts`, `src/core/generation.ts`, `src/core/providers.ts`
- `src/core/memory-file.ts` (032), `src/core/context-files.ts` (030)
- `src/core/schemas.ts` (`AppConfig`)

## Interfaz exacta

1. `src/core/agent/consolidate.ts`:
   ```ts
   export type TurnDigest = { notePath: string; action: string; userText: string; aiOutputs: string[]; outcome?: "accepted" | "dismissed" | "replied" };
   export async function consolidateMemory(args: {
     model: LanguageModel; repo: NotesRepo; digest: TurnDigest; signal?: AbortSignal;
   }): Promise<{ sha: string | null; applied: number; rejected: number }>;
   ```
   - Una sola llamada `generateObject` (o `streamText` con herramienta) cuyo esquema es `{ memory: MemoryOp[], persona: MemoryOp[] }` (máximo 5 por lista). El prompt vive en `src/core/agent/comportamiento/consolidar.md` y dice: no guardar lo que ya está en la nota o en git; preferir `update` a `add` si ya hay algo parecido; registrar en «Ya explicado» lo que Maca explicó; en `persona.md` solo hechos sobre cómo aprende o qué domina la persona.
   - Aplica con `applyMemoryOps`. Si cambió algo, escribe los archivos y hace un commit aparte con autor IA y mensaje `maca: memoria` + cuerpo con `Nota:` y el resumen de operaciones. Nunca toca `AGENTS.md` ni notas.
2. Cuándo corre: al final de `runTurn`, después de soltar el commit del turno y **fuera del mutex del turno** pero tomando el mutex del repo para su propio commit. Un fallo del consolidador se registra en el log y no cambia el estado del turno.
3. `AppConfig` suma `memory: { enabled: boolean (default true), model?: ModelRef, personaInGit: boolean (default true) }`. Si `personaInGit` es false, el servidor agrega `.notes-app/persona.md` a `.gitignore` del vault y escribe la persona sin commitearla.
4. Evento `memory.updated` `{ sha, applied }` si el SSE sigue abierto; si no, nada.

## Criterios de aceptación

- `tests/core/agent/consolidate.test.ts` con modelo simulado: operaciones válidas generan un commit `maca: memoria` separado del commit del turno; operaciones vacías no generan commit; un modelo que falla no afecta el turno; `personaInGit: false` deja la persona fuera del commit y en `.gitignore`.
- Revertir el commit `maca: memoria` (§9.5) restaura la memoria anterior.
- `turn.test.ts`: con `memory.enabled: false` no hay llamada extra al modelo; `turn.end.requests` no cuenta la consolidación.
- `SPEC.md` §9 suma «9.7 Consolidación de memoria»; §12 documenta `memory`.
- `pnpm typecheck` y `pnpm test` en verde.

## Fuera de alcance

- Interfaz (034).
- Usar `outcome` (lo llena el 039; aquí solo se acepta en el tipo).
