import { createAnthropic } from "@ai-sdk/anthropic";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import type { LanguageModel } from "ai";
import { rateLimitedFetch } from "./rate-limit";
import type { ModelRef, ProviderConfig } from "./schemas";

type Env = Record<string, string | undefined>;

export class ProviderError extends Error {
  constructor(
    readonly code: "unknown_provider" | "missing_api_key",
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
    default: {
      const _exhaustive: never = provider;
      return _exhaustive;
    }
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
    configured: provider.kind === "ollama" || Boolean(env[provider.apiKeyEnv]),
  }));
}
