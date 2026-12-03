import { accessSync, constants, statSync } from "node:fs";
import { delimiter, join } from "node:path";
import { createAnthropic } from "@ai-sdk/anthropic";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import type { LanguageModel } from "ai";
import { rateLimitedFetch } from "./rate-limit";
import { type ModelRef, ProviderConfig } from "./schemas";

type Env = Record<string, string | undefined>;

export class ProviderError extends Error {
  constructor(
    readonly code: "unknown_provider" | "missing_api_key" | "engine_kind",
    message: string,
  ) {
    super(message);
    this.name = "ProviderError";
  }
}

function findProvider(id: string, providers: ProviderConfig[]): ProviderConfig {
  const provider = providers.find((entry) => entry.id === id);
  if (!provider) throw new ProviderError("unknown_provider", `proveedor desconocido: ${id}`);
  return provider;
}

function readKey(apiKeyEnv: string, env: Env): string {
  const key = env[apiKeyEnv];
  if (!key) throw new ProviderError("missing_api_key", `falta la variable ${apiKeyEnv}`);
  return key;
}

/** Resuelve un ModelRef con la lista de config. env se inyecta (default process.env) para poder probar. */
export function resolveModel(
  ref: ModelRef,
  providers: ProviderConfig[],
  env: Env = process.env,
  opts: { onRateLimitWait?: (ms: number) => void } = {},
): LanguageModel {
  const provider = findProvider(ref.provider, providers);
  const fetch = rateLimitedFetch(globalThis.fetch, { onWait: opts.onRateLimitWait });
  switch (provider.kind) {
    case "openai-compatible":
      return createOpenAICompatible({
        name: provider.id,
        baseURL: provider.baseURL,
        apiKey: readKey(provider.apiKeyEnv, env),
        fetch,
      }).languageModel(ref.model);
    case "ollama":
      return createOpenAICompatible({
        name: provider.id,
        baseURL: provider.baseURL,
        fetch,
      }).languageModel(ref.model);
    case "anthropic":
      return createAnthropic({ apiKey: readKey(provider.apiKeyEnv, env), fetch }).languageModel(ref.model);
    case "claude-code":
      throw new ProviderError("engine_kind", "claude-code no es un modelo del AI SDK");
    default: {
      const _exhaustive: never = provider;
      return _exhaustive;
    }
  }
}

function isConfigured(provider: ProviderConfig, env: Env): boolean {
  switch (provider.kind) {
    case "ollama":
      return true;
    case "claude-code":
      return false;
    case "openai-compatible":
    case "anthropic":
      return Boolean(env[provider.apiKeyEnv]);
  }
}

/** Estado para GET /api/providers, sin keys. */
export function providerStatus(
  providers: ProviderConfig[],
  env: Env = process.env,
): { id: string; kind: string; configured: boolean }[] {
  return providers.map((provider) => ({
    id: provider.id,
    kind: provider.kind,
    configured: isConfigured(provider, env),
  }));
}

/** Primera ruta ejecutable de `command` dentro de `pathEnv`; no ejecuta nada. */
export function findInPath(command: string, pathEnv: string | undefined): string | null {
  if (!pathEnv) return null;
  for (const dir of pathEnv.split(delimiter)) {
    if (dir === "") continue;
    const candidate = join(dir, command);
    try {
      if (!statSync(candidate).isFile()) continue;
      accessSync(candidate, constants.X_OK);
      return candidate;
    } catch {
      continue;
    }
  }
  return null;
}

/**
 * Proveedores y modelo por defecto de una config nueva (S27). Con `claude` en el PATH,
 * el motor Claude Code con Sonnet; sin él, solo Ollama como hasta ahora.
 */
export function defaultProviders(hasClaude: boolean): { providers: ProviderConfig[]; defaultModel: ModelRef } {
  if (hasClaude) {
    return {
      providers: [ProviderConfig.parse({ id: "claude", kind: "claude-code" }), ProviderConfig.parse({ id: "ollama", kind: "ollama" })],
      defaultModel: { provider: "claude", model: "claude-sonnet-5-5" },
    };
  }
  return {
    providers: [{ id: "ollama", kind: "ollama", baseURL: "http://127.0.0.1:11434/v1" }],
    defaultModel: { provider: "ollama", model: "qwen3" },
  };
}
