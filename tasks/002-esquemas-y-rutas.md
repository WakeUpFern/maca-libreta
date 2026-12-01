# 002 — Esquemas Zod y validación de rutas

**Estado:** integrado (c94f5f6)
**Modelo asignado:** haiku
**Historial:** —

## Objetivo

Implementar `src/core/schemas.ts` y `src/core/paths.ts` exactamente como los describe `SPEC.md`, con pruebas.

## Contexto

- `CLAUDE.md`
- `SPEC.md` §3 (reglas de rutas), §4 (todos los esquemas), §5.3 (`TurnRequest`), §7.2 (esquemas de herramientas), §13 (traversal y symlinks)

## Interfaz exacta

`src/core/schemas.ts` exporta, con los nombres de `SPEC.md` §4 y los tipos `z.infer` correspondientes: `NotePath`, `Iso`, `Anchor`, `Range`, `Author`, `CommentKind`, `CommentStatus`, `ThreadMessage`, `Comment`, `CommentsFile`, `Drawing`, `DrawingsFile`, `ProviderId`, `ProviderConfig`, `ModelRef`, `AiMode`, `NoteSettings`, `AppConfig`, `NoteView`, `CommitInfo`, `Usage`, `TurnRequest`, y `toolSchemas` (§7.2). `AppConfig` además valida con `superRefine` que los `id` de `providers` sean únicos y que `defaultModel.provider` exista entre ellos.

`src/core/paths.ts`:

```ts
export class InvalidPathError extends Error { readonly code = "invalid_path"; }
/** Valida y normaliza (NFC) una ruta de nota relativa. Lanza InvalidPathError. */
export function normalizeNotePath(input: string): string;
/** Ruta absoluta dentro del vault; resuelve realpath del padre existente más cercano y lanza InvalidPathError si sale de vaultDir. */
export function resolveInVault(vaultDir: string, notePath: string): Promise<string>;
/** Carpeta .meta de una nota: "a/b.md" -> "a/b.md.meta" */
export function metaDirOf(notePath: string): string;
/** true si la ruta relativa es una nota (no está en .notes-app/ ni dentro de *.md.meta/) */
export function isNotePath(relPath: string): boolean;
```

Reglas de `normalizeNotePath` (§3): relativa, separador `/`, ningún segmento vacío, `.` o `..`, ningún segmento que empiece con `.`, termina en `.md`, no está dentro de un segmento que termine en `.md.meta`, máximo 255 bytes UTF-8 tras NFC.

## Criterios de aceptación

`tests/core/schemas.test.ts` y `tests/core/paths.test.ts` pasan y cubren al menos:

- Los ejemplos JSON de `docs/descripcion.md` (comentario) y un `AppConfig` con un proveedor `openai-compatible` y uno `ollama` validan.
- `AppConfig` con una llave extra (p. ej. `apiKey`) falla; con ids de proveedor repetidos falla; con `defaultModel.provider` inexistente falla.
- `ProviderConfig` con `apiKeyEnv: "sk-123"` falla.
- `NoteSettings.parse({ version: 1 })` da `mode: "comment"` e `instructions: ""`.
- `TurnRequest` acepta cada acción y rechaza `chat` sin `message`.
- Rutas: `../x.md`, `/x.md`, `a//b.md`, `.oculta/x.md`, `a/.x.md`, `x.txt`, `a.md.meta/x.md`, una de 256 bytes → error. `notas/Ideas café.md` → válida y en NFC (prueba con la forma NFD de "é").
- `resolveInVault` rechaza un symlink dentro del vault que apunta fuera (créalo en un directorio temporal).
- `pnpm typecheck` y `pnpm test` en verde.

## Fuera de alcance

- No implementes lógica de anclaje, git ni herramientas; solo esquemas y rutas.
- No cambies los nombres ni las formas de `SPEC.md`. Si algo de la SPEC no compila con Zod 4, repórtalo como supuesto con el ajuste mínimo.

## Reporte y revisión

- worker-haiku: rama `task/002-esquemas-y-rutas` @ 6134dcd (no entregó reporte formal; el líder verificó typecheck y 48 pruebas en verde).
- Líder: aprobado.
