import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import type { Engine } from "../core/agent/engine";
import { aiSdkEngine } from "../core/agent/engines/ai-sdk";
import type { TurnInput } from "../core/agent/events";
import { modelKey } from "../core/generation";
import { log } from "../core/log";
import { makeReanchorHook } from "../core/note-view";
import { type NotesRepo, openNotesRepo } from "../core/notes-repo";
import { resolveModel } from "../core/providers";
import type { RateWaitSink } from "../core/rate-limit";
import { AppConfig, type ModelRef, type ProviderConfig } from "../core/schemas";
import { claudeCodeEngine } from "./engines/claude-code";
import { createMockEngine, MOCK_MODEL_REF } from "./mock-model";

export const CONFIG_PATH = ".notes-app/config.json";

export type EngineFactory = (ref: ModelRef, input: TurnInput) => Engine | Promise<Engine>;

export type AppContext = {
  readonly repo: NotesRepo;
  config: AppConfig;
  /** Reemplaza la resolución de proveedores (pruebas y modo simulado). */
  readonly makeEngine?: EngineFactory;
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
  if (typeof raw === "object" && raw !== null && "buddy" in raw) delete raw.buddy;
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
    ...(mock ? { makeEngine: createMockEngine(repo), forcedModel: MOCK_MODEL_REF } : {}),
  };
  installShutdown(repo);
  return context;
}

type SharedEngine = { fingerprint: string; engine: Engine };

/** Motores `claude-code` del proceso, uno por (proveedor, modelo): comparten sesiones vivas (§12.7.4). */
function claudeEngines(): Map<string, SharedEngine> {
  holder[enginesKey] ??= new Map();
  return holder[enginesKey];
}

/** Cierra las sesiones de cada motor `claude-code` creado y olvida los motores. */
export async function closeEngines(): Promise<void> {
  const engines = [...claudeEngines().values()];
  claudeEngines().clear();
  await Promise.all(
    engines.map(({ engine }) =>
      engine.close().catch((error: unknown) => log.error("fallo al cerrar un motor", { message: String(error) })),
    ),
  );
}

function installShutdown(repo: NotesRepo): void {
  const stop = (signal: NodeJS.Signals) => {
    closeEngines()
      .then(() => repo.close())
      .catch((error: unknown) => log.error("fallo al cerrar el repo", { message: String(error) }))
      .finally(() => process.exit(signal === "SIGINT" ? 130 : 143));
  };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
}

const globalKey = Symbol.for("maca-libreta.context");
const enginesKey = Symbol.for("maca-libreta.claude-engines");
type Holder = { [globalKey]?: Promise<AppContext>; [enginesKey]?: Map<string, SharedEngine> };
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

export type ChosenEngine = { ref: ModelRef; engine: Engine };

export async function chooseEngine(
  context: AppContext,
  settingsModel: ModelRef | undefined,
  input: TurnInput,
  waits?: RateWaitSink,
): Promise<ChosenEngine> {
  const ref = context.forcedModel ?? settingsModel ?? context.config.defaultModel;
  if (context.makeEngine) return { ref, engine: await context.makeEngine(ref, input) };
  const { providers, generation } = context.config;
  const provider = providers.find((entry) => entry.id === ref.provider);
  if (provider?.kind === "claude-code") return { ref, engine: sharedClaudeEngine(provider, ref.model) };
  const model = resolveModel(ref, providers, process.env, { onRateLimitWait: (ms) => waits?.listener?.(ms) });
  return { ref, engine: aiSdkEngine({ model, provider, generation: generation[modelKey(ref)], waits }) };
}

/** Motor compartido de Claude Code para ese modelo (el portero lo pide con Haiku). */
export const claudeEngineFor = (provider: Extract<ProviderConfig, { kind: "claude-code" }>, model: string): Engine => sharedClaudeEngine(provider, model);

function sharedClaudeEngine(provider: Extract<ProviderConfig, { kind: "claude-code" }>, model: string): Engine {
  const engines = claudeEngines();
  const key = `${provider.id}\0${model}`;
  const fingerprint = JSON.stringify(provider);
  const current = engines.get(key);
  if (current?.fingerprint === fingerprint) return current.engine;
  current?.engine.close().catch((error: unknown) => log.error("fallo al cerrar un motor", { message: String(error) }));
  const engine = claudeCodeEngine(provider, model);
  engines.set(key, { fingerprint, engine });
  return engine;
}
