import { randomUUID } from "node:crypto";
import { z } from "zod";
import { log as defaultLog } from "../log";
import type { NotesRepo, Person } from "../notes-repo";
import { BuddyHow, BuddyModel, type RouterDecision } from "./types";

export const DECISIONS_PATH = ".notes-app/router/decisiones.jsonl";
export const IGNORE_AFTER_MS = 7 * 24 * 60 * 60 * 1000;
const GITIGNORE = ".gitignore";

export const Outcome = z.enum(["pending", "accepted", "replied", "dismissed", "ignored", "silent"]);
export type Outcome = z.infer<typeof Outcome>;

const LoggedDecision = z.object({
  intervene: z.boolean(),
  how: BuddyHow,
  model: BuddyModel.optional(),
  confidence: z.number(),
  route: z.enum(["auto", "review"]),
  reason: z.string(),
  raw: z.unknown().optional(),
});

export const DecisionRecord = z.object({
  id: z.string().min(1),
  at: z.iso.datetime(),
  notePath: z.string().min(1),
  state: z.string(),
  decision: LoggedDecision,
  commentIds: z.array(z.string()),
  outcome: Outcome,
  outcomeAt: z.iso.datetime().optional(),
  /** Texto del pasaje de cada comentario al crearse: sirve para saber si se editó antes de resolverlo. */
  passages: z.record(z.string(), z.string()).optional(),
});
export type DecisionRecord = z.infer<typeof DecisionRecord>;

/** Un resultado ya definido no cambia; `pending`, `replied` e `ignored` todavía pueden recibir uno nuevo. */
const OVERRIDABLE: ReadonlySet<Outcome> = new Set(["pending", "replied", "ignored"]);

type Entry = { line: string; record?: DecisionRecord };

function parseEntries(text: string, warn: (line: string) => void): Entry[] {
  const entries: Entry[] = [];
  for (const line of text.split("\n")) {
    if (line.trim() === "") continue;
    let record: DecisionRecord | undefined;
    try {
      const parsed = DecisionRecord.safeParse(JSON.parse(line));
      if (parsed.success) record = parsed.data;
    } catch {
      // línea ilegible: se conserva tal cual
    }
    if (record === undefined) warn(line);
    entries.push(record === undefined ? { line } : { line, record });
  }
  return entries;
}

export function parseDecisionLog(text: string): DecisionRecord[] {
  return parseEntries(text, () => undefined).flatMap((entry) => (entry.record ? [entry.record] : []));
}

export function serializeDecisionLog(records: DecisionRecord[]): string {
  return records.map((record) => `${JSON.stringify(record)}\n`).join("");
}

/** `pending` con más de siete días pasa a `ignored`. Devuelve true si cambió algo. */
function sweepIgnored(records: DecisionRecord[], nowMs: number): boolean {
  let changed = false;
  for (const record of records) {
    if (record.outcome === "pending" && nowMs - Date.parse(record.at) >= IGNORE_AFTER_MS) {
      record.outcome = "ignored";
      record.outcomeAt = new Date(nowMs).toISOString();
      changed = true;
    }
  }
  return changed;
}

function csvCell(value: string): string {
  return /[",\n\r]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
}

/** CSV `state,intervenir,como,modelo` para `laya fit`. Solo `accepted`/`replied` (1) y `dismissed` (0, callar). */
export function toDatasetCsv(records: DecisionRecord[]): string {
  const rows = ["state,intervenir,como,modelo"];
  for (const record of records) {
    if (record.outcome === "accepted" || record.outcome === "replied") {
      if (record.decision.how === "callar") continue;
      rows.push(`${csvCell(record.state)},1,${record.decision.how},${record.decision.model ?? ""}`);
    } else if (record.outcome === "dismissed") {
      rows.push(`${csvCell(record.state)},0,callar,${record.decision.model ?? ""}`);
    }
  }
  return `${rows.join("\n")}\n`;
}

export type RecordInput = {
  notePath: string;
  state: string;
  decision: RouterDecision;
  commentIds: string[];
  passages?: Record<string, string>;
  silent: boolean;
};

export interface DecisionLog {
  record(input: RecordInput): Promise<DecisionRecord>;
  /** Marca el resultado del registro que creó ese comentario. Devuelve null si no hay registro; changed=false si ya estaba definido. */
  mark(notePath: string, commentId: string, outcome: Exclude<Outcome, "pending" | "silent">): Promise<{ changed: boolean } | null>;
  find(notePath: string, commentId: string): Promise<DecisionRecord | undefined>;
  list(): Promise<DecisionRecord[]>;
  dataset(): Promise<string>;
}

/**
 * Registro de decisiones del router en `.notes-app/router/decisiones.jsonl`. Contiene diffs, así que se agrega
 * al `.gitignore` del vault antes de la primera escritura y nunca se commitea. Una cola por instancia
 * serializa lectura, cambio y escritura.
 */
export function createDecisionLog(deps: {
  repo: NotesRepo;
  author: Person;
  now?: () => number;
  log?: typeof defaultLog;
}): DecisionLog {
  const { repo } = deps;
  const now = deps.now ?? Date.now;
  const logger = deps.log ?? defaultLog;
  let queue: Promise<unknown> = Promise.resolve();
  let ignoreReady = false;

  function serialized<T>(fn: () => Promise<T>): Promise<T> {
    const next = queue.then(fn);
    queue = next.catch(() => undefined);
    return next;
  }

  async function ensureIgnored(): Promise<void> {
    if (ignoreReady) return;
    const current = (await repo.readVaultFile(GITIGNORE)) ?? "";
    const listed = current.split("\n").some((line) => line.trim() === DECISIONS_PATH || line.trim() === `/${DECISIONS_PATH}`);
    if (!listed) {
      const content = `${current}${current === "" || current.endsWith("\n") ? "" : "\n"}${DECISIONS_PATH}\n`;
      try {
        await repo.commitFiles([{ path: GITIGNORE, content }], deps.author, "docs: ignora el registro del router");
      } catch {
        await repo.writeUntracked([{ path: GITIGNORE, content }]);
      }
    }
    ignoreReady = true;
  }

  async function load(): Promise<Entry[]> {
    return parseEntries((await repo.readVaultFile(DECISIONS_PATH)) ?? "", () =>
      logger.info("registro del router: línea inválida conservada", { path: DECISIONS_PATH }),
    );
  }

  async function save(entries: Entry[]): Promise<void> {
    await ensureIgnored();
    const content = entries.map((entry) => `${entry.record ? JSON.stringify(entry.record) : entry.line}\n`).join("");
    await repo.writeUntracked([{ path: DECISIONS_PATH, content }]);
  }

  /** Aplica el recorte por tiempo; guarda solo si hubo cambios o si `force`. */
  async function withSweep(entries: Entry[], force = false): Promise<void> {
    const swept = sweepIgnored(
      entries.flatMap((entry) => (entry.record ? [entry.record] : [])),
      now(),
    );
    if (swept || force) {
      for (const entry of entries) if (entry.record) entry.line = JSON.stringify(entry.record);
      await save(entries);
    }
  }

  const records = (entries: Entry[]) => entries.flatMap((entry) => (entry.record ? [entry.record] : []));

  return {
    record: (input) =>
      serialized(async () => {
        const at = new Date(now()).toISOString();
        const record: DecisionRecord = {
          id: `r_${randomUUID()}`,
          at,
          notePath: input.notePath,
          state: input.state,
          decision: input.decision,
          commentIds: input.commentIds,
          outcome: input.silent ? "silent" : "pending",
          ...(input.silent ? { outcomeAt: at } : {}),
          ...(input.passages ? { passages: input.passages } : {}),
        };
        const entries = await load();
        entries.push({ line: "", record });
        await withSweep(entries, true);
        return record;
      }),

    mark: (notePath, commentId, outcome) =>
      serialized(async () => {
        const entries = await load();
        const target = records(entries).find((record) => record.notePath === notePath && record.commentIds.includes(commentId));
        if (!target) {
          await withSweep(entries);
          return null;
        }
        const changed = OVERRIDABLE.has(target.outcome) && target.outcome !== outcome;
        if (changed) {
          target.outcome = outcome;
          target.outcomeAt = new Date(now()).toISOString();
        }
        await withSweep(entries, changed);
        return { changed };
      }),

    find: (notePath, commentId) =>
      serialized(async () =>
        records(await load()).find((record) => record.notePath === notePath && record.commentIds.includes(commentId)),
      ),

    list: () =>
      serialized(async () => {
        const entries = await load();
        await withSweep(entries);
        return records(entries);
      }),

    dataset: () =>
      serialized(async () => {
        const entries = await load();
        await withSweep(entries);
        return toDatasetCsv(records(entries));
      }),
  };
}
