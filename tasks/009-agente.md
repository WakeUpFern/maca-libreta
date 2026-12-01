# 009 — Agente: herramientas, prompts y turno

**Estado:** integrado (6f1546f)
**Modelo asignado:** opus (transversal y núcleo: une anclaje, edición, repo, comentarios, dibujos y proveedores)
**Historial:** —

## Objetivo

Implementar `src/core/agent/tools.ts`, `prompts.ts` y `turn.ts`: un turno de IA atómico que emite eventos y termina en un commit o en nada (`SPEC.md` §6–§9).

## Contexto

- `CLAUDE.md`
- `SPEC.md` §5.3, §6, §7, §8, §9.1–§9.3, §10.3, §11
- `src/core/*` (schemas, paths, anchoring, edit-ops, notes-repo, comments-store, drawings-store, note-view, svg-sanitize, providers, log)

## Interfaz exacta

```ts
// turn.ts
export type TurnEvent = /* unión discriminada por `type` con cada evento de SPEC §6, todos con turnId */;
export const TurnEventSchema: z.ZodType<TurnEvent>;

export type TurnInput =
  | TurnRequest                                                    // §5.3
  | { action: "reply"; path: string; commentId: string }           // tras agregar el mensaje del usuario
  | { action: "apply"; path: string; commentId: string };

export async function runTurn(opts: {
  repo: NotesRepo;
  input: TurnInput;
  model: LanguageModel;          // ya resuelto (providers.resolveModel); en pruebas, modelo simulado de "ai/test"
  modelRef: ModelRef;
  config: AppConfig;
  signal?: AbortSignal;
  emit: (e: TurnEvent) => void;
}): Promise<{ status: "ok" | "noop" | "error" | "aborted"; sha: string | null }>;

// tools.ts
/** Herramientas del AI SDK para el modo dado (§7.3). Operan sobre el estado en memoria del turno. */
export function buildTools(mode: "comment" | "write" | "apply", state: TurnState, emit: (e: TurnEvent) => void): ToolSet;

// prompts.ts
export function systemPrompt(mode: "comment" | "write" | "apply", instructions: string): string; // §8.1–8.4, textos literales
export function actionMessage(input: TurnInput, note: { content: string; comments: Comment[] }): string; // §8.5
```

Reglas clave:

- Todo el turno corre dentro de `repo.withLock` y empieza con `repo.flushUserChanges()`.
- Estado en memoria (S12): contenido, comentarios, dibujos nuevos. Nada se escribe hasta el final.
- En modo comentar, `buildTools` **no** registra herramientas de edición, y al final se verifica que el contenido en memoria sea idéntico al de disco; si no, `invariant_violation` y no se commitea.
- Tras cada edición exitosa, reanclar comentarios y dibujos en memoria.
- `draw`: sanitizar con `sanitizeSvg`; emitir `drawing.start`, un `drawing.element` por elemento (`drawableElements`) y `drawing.end`.
- Commit final con `repo.commitFiles` y autor IA; mensaje según §9.2 (resumen armado por el servidor).
- `usage` del AI SDK → evento `usage`.
- `maxAgentSteps` de config como límite de pasos.

## Criterios de aceptación

`tests/core/agent/turn.test.ts` con repos temporales y el modelo simulado del AI SDK:

- **AC2 (invariante, esta prueba no se borra):** turno `review` en modo comentar con un modelo que llama `comment` dos veces y luego intenta `replace` → `replace` no existe para el modelo (error de herramienta desconocida), el sha256 del `.md` es igual antes y después, hay un commit `ai(comment):` que no toca el `.md`, `git status --porcelain` vacío.
- **AC2b:** forzar herramientas de edición en modo comentar (inyectando el ToolSet) → `invariant_violation`, sin commit.
- **AC5:** turno `chat` en modo escribir con un `replace` → exactamente 1 commit nuevo, autor `ai@local`, `git diff --numstat HEAD~1` solo con la línea tocada.
- **AC7 (API de turno):** turno cuyo único `replace` falla por cita ambigua → `tool.result` con `ok: false`, `turn.end` `noop`, sin commit.
- **AC8 (núcleo):** turno `draw` → `.meta/drawings/<id>.svg` y entrada en `drawings.json`; eventos `drawing.element` en orden.
- **AC9:** `draw` con `<script>` y `onload` → lo guardado no los contiene.
- Abortar con `signal` a mitad → `aborted`, sin escribir nada.
- Turno `apply` en una nota en modo comentar → edita el `.md` y responde en el hilo.
- `pnpm typecheck` y `pnpm test` en verde.

## Fuera de alcance

- Rutas HTTP/SSE (ticket 010) e interfaz.

## Reporte y revisión

- worker-opus: PASS, rama `task/009-agente` @ 178cc64; 226 pruebas; mutaciones confirman que AC2 y AC2b detectan la ruptura de la invariante.
- Líder: aprobado, incluida la propuesta de cambio a SPEC §2 y §6. Riesgo trasladado a 010: rutas que modifican `comments.json` deben tomar `withLock`.
