import type { BuddyDecisionEvent, BuddyEvent } from "../core/agent/events";
import { memoryPathOf, PERSONA_PATH } from "../core/context-files";
import { log as defaultLog } from "../core/log";
import type { NotesRepo } from "../core/notes-repo";
import { type BuddyHow, type BuddyModel, buildState, type DecisionLog, type DecisionRouter, type RouterDecision, routerFromConfig } from "../core/router";
import type { ModelRef, Range, TurnRequest } from "../core/schemas";
import { type AppContext, claudeEngineFor } from "./context";
import { decisionLogOf } from "./decisions";
import { frame } from "./sse";
import { runProactiveThink } from "./turns";

export type BuddyTrigger = { notePath: string; diff: string };
export type CreatedComment = { id: string; passage: string };
export type ThinkRequest = Extract<TurnRequest, { action: "think" }>;

export const MIN_CHANGED_CHARS = 40;
export const COOLDOWN_MINUTES = 10;
const SELECTION_MAX = 4000;
const DEFAULT_PROVIDER = "claude";
const MODEL_IDS: Record<BuddyModel, string> = { haiku: "claude-haiku-5-5", sonnet: "claude-sonnet-5-5", opus: "claude-opus-5-5" };
const RANK: Record<BuddyModel, number> = { haiku: 0, sonnet: 1, opus: 2 };
const KEEPALIVE_MS = 25_000;

type Decision = Omit<BuddyDecisionEvent, "type" | "notePath">;
type Publish = (notePath: string, event: BuddyEvent) => void;

type Verdict = {
  intervene: boolean;
  reason: string;
  /** Solo con router: lo que se publica como `buddy.decision`. */
  decision?: Decision;
  hint?: Exclude<BuddyHow, "callar">;
  model?: BuddyModel;
  routed?: Routed;
};
type Routed = { state: string; answer: RouterDecision };

const silence = (reason: string, withRouter: boolean): Verdict => ({
  intervene: false,
  reason,
  ...(withRouter ? { decision: { intervene: false, how: "callar", confidence: 0, reason } } : {}),
});

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function hunkLines(diff: string): string[] {
  const all = diff.split("\n");
  const first = all.findIndex((line) => line.startsWith("@@"));
  return first === -1 ? [] : all.slice(first);
}

/** Caracteres de las líneas agregadas y quitadas del patch, sin encabezados ni el prefijo +/-. */
function changedChars(diff: string): number {
  let total = 0;
  for (const line of hunkLines(diff)) {
    if (line.startsWith("+") || line.startsWith("-")) total += line.length - 1;
  }
  return total;
}

type Block = { line: number; text: string };

/** Bloques de líneas agregadas consecutivas, con su línea de inicio (1-based) en el texto nuevo. */
function addedBlocks(diff: string): Block[] {
  const blocks: Block[] = [];
  let line = 0;
  let current: { line: number; lines: string[] } | null = null;
  const close = () => {
    if (current) blocks.push({ line: current.line, text: current.lines.join("\n") });
    current = null;
  };
  for (const raw of hunkLines(diff)) {
    const header = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(raw);
    if (header) {
      close();
      line = Number(header[1]);
    } else if (raw.startsWith("+")) {
      current ??= { line, lines: [] };
      current.lines.push(raw.slice(1));
      line++;
    } else if (raw.startsWith("-") || raw.startsWith("\\")) {
      continue;
    } else {
      close();
      line++;
    }
  }
  close();
  return blocks;
}

function offsetOfLine(content: string, line: number): number {
  let offset = 0;
  for (let i = 1; i < line; i++) {
    const next = content.indexOf("\n", offset);
    if (next === -1) return content.length;
    offset = next + 1;
  }
  return offset;
}

/** El bloque agregado más grande, anclado al texto actual de la nota (la ocurrencia más cercana a donde lo puso el diff). */
function largestChange(diff: string, content: string): { text: string; range: Range } | undefined {
  const candidates = addedBlocks(diff)
    .map((block) => {
      const start = block.text.length - block.text.trimStart().length;
      return { text: block.text.trim(), expected: offsetOfLine(content, block.line) + start };
    })
    .filter((block) => block.text !== "")
    .sort((a, b) => b.text.length - a.text.length);
  const best = candidates[0];
  if (!best) return undefined;
  let text = best.text.slice(0, SELECTION_MAX);
  if (/[\uD800-\uDBFF]$/.test(text)) text = text.slice(0, -1);
  let from = -1;
  for (let at = content.indexOf(text); at !== -1; at = content.indexOf(text, at + 1)) {
    if (from === -1 || Math.abs(at - best.expected) < Math.abs(from - best.expected)) from = at;
  }
  return from === -1 ? undefined : { text, range: { from, to: from + text.length } };
}

/**
 * Escucha cuando la persona deja de escribir (`onUserIdle`) y decide, regla por regla (§9.4), si Maca corre un turno `think`.
 * Nada de esto bloquea el autosave: cada aviso se procesa en segundo plano y sus fallos solo van al log.
 */
export function startBuddy(deps: {
  repo: NotesRepo;
  router: () => DecisionRouter | null;
  /** `model` va aparte del request: el que eligió el portero, ya con el tope aplicado. */
  runThink: (req: ThinkRequest, model?: ModelRef) => Promise<CreatedComment[] | void>;
  /** Tope de modelo que Maca puede usar sola. Por defecto, sonnet. */
  maxModel?: () => BuddyModel;
  /** Id del proveedor `claude-code` de la config. Por defecto, `claude`. */
  claudeProvider?: () => string | undefined;
  decisions?: DecisionLog;
  publish?: Publish;
  now?: () => number;
  log?: typeof defaultLog;
}): { onUserIdle(trigger: BuddyTrigger): void; stop(): void } {
  const { repo } = deps;
  const now = deps.now ?? Date.now;
  const log = deps.log ?? defaultLog;
  const publish = deps.publish ?? buddyHub().publish;
  const abort = new AbortController();
  const lastIntervention = new Map<string, number>();

  const coolingDown = (notePath: string): boolean => {
    const last = lastIntervention.get(notePath);
    return last !== undefined && now() - last < COOLDOWN_MINUTES * 60_000;
  };

  const readOrEmpty = async (relPath: string): Promise<string> => {
    try {
      return (await repo.readVaultFile(relPath)) ?? "";
    } catch {
      return "";
    }
  };

  async function decide(trigger: BuddyTrigger): Promise<Verdict> {
    const router = deps.router();
    const withRouter = router !== null;
    if (repo.turnInProgress()) return silence("hay un turno en curso", withRouter);
    const changed = changedChars(trigger.diff);
    if (changed < MIN_CHANGED_CHARS) return silence(`cambio pequeño (${changed} caracteres)`, withRouter);
    if (coolingDown(trigger.notePath)) return silence(`enfriamiento de ${COOLDOWN_MINUTES} min`, withRouter);
    publish(trigger.notePath, { type: "buddy.reading", notePath: trigger.notePath });
    if (router === null) return { intervene: true, reason: "sin router" };
    try {
      const [persona, memoria] = await Promise.all([readOrEmpty(PERSONA_PATH), readOrEmpty(memoryPathOf(trigger.notePath))]);
      const maxModel = deps.maxModel?.() ?? "sonnet";
      const input = { diff: trigger.diff, persona, memoria, notePath: trigger.notePath, maxModel };
      const raw = await router.decide(input, abort.signal);
      const capped = raw.model !== undefined && RANK[raw.model] > RANK[maxModel];
      const model = capped ? maxModel : raw.model;
      const answer: RouterDecision = {
        ...raw,
        ...(model ? { model } : {}),
        ...(capped ? { reason: `${raw.reason} (tope: ${maxModel})` } : {}),
      };
      const intervene = answer.intervene && answer.how !== "callar";
      return {
        intervene,
        reason: answer.reason,
        ...(answer.how !== "callar" ? { hint: answer.how } : {}),
        ...(model ? { model } : {}),
        decision: {
          intervene: answer.intervene,
          how: answer.how,
          ...(model ? { model } : {}),
          confidence: answer.confidence,
          reason: answer.reason,
        },
        routed: { state: buildState(input), answer },
      };
    } catch (error) {
      return silence(`${router.name}: ${errorMessage(error)}`, true);
    }
  }

  async function remember(trigger: BuddyTrigger, routed: Routed | undefined, created: CreatedComment[]): Promise<void> {
    if (!deps.decisions || !routed) return;
    try {
      await deps.decisions.record({
        notePath: trigger.notePath,
        state: routed.state,
        decision: routed.answer,
        commentIds: created.map((comment) => comment.id),
        passages: Object.fromEntries(created.map((comment) => [comment.id, comment.passage])),
        silent: created.length === 0,
      });
    } catch (error) {
      log.error("no se pudo registrar la decisión del router", { notePath: trigger.notePath, message: errorMessage(error) });
    }
  }

  async function handle(trigger: BuddyTrigger): Promise<void> {
    let verdict = await decide(trigger);
    if (verdict.intervene) {
      const withRouter = verdict.decision !== undefined;
      if (abort.signal.aborted) verdict = silence("buddy detenido", withRouter);
      else if (coolingDown(trigger.notePath)) verdict = silence(`enfriamiento de ${COOLDOWN_MINUTES} min`, withRouter);
    }
    if (verdict.decision) publish(trigger.notePath, { type: "buddy.decision", notePath: trigger.notePath, ...verdict.decision });
    if (!verdict.intervene) {
      log.info("buddy calla", { notePath: trigger.notePath, reason: verdict.reason });
      await remember(trigger, verdict.routed, []);
      return;
    }
    lastIntervention.set(trigger.notePath, now());
    log.info("buddy interviene", { notePath: trigger.notePath, reason: verdict.reason });
    const { content } = await repo.readNote(trigger.notePath);
    const selection = largestChange(trigger.diff, content);
    let created: CreatedComment[] = [];
    try {
      const request: ThinkRequest = {
        action: "think",
        path: trigger.notePath,
        ...(verdict.hint ? { hint: verdict.hint } : {}),
        ...(selection ? { selection } : {}),
      };
      const provider = deps.claudeProvider?.() ?? DEFAULT_PROVIDER;
      const ref: ModelRef | undefined = verdict.model ? { provider, model: MODEL_IDS[verdict.model] } : undefined;
      created = (await (ref ? deps.runThink(request, ref) : deps.runThink(request))) ?? [];
    } finally {
      await remember(trigger, verdict.routed, created);
    }
  }

  const unsubscribe = repo.onUserIdle((trigger) => onUserIdle(trigger));

  function onUserIdle(trigger: BuddyTrigger): void {
    if (abort.signal.aborted) return;
    handle(trigger).catch((error: unknown) => {
      log.error("buddy falló", { notePath: trigger.notePath, message: errorMessage(error) });
    });
  }

  return {
    onUserIdle,
    stop() {
      unsubscribe();
      abort.abort();
    },
  };
}

export type BuddyHub = {
  publish: Publish;
  subscribe(notePath: string, listener: (event: BuddyEvent) => void): () => void;
};

export function createBuddyHub(): BuddyHub {
  const listeners = new Map<string, Set<(event: BuddyEvent) => void>>();
  return {
    publish(notePath, event) {
      for (const listener of listeners.get(notePath) ?? []) {
        try {
          listener(event);
        } catch (error) {
          defaultLog.error("oyente del buddy falló", { notePath, message: errorMessage(error) });
        }
      }
    },
    subscribe(notePath, listener) {
      const set = listeners.get(notePath) ?? new Set();
      set.add(listener);
      listeners.set(notePath, set);
      return () => {
        set.delete(listener);
        if (set.size === 0 && listeners.get(notePath) === set) listeners.delete(notePath);
      };
    },
  };
}

const hubKey = Symbol.for("maca-libreta.buddy-hub");
const buddiesKey = Symbol.for("maca-libreta.buddies");
type Holder = { [hubKey]?: BuddyHub; [buddiesKey]?: WeakMap<AppContext, ReturnType<typeof startBuddy>> };
const holder = globalThis as Holder;

/** Canal del proceso (también entre recargas de desarrollo y módulos de rutas distintos). */
export function buddyHub(): BuddyHub {
  holder[hubKey] ??= createBuddyHub();
  return holder[hubKey];
}

/** El router de la config vigente en cada aviso; apagado o sin URL, `null`. */
const configRouter = (context: AppContext) => (): DecisionRouter | null =>
  routerFromConfig(context.config, process.env, context.makeEngine ? undefined : (provider, model) => claudeEngineFor(provider, model));

/** Arranca el buddy de este contexto una sola vez. Lo llaman las rutas que preceden a un autosave o lo escuchan. */
export function ensureBuddy(context: AppContext): void {
  const buddies = (holder[buddiesKey] ??= new WeakMap());
  if (buddies.has(context)) return;
  const hub = buddyHub();
  buddies.set(
    context,
    startBuddy({
      repo: context.repo,
      router: configRouter(context),
      publish: hub.publish,
      decisions: decisionLogOf(context),
      maxModel: () => context.config.router.maxModel,
      claudeProvider: () => context.config.providers.find((provider) => provider.kind === "claude-code")?.id,
      runThink: async (req, model) => {
        const created: CreatedComment[] = [];
        await runProactiveThink(context, req, (event) => {
          if (event.type === "comment.created") created.push({ id: event.comment.id, passage: event.comment.anchor.exact });
          hub.publish(req.path, event);
        }, model);
        return created;
      },
    }),
  );
}

/** `GET /api/buddy/events?path=`: SSE con las decisiones y los turnos del buddy de una nota mientras la conexión siga abierta. */
export function buddyEventsResponse(notePath: string, signal: AbortSignal): Response {
  let cleanup: () => void = () => undefined;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (chunk: Uint8Array) => {
        try {
          controller.enqueue(chunk);
        } catch {
          cleanup();
        }
      };
      const unsubscribe = buddyHub().subscribe(notePath, (event) => send(frame(event)));
      const keepalive = setInterval(() => send(new TextEncoder().encode(": ping\n\n")), KEEPALIVE_MS);
      keepalive.unref();
      cleanup = () => {
        unsubscribe();
        clearInterval(keepalive);
        try {
          controller.close();
        } catch {
          // ya cerrado
        }
      };
      if (signal.aborted) cleanup();
      else signal.addEventListener("abort", () => cleanup(), { once: true });
      send(new TextEncoder().encode(": buddy\n\n"));
    },
    cancel() {
      cleanup();
    },
  });
  return new Response(stream, {
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
    },
  });
}
