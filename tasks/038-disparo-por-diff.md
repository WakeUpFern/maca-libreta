# 038 — Disparo por diff: autosave, router y turno `think`

**Estado:** integrado (b4da3cb)
**Modelo asignado:** opus (transversal: autosave, turnos, mutex y eventos fuera de una petición)
**Historial:** —
**Plan:** `docs/plan-buddy.md`, meta 3, supuestos S21, S22 y S26

## Objetivo

Que, con la proactividad activada, cada commit de autosave de la persona pase por el router y, si este decide intervenir, Maca corra un turno `think` sobre lo que cambió.

## Contexto

- `SPEC.md` §9.3, §9.4
- `src/core/notes-repo.ts` (autosave y commit del usuario), `src/server/turns.ts`, `src/server/context.ts`, `src/server/sse.ts`
- `src/core/router/` (037), `src/core/context-files.ts` (030), acción `think` (029)

## Interfaz exacta

1. `src/server/buddy.ts`:
   ```ts
   export type BuddyTrigger = { notePath: string; sha: string; diff: string };
   export function startBuddy(deps: { repo: NotesRepo; router: DecisionRouter; runThink: (req: TurnRequest) => Promise<void>; now?: () => number; log?: typeof log }): {
     onUserCommit(trigger: BuddyTrigger): void; // no bloquea el autosave
     stop(): void;
   };
   ```
2. `NotesRepo` expone un gancho `onUserCommit` tras el commit de autosave (§9.4) con la nota y el diff de ese commit (solo el `.md`, sin `.meta/`).
3. Reglas, en orden; la primera que aplique detiene el disparo y se registra la razón:
   - proactividad apagada (`config.buddy.enabled`, default false);
   - hay un turno en curso en el repo;
   - el diff tiene menos de 40 caracteres cambiados;
   - hubo una intervención proactiva en esa nota hace menos de `config.buddy.cooldownMinutes` (default 10);
   - el router dice no.
4. Si el router dice sí: `runThink({ action: "think", path, selection: <rango del cambio más grande, si se puede anclar>, hint: decision.how })`. Los eventos de ese turno se publican en un canal SSE por nota (`GET /api/buddy/events?path=`) que la interfaz escucha mientras la nota está abierta.
5. Evento `buddy.decision` `{ notePath, intervene, how, confidence, reason }` en ese canal, siempre (también cuando calla), para la interfaz de depuración del 040.

## Criterios de aceptación

- `tests/server/buddy.test.ts` con router y reloj falsos: cada regla de 3 corta el disparo; con router «sí» se llama `runThink` con el `hint`; enfriamiento por nota; un router que lanza no tumba el autosave.
- Prueba de integración: autosave real en repo temporal → router falso → turno `think` con el mock → comentario guardado en un commit de IA posterior al del autosave.
- Con `buddy.enabled: false` no se llama al router.
- `SPEC.md` §9.4 y §16 actualizados.
- `pnpm typecheck` y `pnpm test` en verde.

## Fuera de alcance

- Registro de aceptar/descartar (039).
- Controles de interfaz (040).
