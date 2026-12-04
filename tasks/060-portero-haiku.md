# 060 — Haiku como portero y buddy rápido

**Estado:** pendiente (después de 059)
**Modelo asignado:** sonnet (router nuevo, buddy, repo y un evento de UI conectados)
**Historial:** —
**Decisión:** Fernando, 2026-12-04: Haiku decide si Maca responde y con qué modelo (Sonnet por defecto). Puede escalar a Opus solo si la persona lo permite en Ajustes (por defecto el tope es Sonnet) y, aun así, solo si la tarea de verdad lo amerita. Sus decisiones son el dataset para entrenar a Laya después.

## Objetivo

Que Maca reaccione segundos después de que la persona deja de escribir, con Haiku decidiendo si interviene y con qué modelo.

## Contexto

- `src/core/router/` (`types.ts`, `index.ts`, `laya.ts` como referencia de un router), `src/core/schemas.ts` (`RouterConfig`)
- `src/server/buddy.ts`, `src/server/engines/claude-code.ts` (la llamada `query` de un solo tiro, ~línea 461), `src/server/turns.ts` (`runProactiveThink`, `chooseEngine`)
- `src/core/notes-repo.ts` (`onUserCommit`, temporizador de autosave), `src/app/api/note/route.ts`
- `src/app/(ui)/useBuddy.ts`, `src/app/(ui)/components/AjustesApp.tsx`, `src/core/agent/events.ts` (`BuddyEventSchema`)
- `tests/server/buddy.test.ts`

## Interfaz exacta

- `RouterConfig.kind`: `"off" | "haiku" | "laya" | "jev"`, default `"haiku"`. Un `config.json` existente no se migra.
- `haikuRouter`: usa el proveedor `claude-code` de la config con el modelo `claude-haiku-5-5`, sin herramientas, y valida la salida con Zod:
  `{ intervene: boolean, how: BuddyHow, model: "haiku" | "sonnet" | "opus", confidence: number(0..1), reason: string(1..300) }`. Sin proveedor `claude-code`, `routerFromConfig` devuelve `null` (el buddy cae al modo sin router). No necesita `MACA_ROUTER_URL`.
- `RouterConfig.maxModel: "haiku" | "sonnet" | "opus"`, default `"sonnet"`. El portero recibe el tope en su prompt y no lo pasa; si aun así devuelve un modelo por encima del tope, se usa el tope y se registra la razón `tope: <modelo>`.
- Ajustes de la app, pestaña Modelo: «Modelo más inteligente que Maca puede usar sola», un control deslizante de tres niveles (Haiku · Sonnet · Opus) que muestra el nivel como un termómetro. Al elegir Opus aparece una advertencia: «Opus gasta mucha más cuota de tu suscripción. Maca solo lo usará cuando la tarea de verdad lo amerite.». Guarda `router.maxModel` con `PUT /api/config`. Es el único control del router en la interfaz.
- `RouterDecision` gana `model?: "haiku" | "sonnet" | "opus"`. Laya y jev no lo llenan.
- Prompt del portero en `src/core/router/portero.md`: cuándo intervenir (preguntas o pedidos escritos a Maca en la nota siempre intervienen; cambios de tipeo, listas sin terminar o texto en curso, callar) y cuándo escalar: haiku para respuestas cortas o simples; sonnet por defecto; opus si y solo si la tarea de verdad lo amerita (razonamiento largo de varios pasos, matemática o técnica difícil donde sonnet probablemente falle) y el tope lo permite. Ante la duda, sonnet.
- El turno `think` del buddy usa `claude/<claude-haiku-5-5 | claude-sonnet-5-5 | claude-opus-5-5>` según `model`; sin `model`, el modelo de siempre. `runThink` recibe el `ModelRef` aparte del `TurnRequest` (la API pública no cambia).
- **Disparo rápido:** `NotesRepo.onUserIdle(listener)` avisa `{ notePath, diff }` 6 s después del último `PUT /api/note` de esa nota, con el diff contra el texto que el buddy vio la última vez (en memoria; la primera vez, contra el último commit). El buddy se suscribe a `onUserIdle` en vez de `onUserCommit`. El autosave a git sigue con su temporizador de 30 s. Las reglas de silencio (turno en curso, menos de 40 caracteres, enfriamiento de 10 min) no cambian.
- Nuevo evento `buddy.reading { type, notePath }` en `BuddyEventSchema`: se publica cuando el buddy pasa las reglas de silencio y empieza a decidir. `useBuddy` enciende «Maca está leyendo…» con él; se apaga si el portero calla o cuando termina el turno.
- El registro de decisiones y `/api/router/dataset` guardan también `model`.

## Criterios de aceptación

- Pruebas con un router falso y reloj falso: 6 s sin escribir disparan el aviso; escribir a los 5 s lo pospone; el autosave a git no cambia de 30 s.
- `haikuRouter` con un motor falso: salida válida → decisión con `model`; salida inválida o error → calla con la razón.
- Con `maxModel: "opus"` y `model: "opus"`, `runThink` recibe `claude/claude-opus-5-5`; con `maxModel: "sonnet"` (default) y `model: "opus"`, recibe `claude/claude-sonnet-5-5` y la decisión registra `tope: sonnet`.
- e2e: en Ajustes, mover el control a Opus muestra la advertencia y guarda `router.maxModel: "opus"` en `config.json`; por defecto está en Sonnet.
- `buddy.reading` se publica antes del `turn.start` y no se publica cuando calla por las reglas de silencio.
- Una config sin proveedor `claude-code` y `kind: "haiku"` se comporta como sin router.
- `pnpm typecheck`, `pnpm test` y `pnpm e2e` en verde.

## Fuera de alcance

- Entrenar a Laya. La interfaz más allá de `useBuddy.ts` y el control de `AjustesApp`. Lienzo (061) y editor (062).
