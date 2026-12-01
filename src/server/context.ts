import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import type { LanguageModel } from "ai";
import type { TurnInput } from "../core/agent/events";
import { log } from "../core/log";
import { makeReanchorHook } from "../core/note-view";
import { type NotesRepo, openNotesRepo } from "../core/notes-repo";
import { resolveModel } from "../core/providers";
import type { RateWaitSink } from "../core/rate-limit";
import { AppConfig, type ModelRef } from "../core/schemas";
import { createMockModel, MOCK_MODEL_REF } from "./mock-model";

export const CONFIG_PATH = ".notes-app/config.json";

export type ModelFactory = (ref: ModelRef, input: TurnInput) => LanguageModel | Promise<LanguageModel>;

export type AppContext = {
  readonly repo: NotesRepo;
  config: AppConfig;
  /** Reemplaza la resolución de proveedores (pruebas y modo simulado). */
  readonly makeModel?: ModelFactory;
  /** Ignora el modelo configurado y usa este (modo simulado). */
  readonly forcedModel?: ModelRef;
};

export function parseConfig(text: string, source: string): AppConfig {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    throw new Error(`${source} no es JSON válido: ${error instanceof Error ? error.message : String(error)}`);
  }
  const parsed = AppConfig.safeParse(raw);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((issue) => `${issue.path.join(".") || "(raíz)"}: ${issue.message}`);
    throw new Error(`${source} es inválido: ${issues.join("; ")}`);
  }
  return parsed.data;
}

async function readConfigIfPresent(dir: string): Promise<AppConfig | null> {
  try {
    return parseConfig(await readFile(join(dir, CONFIG_PATH), "utf8"), CONFIG_PATH);
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return null;
    throw error;
  }
}

export function vaultDir(env: Record<string, string | undefined> = process.env): string {
  return resolve(env.MACA_VAULT_DIR ?? join(homedir(), "maca-notas"));
}

async function createContext(): Promise<AppContext> {
  const dir = vaultDir();
  const existing = await readConfigIfPresent(dir);
  const user = existing?.user ?? {
    name: process.env.MACA_USER_NAME ?? "Maca",
    email: process.env.MACA_USER_EMAIL ?? "maca@maca.local",
  };
  let repo: NotesRepo | undefined;
  repo = await openNotesRepo({
    dir,
    user,
    autosaveCommitSeconds: existing?.autosaveCommitSeconds ?? 30,
    beforeUserCommit: (changed) => makeReanchorHook(repo as NotesRepo)(changed),
  });
  const config = existing ?? parseConfig((await repo.readFile(CONFIG_PATH)) ?? "", CONFIG_PATH);
  const mock = process.env.MACA_TEST_MODEL === "mock";
  const context: AppContext = {
    repo,
    config,
    ...(mock ? { makeModel: createMockModel(repo), forcedModel: MOCK_MODEL_REF } : {}),
  };
  installShutdown(repo);
  return context;
}

function installShutdown(repo: NotesRepo): void {
  const stop = (signal: NodeJS.Signals) => {
    repo
      .close()
      .catch((error: unknown) => log.error("fallo al cerrar el repo", { message: String(error) }))
      .finally(() => process.exit(signal === "SIGINT" ? 130 : 143));
  };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
}

const globalKey = Symbol.for("maca-libreta.context");
type Holder = { [globalKey]?: Promise<AppContext> };
const holder = globalThis as Holder;

/** Singleton del proceso: abre el vault una sola vez (también entre recargas de desarrollo). */
export function getContext(): Promise<AppContext> {
  holder[globalKey] ??= createContext().catch((error: unknown) => {
    holder[globalKey] = undefined;
    throw error;
  });
  return holder[globalKey];
}

/** Para pruebas: inyecta un contexto ya armado, o null para olvidar el actual. */
export function setContext(context: AppContext | null): void {
  holder[globalKey] = context === null ? undefined : Promise.resolve(context);
}

export type ChosenModel = { ref: ModelRef; model: LanguageModel };

export async function chooseModel(
  context: AppContext,
  settingsModel: ModelRef | undefined,
  input: TurnInput,
  waits?: RateWaitSink,
): Promise<ChosenModel> {
  const ref = context.forcedModel ?? settingsModel ?? context.config.defaultModel;
  const model = context.makeModel
    ? await context.makeModel(ref, input)
    : resolveModel(ref, context.config.providers, process.env, { onRateLimitWait: (ms) => waits?.listener?.(ms) });
  return { ref, model };
}
